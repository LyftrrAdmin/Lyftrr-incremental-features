import { and, desc, eq, gte } from 'drizzle-orm';
import pino from 'pino';
import { hasFeature, getPulseInsightsPerWeek } from '../lib/plan-features';
import { config } from '../config';
import { getDb } from '../db';
import {
  careerTrajectories,
  pulseInsights,
  trajectorySkills,
  userSettings,
} from '../db/schema';
import { aiPulseGenerateResponseSchema, type AiPulseInsight } from '../contracts/pulse';
import { zonedDateAndMinutes } from './availability.service';
import type { PlanSlug } from '../contracts/trajectory';
import type { DashboardResponse } from '../contracts/dashboard';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'pulse.service' },
});

const AI_FETCH_TIMEOUT_MS = 15_000;

type PulseInsightRow = typeof pulseInsights.$inferSelect;
type PulseNudge = DashboardResponse['pulseNudge'];

const INSIGHT_TYPE_TAG: Record<string, string> = {
  session_prep: 'Session Prep',
  milestone_alert: 'Milestone',
  streak_celebration: 'Momentum',
  match_suggestion: 'Mentor Match',
  progress_summary: 'Progress',
  resource_recommendation: 'Skill Gap',
  next_step_guidance: 'Next Step',
  nudge: 'Career Tip',
};

export async function getLatestPulseInsight(
  userId: string,
): Promise<PulseInsightRow | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(pulseInsights)
    .where(eq(pulseInsights.user_id, userId))
    .orderBy(desc(pulseInsights.created_at))
    .limit(1);
  return row ?? null;
}

export function toDashboardPulseNudge(row: PulseInsightRow): PulseNudge {
  return {
    id: row.id,
    title: row.title,
    body: row.description,
    tags: [INSIGHT_TYPE_TAG[row.insight_type] ?? 'Career Tip'],
    blurred: false,
  };
}

async function loadUserTimezone(userId: string): Promise<string> {
  const db = getDb();
  const [row] = await db
    .select({ timezone: userSettings.timezone })
    .from(userSettings)
    .where(eq(userSettings.user_id, userId))
    .limit(1);
  return row?.timezone ?? 'Asia/Kolkata';
}

async function loadPendingSkillGapNames(userId: string): Promise<string[]> {
  const db = getDb();
  const [trajectory] = await db
    .select({ id: careerTrajectories.id })
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, userId))
    .limit(1);
  if (!trajectory) return [];
  const rows = await db
    .select({ skillName: trajectorySkills.skill_name })
    .from(trajectorySkills)
    .where(
      and(
        eq(trajectorySkills.trajectory_id, trajectory.id),
        eq(trajectorySkills.status, 'pending'),
      ),
    )
    .limit(3);
  return rows.map((r) => r.skillName);
}

async function buildPulseContext(
  userId: string,
  trajectoryProgress: DashboardResponse['trajectoryProgress'],
  upcomingSessions: DashboardResponse['upcomingSessions'],
): Promise<Record<string, unknown>> {
  const context: Record<string, unknown> = {};
  if (upcomingSessions[0]) context['upcomingSessionId'] = upcomingSessions[0].sessionId;
  if (trajectoryProgress) {
    context['progressPct'] = trajectoryProgress.progressPct;
    const nextAction = trajectoryProgress.thisWeekActions[0]?.action;
    if (nextAction) context['nextStepLabel'] = nextAction;
    if (trajectoryProgress.nextMilestone?.name) {
      context['milestoneName'] = trajectoryProgress.nextMilestone.name;
    }
  }
  const skillGaps = await loadPendingSkillGapNames(userId);
  if (skillGaps.length > 0) {
    context['skillGaps'] = skillGaps.map((name) => ({ name }));
  } else if (trajectoryProgress?.currentStageName) {
    context['resourceTopic'] = trajectoryProgress.currentStageName;
  }
  return context;
}

/** Same unconfigured/non-2xx/timeout/malformed → null convention as
 * `callAiTrajectorySummary` — a supplementary feature, never a hard failure. */
async function callAiPulseGenerate(
  userId: string,
  dayKey: string,
  timezone: string,
  context: Record<string, unknown>,
): Promise<AiPulseInsight | null> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) {
    log.warn({ event: 'pulse.ai_unconfigured' });
    return null;
  }
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), AI_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/internal/pulse/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Api-Key': key,
      },
      body: JSON.stringify({ userId, dayKey, timezone, context }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({ event: 'pulse.ai_http_error', status: res.status });
      return null;
    }
    const json = await res.json();
    const parsed = aiPulseGenerateResponseSchema.safeParse(json);
    const topInsight = parsed.success ? parsed.data.insights[0] : undefined;
    if (!topInsight) {
      log.warn({ event: 'pulse.ai_malformed_or_empty_response' });
      return null;
    }
    return topInsight;
  } catch (err) {
    log.warn({ event: 'pulse.ai_fetch_error', err: String(err) });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function persistPulseInsight(
  userId: string,
  dayKey: string,
  insight: AiPulseInsight,
): Promise<void> {
  const db = getDb();
  await db
    .insert(pulseInsights)
    .values({
      user_id: userId,
      insight_type: insight.insightType.slice(0, 40),
      triggering_event_id: insight.triggeringEventId,
      title: insight.content.title,
      description: insight.content.description,
      rationale: insight.content.rationale,
      cta_url: insight.content.ctaUrl,
      cta_label: insight.content.ctaLabel,
      day_key: dayKey,
    })
    .onConflictDoNothing();
}

/** Fire-and-forget orchestrator — never blocks the dashboard response, never
 * writes a row on failure (`pulseNudge: null`, today's existing safe
 * default, remains correct in every failure mode). */
export async function maybeGeneratePulseInsight(
  userId: string,
  plan: PlanSlug,
  latestRow: PulseInsightRow | null,
  cards: {
    trajectoryProgress: DashboardResponse['trajectoryProgress'];
    upcomingSessions: DashboardResponse['upcomingSessions'];
  },
): Promise<void> {
  // discover never sees pulseNudge content — the frontend's lock is keyed
  // off gates.pulseInsightsLimit === 0 alone, so generating for this tier
  // would just be a wasted AI call.
  if (!(await hasFeature(plan, 'pulseInsights'))) return;

  const timezone = await loadUserTimezone(userId);
  const todayKey = zonedDateAndMinutes(new Date(), timezone).date;
  if (latestRow?.day_key === todayKey) return;

  const weeklyLimit = await getPulseInsightsPerWeek(plan);
  if (weeklyLimit !== null) {
    const db = getDb();
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recent = await db
      .select({ id: pulseInsights.id })
      .from(pulseInsights)
      .where(
        and(
          eq(pulseInsights.user_id, userId),
          gte(pulseInsights.created_at, sevenDaysAgo),
        ),
      );
    if (recent.length >= weeklyLimit) return;
  }

  const context = await buildPulseContext(userId, cards.trajectoryProgress, cards.upcomingSessions);
  const insight = await callAiPulseGenerate(userId, todayKey, timezone, context);
  if (!insight) return;
  await persistPulseInsight(userId, todayKey, insight);
}

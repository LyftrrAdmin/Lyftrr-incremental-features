// Shared type contracts between backend team (apps/backend) and AI/Workers team (apps/AI + worker).
// Backend writes to BullMQ using TrajectoryJobPayload.
// Worker reads TrajectoryJobPayload and publishes TrajectorySSEEvent to Redis events:{userId}.

// ─── BullMQ job payload ───────────────────────────────────────────────────────
// Backend team writes this when enqueuing jobs.
// AI/Workers team reads this when processing jobs.

export type TrajectoryJobType = 'generate' | 'select' | 'refine' | 'legacy'

export interface TrajectoryJobPayload {
  userId: string
  generationId: string
  jobType: TrajectoryJobType
  profileSnapshot: {
    currentRole: string
    targetRole: string
    yearsExperience: number
    skills: string[]
    industry: string
    careerAmbition?: string
    targetTimeline?: string
  }
  // 'select' jobs only
  selectedPathId?: string
  // 'refine' jobs only
  refinementRequest?: {
    freeTextRequest?: string
    timelineMonths?: number
    weeklyHours?: number
    stages?: Array<{ id: string; name: string }>
    skillPriorities?: Array<{ skill: string; priority: 'priority' | 'normal' }>
    resetToOriginal?: boolean
  }
}

// ─── Redis SSE event shapes ───────────────────────────────────────────────────
// AI/Workers team publishes these to Redis channel events:{userId}.
// Backend SSE handler subscribes and forwards them to the client EventSource.
// Shapes match docs/ai-trajectory-contracts.md exactly.

export type TrajectorySSEEventType =
  | 'queued'
  | 'progress'
  | 'retrying'
  | 'paths_ready'
  | 'complete'

export interface TrajectoryPathOptionSSE {
  id: string
  pathName: string
  matchScorePct: number
  isBestMatch: boolean
  roiIndicator: string
  salaryLpa: string
  timelineLabel: string
  skillGapCount: number
  effortLevel: 'low' | 'medium' | 'high' | 'very_high'
  whyThisPath: string
  isSelected: boolean
}

export interface TrajectorySSEEvent {
  type: TrajectorySSEEventType
  jobId: string
  generationId: string
  // 'progress'
  message?: string
  pct?: number
  // 'paths_ready' — always fired; personalised or best-match baseline, treat identically
  paths?: TrajectoryPathOptionSSE[]
  // 'complete'
  trajectoryId?: string
}

// ─── Milestone/skill update events ───────────────────────────────────────────
// Published by backend team (PATCH /milestones/:id, PATCH /skills).
// Consumed by clients subscribed to GET /api/trajectory/updates SSE.

export interface MilestoneUpdatedEvent {
  type: 'milestone_updated'
  milestoneId: string
  stageId: string
  status: string
  stageCompletionPct: number
  trajectoryProgressPct: number
}

export interface SkillUpdatedEvent {
  type: 'skill_updated'
  stageId: string
  skill: string
  status: 'pending' | 'acquired'
}

export interface StatsUpdatedEvent {
  type: 'stats_updated'
  stats: {
    totalSkills: number
    skillsAcquired: number
    totalMilestones: number
    milestonesDone: number
    estCompletionMonths: number
  }
}

export type TrajectoryUpdateEvent = MilestoneUpdatedEvent | SkillUpdatedEvent | StatsUpdatedEvent

import { Router } from 'express';
import { config } from '../../config';
import { requireAdmin } from '../../lib/require-admin';

export const adminModelLabRouter = Router();

/**
 * Internal-only: lets an admin trigger AI trajectory generation with an
 * explicit model choice (e.g. "oss-120b", "gemini-3.5-flash" — see the AI
 * service's app/llm/model_registry.py for the full list), synchronously,
 * bypassing the normal async job queue. This is a testing/comparison tool,
 * not part of the real user-facing generation flow — the model is only ever
 * used for the one request an admin explicitly triggers here.
 */
const MODEL_LAB_FETCH_TIMEOUT_MS = 60_000;

async function callAiInternal(path: string, body: unknown): Promise<{ status: number; json: unknown }> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) {
    throw new Error('ai_service_unconfigured');
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), MODEL_LAB_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Api-Key': key,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  } finally {
    clearTimeout(t);
  }
}

adminModelLabRouter.post('/generate-paths', async (req, res) => {
  if (!(await requireAdmin(req, res))) return;
  const { profile, model } = req.body ?? {};
  if (!profile || typeof profile !== 'object') {
    res.status(422).json({ error: 'profile_required' });
    return;
  }
  try {
    const { status, json } = await callAiInternal('/internal/trajectory/generate-paths', {
      profile,
      model,
    });
    res.status(status).json(json);
  } catch (e) {
    res.status(502).json({ error: 'ai_service_unreachable', detail: String(e) });
  }
});

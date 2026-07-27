import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { authenticateTrajectoryRequest } from '../middleware/trajectory-auth';
import { upsertUserSkills } from '../services/user-skills.service';
import { resolveAndPersistProfileRoles } from '../services/role-resolution.service';
import { getNextQuestion, submitAnswer } from '../services/baseline-questionnaire.service';

const scoreSchema = z.object({
  skillKey: z.string().min(1),
  proficiency: z.number().int().min(0).max(3),
  source: z.string().default('baseline_questionnaire'),
});

const completeSchema = z.object({
  scores: z.array(scoreSchema).min(1),
});

const answerSchema = z.object({
  skillKey: z.string().min(1),
  chosenAnchorLevel: z.number().int().min(0).max(3),
});

export const baselineRouter = Router();

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

baselineRouter.get('/next', async (req: Request, res: Response) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const result = await getNextQuestion(ctx.userId);
  res.json(result);
});

baselineRouter.post('/answer', async (req: Request, res: Response) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const parsed = answerSchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: 'invalid_body', details: parsed.error.flatten() });
    return;
  }

  const result = await submitAnswer(
    ctx.userId,
    parsed.data.skillKey,
    parsed.data.chosenAnchorLevel,
  );
  res.json(result);
});

baselineRouter.post('/complete', async (req: Request, res: Response) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const parsed = completeSchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: 'invalid_body', details: parsed.error.flatten() });
    return;
  }

  await upsertUserSkills(
    ctx.userId,
    parsed.data.scores.map((s) => ({
      skillKey: s.skillKey,
      proficiency: s.proficiency,
      source: s.source,
    })),
  );
  await resolveAndPersistProfileRoles(ctx.userId);
  res.json({ ok: true });
});

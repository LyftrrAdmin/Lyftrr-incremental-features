import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticateTrajectoryRequest } from '../middleware/trajectory-auth';
import { upsertUserSkills } from '../services/user-skills.service';
import { resolveAndPersistProfileRoles } from '../services/role-resolution.service';

const scoreSchema = z.object({
  skillKey: z.string().min(1),
  proficiency: z.number().int().min(0).max(3),
  source: z.string().default('baseline_questionnaire'),
});

const completeSchema = z.object({
  scores: z.array(scoreSchema).min(1),
});

export const baselineRouter = Router();

baselineRouter.use(authenticateTrajectoryRequest);

baselineRouter.post('/complete', async (req: Request, res: Response) => {
  const ctx = (req as Request & { trajectoryAuth?: { userId: string } })
    .trajectoryAuth;
  if (!ctx?.userId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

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

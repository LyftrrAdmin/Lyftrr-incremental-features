import type { Response } from 'express';
import { ProfileSkillValidationError } from '../services/skills-validation.service';

export function handleOnboardingError(res: Response, err: unknown): boolean {
  if (err instanceof ProfileSkillValidationError) {
    const body: Record<string, unknown> = {
      success: false,
      error: err.code,
      message: err.message,
    };
    if (err.invalidKeys?.length) {
      body['invalidKeys'] = err.invalidKeys;
    }
    const status = err.code === 'skills_catalog_unavailable' ? 503 : 400;
    res.status(status).json(body);
    return true;
  }
  return false;
}

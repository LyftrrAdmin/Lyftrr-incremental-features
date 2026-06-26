import type { Response } from 'express';
import { ProfileSkillValidationError } from '../services/skills-validation.service';

// Thrown when a rejected Lifter tries to re-apply before the cooldown expires.
export class VerificationCooldownError extends Error {
  readonly daysRemaining: number;
  constructor(daysRemaining: number) {
    super(`You can re-apply in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}.`);
    this.name = 'VerificationCooldownError';
    this.daysRemaining = daysRemaining;
  }
}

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

  if (err instanceof VerificationCooldownError) {
    res.status(429).json({
      success:       false,
      error:         'verification_cooldown',
      message:       err.message,
      daysRemaining: err.daysRemaining,
    });
    return true;
  }

  return false;
}

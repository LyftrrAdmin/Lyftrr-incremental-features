import { randomBytes, randomUUID } from 'crypto';

export function newGenerationUuid(): string {
  return randomUUID();
}

export function formatJobId(): string {
  return `job_${randomBytes(6).toString('hex')}`;
}

export function formatGenerationId(uuid: string): string {
  return `gen_${uuid.replace(/-/g, '')}`;
}

export function formatTrajectoryId(uuid: string): string {
  return `traj_${uuid.replace(/-/g, '')}`;
}

export function formatMilestoneId(uuid: string): string {
  return `ms_${uuid.replace(/-/g, '')}`;
}

export function bullMqJobIdFromPublicJobId(publicJobId: string): string {
  return publicJobId.replace(/[^a-zA-Z0-9:_-]/g, '_').slice(0, 128);
}

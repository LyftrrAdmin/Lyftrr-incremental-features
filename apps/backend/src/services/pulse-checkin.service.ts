import { desc, eq } from 'drizzle-orm';
import { getDb } from '../db';
import { pulseCheckins } from '../db/schema';
import {
  PULSE_ENERGY_OPTIONS,
  type PulseCheckinRequest,
  type PulseCheckinResponse,
} from '../contracts/pulse';

type PulseEnergy = (typeof PULSE_ENERGY_OPTIONS)[number];

function isPulseEnergy(value: string): value is PulseEnergy {
  return (PULSE_ENERGY_OPTIONS as readonly string[]).includes(value);
}

function toView(row: typeof pulseCheckins.$inferSelect): PulseCheckinResponse {
  const energy: PulseEnergy = isPulseEnergy(row.energy) ? row.energy : 'Steady';
  return {
    id: row.id,
    energy,
    lifeChange: row.life_change,
    blockers: row.blockers,
    createdAt: row.created_at.toISOString(),
  };
}

export async function submitPulseCheckin(
  userId: string,
  input: PulseCheckinRequest,
): Promise<PulseCheckinResponse> {
  const db = getDb();
  const [row] = await db
    .insert(pulseCheckins)
    .values({
      user_id: userId,
      energy: input.energy,
      life_change: input.lifeChange,
      blockers: input.blockers?.trim() ? input.blockers.trim() : null,
    })
    .returning();

  if (!row) {
    throw new Error('pulse_checkin_insert_failed');
  }
  return toView(row);
}

export async function getLatestPulseCheckin(
  userId: string,
): Promise<PulseCheckinResponse | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(pulseCheckins)
    .where(eq(pulseCheckins.user_id, userId))
    .orderBy(desc(pulseCheckins.created_at))
    .limit(1);

  return row ? toView(row) : null;
}

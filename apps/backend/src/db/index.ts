import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

// Applied after drizzle-kit migrate — raw SQL trigger not tracked in drizzle journal
const AUDIT_TRIGGER_SQL = `
CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: UPDATE and DELETE are not permitted';
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'audit_logs' AND trigger_name = 'audit_logs_immutable'
  ) THEN
    CREATE TRIGGER audit_logs_immutable
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_modification();
  END IF;
END $$;
`;

export async function ensureAuditTrigger(
  connectionString: string,
): Promise<void> {
  const client = new Pool({ connectionString, max: 1 });
  try {
    await client.query(AUDIT_TRIGGER_SQL);
  } finally {
    await client.end();
  }
}

// Applied after drizzle-kit migrate — raw SQL triggers not tracked in drizzle journal
// (same precedent as AUDIT_TRIGGER_SQL above). Keeps lifter_match_index in sync
// automatically from the real source tables — no application code writes to this
// table directly, so a future write path can never forget to update it. Each trigger
// always recomputes its column(s) fresh from the source tables, never patches
// incrementally (same discipline as profiles.rating_avg / the reputation scores).
const LIFTER_MATCH_INDEX_TRIGGERS_SQL = `
CREATE OR REPLACE FUNCTION sync_lifter_match_index_skills()
RETURNS TRIGGER AS $$
DECLARE
  target_lifter_id uuid;
BEGIN
  target_lifter_id := COALESCE(NEW.lifter_id, OLD.lifter_id);
  INSERT INTO lifter_match_index (lifter_id, skill_keys, updated_at)
  VALUES (
    target_lifter_id,
    COALESCE((SELECT array_agg(skill_key) FROM lifter_skills WHERE lifter_id = target_lifter_id), '{}'),
    now()
  )
  ON CONFLICT (lifter_id) DO UPDATE SET skill_keys = EXCLUDED.skill_keys, updated_at = now();
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS lifter_match_index_sync_skills ON lifter_skills;
CREATE TRIGGER lifter_match_index_sync_skills
AFTER INSERT OR UPDATE OR DELETE ON lifter_skills
FOR EACH ROW EXECUTE FUNCTION sync_lifter_match_index_skills();

CREATE OR REPLACE FUNCTION sync_lifter_match_index_role()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO lifter_match_index (lifter_id, track_id, ordinal, updated_at)
  VALUES (
    NEW.user_id,
    NEW.role_resolution_meta -> 'current' ->> 'trackId',
    (NEW.role_resolution_meta -> 'current' ->> 'ordinal')::integer,
    now()
  )
  ON CONFLICT (lifter_id) DO UPDATE SET
    track_id = EXCLUDED.track_id,
    ordinal = EXCLUDED.ordinal,
    updated_at = now();
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS lifter_match_index_sync_role ON profiles;
CREATE TRIGGER lifter_match_index_sync_role
AFTER UPDATE OF role_resolution_meta ON profiles
FOR EACH ROW EXECUTE FUNCTION sync_lifter_match_index_role();

-- Keeps the matching index's rating/reliability columns current whenever either
-- source changes: profiles.rating_avg (written directly by feedback.service.ts's
-- submitFeedback on every new review) and profiles.lifter_reliability_score
-- (written by reputation.service.ts's refreshReputationScore, called after every
-- feedback submission, cancellation, and the reliability worker's no-show/late-join
-- sweep). This is the "AI matching weights refresh" P3-BE-06.2 asked for, via this
-- table's existing trigger-sync mechanism rather than a new async job. Deliberately
-- does NOT touch the pre-existing, still-unused reputation_score column — that's
-- the blended score, and reusing it here would double-count reliability against
-- the independent reliability_score below.
CREATE OR REPLACE FUNCTION sync_lifter_match_index_rating_reliability()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO lifter_match_index (lifter_id, rating_score, reliability_score, updated_at)
  VALUES (
    NEW.user_id,
    CASE WHEN NEW.rating_avg IS NULL THEN NULL ELSE (NEW.rating_avg * 20)::integer END,
    NEW.lifter_reliability_score,
    now()
  )
  ON CONFLICT (lifter_id) DO UPDATE SET
    rating_score = EXCLUDED.rating_score,
    reliability_score = EXCLUDED.reliability_score,
    updated_at = now();
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS lifter_match_index_sync_rating_reliability ON profiles;
CREATE TRIGGER lifter_match_index_sync_rating_reliability
AFTER UPDATE OF rating_avg, lifter_reliability_score ON profiles
FOR EACH ROW EXECUTE FUNCTION sync_lifter_match_index_rating_reliability();

-- Shared by both bookability triggers below — each recomputes the full two-part
-- answer from scratch whenever either source table changes, rather than trying to
-- patch just "their half" of it, so both always land on the same correct answer
-- without needing to coordinate with each other.
CREATE OR REPLACE FUNCTION sync_lifter_match_index_bookable(target_lifter_id uuid)
RETURNS void AS $$
DECLARE
  bookable boolean;
BEGIN
  SELECT
    EXISTS(SELECT 1 FROM verification_status WHERE user_id = target_lifter_id AND status = 'approved')
    AND EXISTS(SELECT 1 FROM service_offerings WHERE lifter_id = target_lifter_id AND is_active = true AND approval_status = 'approved')
  INTO bookable;

  INSERT INTO lifter_match_index (lifter_id, is_bookable, updated_at)
  VALUES (target_lifter_id, bookable, now())
  ON CONFLICT (lifter_id) DO UPDATE SET is_bookable = EXCLUDED.is_bookable, updated_at = now();
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION trg_sync_bookable_from_verification()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM sync_lifter_match_index_bookable(COALESCE(NEW.user_id, OLD.user_id));
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS lifter_match_index_sync_bookable_from_verification ON verification_status;
CREATE TRIGGER lifter_match_index_sync_bookable_from_verification
AFTER INSERT OR UPDATE OR DELETE ON verification_status
FOR EACH ROW EXECUTE FUNCTION trg_sync_bookable_from_verification();

CREATE OR REPLACE FUNCTION trg_sync_bookable_from_offerings()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM sync_lifter_match_index_bookable(COALESCE(NEW.lifter_id, OLD.lifter_id));
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS lifter_match_index_sync_bookable_from_offerings ON service_offerings;
CREATE TRIGGER lifter_match_index_sync_bookable_from_offerings
AFTER INSERT OR UPDATE OR DELETE ON service_offerings
FOR EACH ROW EXECUTE FUNCTION trg_sync_bookable_from_offerings();
`;

export async function ensureLifterMatchIndexTriggers(
  connectionString: string,
): Promise<void> {
  const client = new Pool({ connectionString, max: 1 });
  try {
    await client.query(LIFTER_MATCH_INDEX_TRIGGERS_SQL);
  } finally {
    await client.end();
  }
}

let dbInstance: ReturnType<typeof drizzle> | null = null;
let pool: Pool | null = null;

export function getDb() {
  if (!dbInstance) {
    const databaseUrl = process.env['DATABASE_URL'];
    if (!databaseUrl) throw new Error('DATABASE_URL is required');
    pool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
    });
    dbInstance = drizzle(pool, { schema });
  }
  return dbInstance;
}

export const db = new Proxy({} as ReturnType<typeof getDb>, {
  get(_target, prop, receiver) {
    return Reflect.get(getDb(), prop, receiver);
  },
});

export function getPool(): Pool | null {
  return pool;
}

export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    dbInstance = null;
  }
}

export type DrizzleDB = ReturnType<typeof getDb>;
export { schema };

import { pgTable, uuid, text, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { auditActionEnum } from './enums';

export const auditLogs = pgTable('audit_logs', {
  id:            uuid('id').primaryKey().defaultRandom(),
  // No FK to users.id: audit_logs is append-only (see the audit_logs_immutable
  // trigger in db/index.ts), so it must outlive the actor it records. A live
  // FK with an ON DELETE cascade action collided with that trigger — deleting
  // a user made Postgres try to UPDATE this column to NULL as the cascade,
  // which the immutability trigger then blocked, rolling back the entire
  // user deletion. A plain uuid preserves the historical actor id forever,
  // even past account deletion, which is what an audit trail is for.
  actor_user_id: uuid('actor_user_id'),
  action:        auditActionEnum('action').notNull(),
  entity_type:   text('entity_type').notNull(),
  entity_id:     uuid('entity_id').notNull(),
  metadata:      jsonb('metadata'), // NO PII — IDs and state only
  created_at:    timestamp('created_at').notNull().defaultNow(),
});

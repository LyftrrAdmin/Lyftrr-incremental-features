import { pgTable, uuid, text, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';
import { auditActionEnum } from './enums';

export const auditLogs = pgTable('audit_logs', {
  id:            uuid('id').primaryKey().defaultRandom(),
  actor_user_id: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action:        auditActionEnum('action').notNull(),
  entity_type:   text('entity_type').notNull(),
  entity_id:     uuid('entity_id').notNull(),
  metadata:      jsonb('metadata'), // NO PII — IDs and state only
  created_at:    timestamp('created_at').notNull().defaultNow(),
});

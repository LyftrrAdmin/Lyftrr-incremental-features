import { pgTable, uuid, text, timestamp, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { supportTicketStatusEnum } from './enums';

export const supportTickets = pgTable('support_tickets', {
  id:              uuid('id').primaryKey().defaultRandom(),
  raised_by:       uuid('raised_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  title:           text('title').notNull(),
  description:     text('description').notNull(),
  // Private GCS object key, not a public URL — resolved to a short-lived signed
  // read URL on request via GET /:id/attachment-url. Null when no file was attached.
  attachment_key:  text('attachment_key'),
  status:          supportTicketStatusEnum('status').notNull().default('open'),
  admin_notes:     text('admin_notes'),
  resolved_by:     uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  resolved_at:     timestamp('resolved_at', { withTimezone: true }),
  created_at:      timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at:      timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  raisedByStatusCreatedIdx: index('support_tickets_raised_by_status_created_idx').on(table.raised_by, table.status, table.created_at),
  statusIdx:                index('support_tickets_status_idx').on(table.status),
}));

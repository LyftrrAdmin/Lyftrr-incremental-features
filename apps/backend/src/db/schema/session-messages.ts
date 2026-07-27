import { pgTable, uuid, text, timestamp, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { sessions } from './sessions';

// P3-BE-04.2: in-session chat, persisted via an explicit dual-write from the
// frontend alongside 100ms's own ephemeral broadcast (there is no 100ms webhook
// for chat messages — see video.service.ts's webhook handler comment). Never
// anonymized — this is a private transcript, visible only to the two
// participants (GET /api/sessions/:id/messages).
export const sessionMessages = pgTable('session_messages', {
  id:         uuid('id').primaryKey().defaultRandom(),
  session_id: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'restrict' }),
  sender_id:  uuid('sender_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  content:    text('content').notNull(),
  sent_at:    timestamp('sent_at').notNull().defaultNow(),
}, (table) => ({
  sessionSentAtIdx: index('session_messages_session_sent_at_idx').on(table.session_id, table.sent_at),
}));

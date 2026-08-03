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
  // Nullable: an attachment-only message has no text content. Service layer
  // requires at least one of content/attachment_key to be present.
  content:    text('content'),
  // Private-bucket object key (never a bare URL) — same pattern as dispute
  // evidence / support-ticket attachments. Null when this message has no file.
  attachment_key:      text('attachment_key'),
  attachment_mime:     text('attachment_mime'),
  attachment_filename: text('attachment_filename'),
  sent_at:    timestamp('sent_at').notNull().defaultNow(),
}, (table) => ({
  sessionSentAtIdx: index('session_messages_session_sent_at_idx').on(table.session_id, table.sent_at),
}));

import { pgTable, uuid, text, timestamp, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { peerConnectRequests } from './peer-connect-requests';

// Text-only by design for this story — no attachment fields (unlike
// session_messages), matching the story's plain "message a peer" scope.
export const peerMessages = pgTable('peer_messages', {
  id:            uuid('id').primaryKey().defaultRandom(),
  connection_id: uuid('connection_id').notNull().references(() => peerConnectRequests.id, { onDelete: 'cascade' }),
  sender_id:     uuid('sender_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  content:       text('content').notNull(),
  sent_at:       timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  connectionSentAtIdx: index('peer_messages_connection_sent_at_idx').on(table.connection_id, table.sent_at),
}));

import { pgTable, uuid, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { users } from './users';
import { sessionMessages } from './session-messages';

// One row per (message, user, emoji) — a real, persisted reaction, not a
// broadcast-only ephemeral thing like Raise Hand. A reaction on a specific
// message should still be there after a reload/rejoin.
export const sessionMessageReactions = pgTable('session_message_reactions', {
  id:         uuid('id').primaryKey().defaultRandom(),
  message_id: uuid('message_id').notNull().references(() => sessionMessages.id, { onDelete: 'cascade' }),
  user_id:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  emoji:      text('emoji').notNull(),
  created_at: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  // Toggling the same emoji twice removes it rather than stacking duplicates.
  oneReactionPerUserPerEmoji: uniqueIndex('session_message_reactions_unique_idx')
    .on(table.message_id, table.user_id, table.emoji),
}));

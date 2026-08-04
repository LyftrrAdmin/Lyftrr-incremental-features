import { pgTable, uuid, timestamp, uniqueIndex, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { peerConnectStatusEnum } from './enums';

// One row per direction — a request from A to B is a distinct row from B to A.
// The service layer auto-accepts a mutual request (see peer-connect.service.ts's
// sendConnectRequest) rather than the schema enforcing a canonical pair
// ordering; a unique index on the ordered pair is enough to stop the same
// direction being requested twice.
export const peerConnectRequests = pgTable('peer_connect_requests', {
  id:            uuid('id').primaryKey().defaultRandom(),
  requester_id:  uuid('requester_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  recipient_id:  uuid('recipient_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status:        peerConnectStatusEnum('status').notNull().default('pending'),
  responded_at:  timestamp('responded_at', { withTimezone: true }),
  created_at:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pairUnique:       uniqueIndex('peer_connect_requests_pair_unique').on(table.requester_id, table.recipient_id),
  requesterStatusIdx: index('peer_connect_requests_requester_status_idx').on(table.requester_id, table.status),
  recipientStatusIdx: index('peer_connect_requests_recipient_status_idx').on(table.recipient_id, table.status),
}));

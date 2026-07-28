import { pgTable, uuid, text, timestamp, uniqueIndex, jsonb } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users';
import { serviceOfferings } from './service-offerings';
import { sessionStatusEnum } from './enums';

export type SessionAgendaItem = {
  label: string;
  duration_minutes: number;
};

export const sessions = pgTable('sessions', {
  id:            uuid('id').primaryKey().defaultRandom(),
  riser_id:      uuid('riser_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  lifter_id:     uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  offering_id:   uuid('offering_id').references(() => serviceOfferings.id, { onDelete: 'set null' }),
  status:        sessionStatusEnum('status').notNull().default('PENDING'),
  // Who cancelled — null until CANCELLED. A raw actor id (not a role label) so
  // "was it the lifter" is always derived by comparing to lifter_id/riser_id,
  // never a separately-stored fact that could drift from them.
  cancelled_by:  uuid('cancelled_by').references(() => users.id, { onDelete: 'set null' }),
  topic:         text('topic').notNull(),
  topic_notes:   text('topic_notes'),
  // Manual, Lifter-authored recap of the session — shown to the Riser on the
  // Session Completed screen in place of an AI-generated summary (no AI
  // pipeline for this exists — P3-AI-01.1 — so this is the product's chosen
  // substitute, not a stopgap for it).
  lifter_summary: text('lifter_summary'),
  // Ordered, Lifter-authored agenda for this specific session — set any time
  // before the call starts. Null/empty means the Lifter hasn't set one; the
  // UI shows a real empty state rather than fabricating content.
  agenda: jsonb('agenda').$type<SessionAgendaItem[] | null>(),
  scheduled_at:  timestamp('scheduled_at'),
  video_room_id: text('video_room_id'),
  started_at:    timestamp('started_at'),
  ended_at:      timestamp('ended_at'),
  // Set independently per side from the 100ms peer_joined webhook (video.service.ts).
  // Status only flips SCHEDULED -> IN_PROGRESS once BOTH are non-null.
  riser_joined_at:  timestamp('riser_joined_at'),
  lifter_joined_at: timestamp('lifter_joined_at'),
  created_at:    timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  // A Lifter can't hold two live sessions at the same instant. Partial: only
  // active states reserve the slot, so cancelled/expired times free up for rebooking.
  lifterSlotIdx: uniqueIndex('sessions_lifter_slot_active_idx')
    .on(table.lifter_id, table.scheduled_at)
    .where(sql`${table.status} IN ('ACCEPTED', 'SCHEDULED', 'IN_PROGRESS') AND ${table.scheduled_at} IS NOT NULL`),
  // A Riser can't hold two live requests for the same Lifter at the same instant
  // (guards accidental double-submit). PENDING is included, so a duplicate request
  // is blocked before acceptance; terminal states (cancelled/etc.) allow rebooking.
  riserSlotIdx: uniqueIndex('sessions_riser_slot_active_idx')
    .on(table.riser_id, table.lifter_id, table.scheduled_at)
    .where(sql`${table.status} IN ('PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS') AND ${table.scheduled_at} IS NOT NULL`),
}));

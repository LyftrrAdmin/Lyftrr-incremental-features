import { pgTable, uuid, text, timestamp, uniqueIndex, jsonb, integer } from 'drizzle-orm/pg-core';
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
  // Captured from the booked offering at booking time, same treatment as
  // session_payments.amount_paise for price — the offering itself can be
  // deleted later (a real, intentional Lifter action, not just legacy data;
  // see DELETE /api/lifter/offerings/:id) without losing this session's own
  // real duration. Null only for sessions booked before this column existed
  // whose offering has since been deleted too (truly unrecoverable).
  duration_minutes: integer('duration_minutes'),
  status:        sessionStatusEnum('status').notNull().default('PENDING'),
  // Who cancelled — null until CANCELLED. A raw actor id (not a role label) so
  // "was it the lifter" is always derived by comparing to lifter_id/riser_id,
  // never a separately-stored fact that could drift from them.
  cancelled_by:  uuid('cancelled_by').references(() => users.id, { onDelete: 'set null' }),
  // Free-text reason the cancelling party gave at cancel time (optional). Distinct
  // from session_disputes.reason, which is raised post-session by the Riser over
  // a completed session's outcome — this is the pre-session "why are you cancelling".
  cancellation_reason: text('cancellation_reason'),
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
  // Set when the request enters PENDING; the Lifter must accept/decline/suggest
  // an alternative before this instant or the session-response-expiry sweep
  // auto-expires it. Null once the Lifter has responded (any outcome).
  response_deadline: timestamp('response_deadline'),
  // The proposing party's new time while status = PENDING_RESCHEDULE_CONFIRMATION.
  // Distinct from scheduled_at (the original requested time) so the other
  // party's confirm/reject UI can show both. Null outside that state.
  proposed_alternative_at: timestamp('proposed_alternative_at'),
  // Who proposed the pending reschedule (riser_id or lifter_id) — null outside
  // PENDING_RESCHEDULE_CONFIRMATION. Lets respondToReschedule tell "the other
  // party" apart from the proposer now that either side can initiate, and lets
  // the UI address "waiting for X" / "respond to X" copy correctly.
  reschedule_proposed_by: uuid('reschedule_proposed_by').references(() => users.id, { onDelete: 'set null' }),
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
  // PENDING_RESCHEDULE_CONFIRMATION is included — the original scheduled_at slot
  // stays held while a proposed reschedule awaits the other party's decision,
  // since the booking hasn't actually been given up yet.
  lifterSlotIdx: uniqueIndex('sessions_lifter_slot_active_idx')
    .on(table.lifter_id, table.scheduled_at)
    .where(sql`${table.status} IN ('ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RESCHEDULE_CONFIRMATION') AND ${table.scheduled_at} IS NOT NULL`),
  // A Riser can't hold two live requests for the same Lifter at the same instant
  // (guards accidental double-submit). PENDING is included, so a duplicate request
  // is blocked before acceptance; terminal states (cancelled/etc.) allow rebooking.
  riserSlotIdx: uniqueIndex('sessions_riser_slot_active_idx')
    .on(table.riser_id, table.lifter_id, table.scheduled_at)
    .where(sql`${table.status} IN ('PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RESCHEDULE_CONFIRMATION') AND ${table.scheduled_at} IS NOT NULL`),
}));

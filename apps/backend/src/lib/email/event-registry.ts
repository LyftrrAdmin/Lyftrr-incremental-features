/**
 * Every backend-originated email event, in one place, each with its own on/off
 * switch. Independent of and layered on top of each user's own
 * `notification_prefs` (per-user opt-out) — this is the ops-level kill switch:
 * flip a boolean here and redeploy to silence a category platform-wide.
 *
 * A plain in-code config, not a DB table: this changes rarely (an ops decision,
 * not user data), and every other backend toggle already follows the same
 * edit-and-restart model (POSTMARK_SERVER_TOKEN, etc.) — a live DB layer here
 * would be the one inconsistent, over-built piece.
 */
export const EMAIL_EVENT_REGISTRY = {
  trajectory_updated:            { enabled: true },
  session_request_expired:       { enabled: true },
  fund_account_required:         { enabled: true },
  payout_reversed:                { enabled: true },
  payout_paid_manually:           { enabled: true },
  peer_connect_request_received: { enabled: true },
  peer_connect_request_accepted: { enabled: true },
  peer_message_received:         { enabled: true },
  verification_rejected:         { enabled: true },
  verification_request_changes:  { enabled: true },
  session_payment_receipt:       { enabled: true },
  session_booking_requested:     { enabled: true },
  session_booking_confirmed:     { enabled: true },
  session_cancelled:             { enabled: true },
  session_reschedule_confirmed:  { enabled: true },
  session_feedback_requested:    { enabled: true },
  session_reminder_24h:          { enabled: true },
  session_reminder_1h:           { enabled: true },
  session_reminder_15m:          { enabled: true },
  // Clerk-generated notifications self-delivered via the transactional-email
  // queue — keys match Clerk's own template slugs exactly, see
  // routes/webhooks/clerk.ts. OTP/credential templates (verification_code,
  // reset_password_code, magic link, invitation) are deliberately absent —
  // they still route through Clerk's own delivery, not this pipeline.
  account_locked:                { enabled: true },
  password_changed:              { enabled: true },
  password_removed:              { enabled: true },
  primary_email_address_changed: { enabled: true },
  sign_in_from_new_device:       { enabled: true },
  // Feed notifications are in-app / push only — never email.
  feed_post_liked:               { enabled: false },
  feed_post_commented:           { enabled: false },
  feed_comment_replied:          { enabled: false },
  feed_comment_liked:            { enabled: false },
  feed_post_shared:              { enabled: false },
  feed_post_published:           { enabled: false },
  feed_report_outcome:           { enabled: false },
  // Webinar notifications are in-app / push only for now (e-mail templates are a later step).
  webinar_registered:            { enabled: false },
  webinar_reminder:              { enabled: false },
  webinar_update:                { enabled: false },
  webinar_followup:              { enabled: false },

} as const;

export type EmailEventKey = keyof typeof EMAIL_EVENT_REGISTRY;

export function isEmailEventEnabled(key: EmailEventKey): boolean {
  return EMAIL_EVENT_REGISTRY[key].enabled;
}

export function isKnownEmailEventKey(key: string): key is EmailEventKey {
  return key in EMAIL_EVENT_REGISTRY;
}

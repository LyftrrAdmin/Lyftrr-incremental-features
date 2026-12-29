# Webinars: API and behaviour

One-to-many live sessions (webinars, masterclasses). Version 1 is **free sessions with an external meeting link**.
Base path `/api/webinars`. Errors are `{ "error": "<code>" }`. Dates are ISO-8601 with offset; the UI shows them in the viewer's time zone.

## What version 1 does and does not do
| Does | Does not (yet) |
|---|---|
| Hosts (verified Lifters / admins) create, publish, edit, cancel; add the recording link afterwards | **Paid webinars**: price is stored but locked to free (`WEBINAR_PAID_ENABLED=false`); checkout is not built |
| Public browse and shareable detail page with link-preview metadata | Hosting the live video: the host pastes a Zoom / Meet / 100ms link; Lyftrr reveals it only to registered people in the join window |
| Registration for members **and off-platform guests** (name + email, personal join link) | E-mail confirmations/reminders (in-app notifications only; guests rely on their personal link and the calendar file) |
| Capacity, cancel, reschedule (registered members notified), 24h + 1h reminders, post-event follow-up | Q&A, chat, polls (use the provider's own) |
| Attendance counted when someone opens the join link; host registrant list + CSV | Auto-sync of recording and attendance from a provider |
| Admin hide / cancel with audit log | |

## Public (no login; the viewer's own flags appear when a valid session is sent)
| Request | Notes |
|---|---|
| `GET /api/webinars?phase=upcoming\|past&q=&tag=&cursor=&limit=12` | published, not hidden, not cancelled. `upcoming` = not yet ended |
| `GET /api/webinars/s/:slug` | detail. `host` carries name, photo, headline, experience band, industry, bio and skills (public, no contact details). Never contains `join_url`. `recording_url` only for registered people, the host and admins; `has_recording` is public |
| `GET /api/webinars/s/:slug/calendar.ics` | calendar file |
| `GET /api/webinars/registration/:token` | a guest's personal page data (`registration`, `webinar`, `can_join`) |
| `POST /api/webinars/:id/register` `{}` or `{ name, email, ref? }` | signed-in: `{}`. Guest: name + email (needs `allow_external`). Idempotent. 409 `webinar_full` / `webinar_ended` / `webinar_cancelled`. Rate-limited (20/h per user or visitor IP). Returns `{ registration: { id, status, join_token, is_guest }, webinar }` |
| `POST /api/webinars/:id/unregister` `{}` or `{ token }` | frees the seat |
| `POST /api/webinars/:id/join` `{}` or `{ token }` | returns `{ join_url }` inside the window (start - `WEBINAR_JOIN_EARLY_MINUTES` ... end + 30 min), records attendance once. 403 `join_not_open` (with `opens_at`), 403 `not_registered`, 409 `webinar_ended` |

## Signed-in
| Request | Notes |
|---|---|
| `GET /api/webinars/people?limit=9` (1-20, per list) | `{ webinar_people, journey_people }` for the right-hand column. `webinar_people`: registrants of webinars you host, hosts and fellow registrants of webinars you registered for, and hosts of other upcoming webinars (guests are never listed). `journey_people` (Risers only): Connect peer matches that have an occupation. Connected and declined people are left out. No email or phone is returned |
| `GET /api/webinars/permissions` | `{ can_host, reason }`; reason `hosting_lifters_only` |
| `GET /api/webinars/mine?role=registered\|hosting` | |
| `POST /api/webinars` | create draft. `{ title 5-150, description 20-5000, starts_at, duration_minutes 15-480, capacity?, join_url? (https), allow_external, tags<=5 }`. `price_paise > 0` is rejected (`paid_webinars_unavailable`) |
| `GET /api/webinars/:id` | host only: full view **including `join_url`** |
| `PATCH /api/webinars/:id` | host only. Rescheduling a published webinar notifies registrants and resets reminders. Price is locked after publish (409). Capacity cannot go below registered (409). After the end only `recording_url` can change |
| `POST /api/webinars/:id/publish` | needs `join_url`; creates the public slug. 429 `too_many_upcoming_webinars` |
| `POST /api/webinars/:id/cancel` `{ reason }` | host only; notifies registered members |
| `GET /api/webinars/:id/registrants` | host only |

Spam rules from the Feed apply: muted hosts cannot create/publish (`feed_restricted`), shortener / blocked-domain links are rejected (`blocked_link`).

## Admin
`GET /api/admin/webinars?status=published|draft|cancelled|all` and `PATCH /api/admin/webinars/:id { action: hide | unhide | cancel, reason? }` (hidden webinars disappear from public pages; actions are written to `audit_logs`). UI: Admin, Feed, **Webinars** tab.

## Reminders and follow-up
A repeatable sweep (`webinar_sweep` queue, every `WEBINAR_SWEEP_SECONDS`, runs on the worker) sends, to signed-in registrants only: a 24-hour reminder (skipped if they registered inside 24h), a 1-hour reminder, and about 30 minutes after the end a thank-you to attendees plus a summary to the host. Each is claimed in the database before sending, so it is sent once even if the sweep runs twice.

## Configuration (all optional)
| Env var | Default | Meaning |
|---|---|---|
| `WEBINAR_HOSTS_VERIFIED_LIFTERS_ONLY` | `true` | `false` lets every user host |
| `WEBINAR_PAID_ENABLED` | `false` | keep false until checkout exists |
| `WEBINAR_JOIN_EARLY_MINUTES` | `15` | join link opens this long before the start |
| `WEBINAR_MAX_UPCOMING_PER_HOST` | `5` | spam guard |
| `WEBINAR_SWEEP_SECONDS` | `60` | reminder sweep interval |

Database: migration `0089_webinars` (tables `webinars`, `webinar_tags`, `webinar_registrations`). Frontend routes: `/webinars` (public), `/webinars/:slug` (public), `/webinars/join/:token` (public, personal), `/host-webinar`, `/host-webinar/:id`, `/my-webinars`.

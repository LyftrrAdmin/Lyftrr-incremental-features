# College-Event Runbook — Pre-warm & Watch

> College activations are the design peak (sizing doc v1.1 §4): up to ~200 signups with 40–50%
> landing in one hour. Events are scheduled by us, so worst-case load is a calendar entry.
> This runbook is the agreed alternative to permanent capacity. Owner: Aztra ops (Ameen).

## T–1 day (before the event)

| # | Action | Command / place |
|---|--------|-----------------|
| 1 | Raise API headroom (SSE slots 400 → 800) | `gcloud run services update lyftrr-api --max-instances=10 --region=asia-south1` |
| 2 | Raise worker throughput for trajectory drain | `gcloud run services update lyftrr-worker --max-instances=2 --region=asia-south1` (BullMQ concurrency rides inside each instance) |
| 3 | Verify Vertex quota ≥ 10 concurrent `gemini-3.8-flash` requests on the **global** endpoint (plus `gemini-3.5-flash`, the rate-limit fallback) | Console → IAM & Admin → Quotas → Vertex AI online prediction |
| 4 | Confirm Clerk plan supports the OTP burst (~2× expected signups/hour) | Clerk dashboard → plan limits |
| 5 | Check budget headroom for the month | Billing → Budgets (₹26,500 guard) |
| 6 | If possible, stagger invites (codes valid 24–48h) — cuts the peak 5–10× | GTM team |

## During the event window

- Watch **Cloud Monitoring** dashboards: api instance count, request latency p95, 5xx.
- Watch the trajectory queue drain: worker logs (`[trajectory-worker]`) — queue should clear in <20 min after the spike.
- Alerts already armed: API down, 5xx burst, SQL memory/disk, Redis memory, job failures → email.
- If Vertex throttles (429s in AI service logs): generations queue and retry — no action needed unless drain exceeds ~30 min; then raise worker `--max-instances=3`.

## T+1 day (after the event)

| # | Action |
|---|--------|
| 1 | Revert scaling: api `--max-instances=5`, worker `--max-instances=1` |
| 2 | Pull request-class log split (nav/ai/chat/scheduling) for the event window — feeds the end-Oct re-baseline |
| 3 | Note actual peak signups/hour + queue-drain time in the tracker (`prod-migration-progress.md`) |

## Design values (largest planned event, 2× provisioned)

| Chokepoint | Design | Provisioned | Covered by |
|---|---|---|---|
| Signups/hour (Clerk OTP) | ~150 | ~300 | Clerk production plan (verify per event) |
| Trajectory generations in the hour | ~150 | ~300 | worker concurrency 8–10 + Vertex quota 10 parallel |
| Concurrent SSE connections | ~200 | ~400 | api max-instances 10 during event (800 slots) |
| API burst RPS | ~15–25 | ~50 | within 10-instance scaling |

**Never** raise steady-state minimums for events — pre-warm on the day, revert the day after.

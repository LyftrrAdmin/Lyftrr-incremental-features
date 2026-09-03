-- Re-adds 'queued' to the subscription_status enum. The original attempt at this
-- (0010_queued_subscription_status.sql) was never wired into meta/_journal.json due to
-- a filename collision with 0010_experience_band.sql taking that journal slot, so the
-- migration runner has never executed it on any environment — the enum value has never
-- actually existed anywhere, even though app code (payments.ts) has read/written
-- status = 'queued' since the period-stacking feature shipped. IF NOT EXISTS makes this
-- safe to run regardless of whether any environment somehow already has the value.
ALTER TYPE "subscription_status" ADD VALUE IF NOT EXISTS 'queued';

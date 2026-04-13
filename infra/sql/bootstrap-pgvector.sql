-- Run once in the SAME database as DATABASE_URL (e.g. lyftrr), as postgres / cloudsqlsuperuser.
-- In psql: if prompt shows "postgres=>", run \c lyftrr first — CREATE EXTENSION is per-database.
--
-- Console (no gcloud): Google Cloud → SQL → your instance → open editor / psql → select database "lyftrr" → run the line below.
-- CLI: gcloud auth application-default login  then
--   gcloud sql connect INSTANCE_NAME --user=postgres --database=lyftrr --project=PROJECT < infra/sql/bootstrap-pgvector.sql
CREATE EXTENSION IF NOT EXISTS vector;

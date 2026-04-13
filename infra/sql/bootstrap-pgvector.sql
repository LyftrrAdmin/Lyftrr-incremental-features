-- Run once after Cloud SQL (or any Postgres) database exists, as a superuser / cloudsqlsuperuser:
--   gcloud sql connect INSTANCE_NAME --user=postgres --database=lyftrr < infra/sql/bootstrap-pgvector.sql
CREATE EXTENSION IF NOT EXISTS vector;

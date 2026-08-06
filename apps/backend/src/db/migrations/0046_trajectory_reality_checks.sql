CREATE TABLE "trajectory_reality_checks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "generation_id" text NOT NULL UNIQUE,
  "payload" jsonb NOT NULL,
  "acknowledged_at" timestamp with time zone,
  "resolution" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "trajectory_reality_checks" ADD CONSTRAINT "trajectory_reality_checks_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "trajectory_reality_checks_user_idx" ON "trajectory_reality_checks" ("user_id");

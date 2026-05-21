DO $$ BEGIN
  CREATE TYPE "public"."experience_band" AS ENUM('0-2', '3-5', '6-10', '10-15', '15+');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
ALTER TABLE "profiles" ALTER COLUMN "years_experience" SET DATA TYPE "public"."experience_band" USING (
  CASE
    WHEN "years_experience" IS NULL THEN NULL
    WHEN "years_experience" <= 2 THEN '0-2'
    WHEN "years_experience" <= 5 THEN '3-5'
    WHEN "years_experience" <= 10 THEN '6-10'
    WHEN "years_experience" <= 15 THEN '10-15'
    ELSE '15+'
  END
)::"public"."experience_band";

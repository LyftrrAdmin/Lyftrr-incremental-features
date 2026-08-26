ALTER TABLE "plans" ADD COLUMN "gates" json DEFAULT '{"lifterBooking":false,"communityAccess":false,"milestoneTracking":false,"roiSummary":false,"roadmapDetail":false,"trajectoryDetail":false,"trajectoryRefinement":false,"pulseInsights":false}'::json NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "refinement_limit" integer;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "refinement_cooldown_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "pulse_insights_per_week" integer;

CREATE TYPE "public"."account_status" AS ENUM('active', 'suspended');--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'USER_SUSPENDED' BEFORE 'VERIFICATION_SUBMITTED';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'USER_RESTORED' BEFORE 'VERIFICATION_SUBMITTED';

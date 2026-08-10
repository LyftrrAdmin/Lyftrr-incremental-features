CREATE TYPE "public"."peer_connect_status" AS ENUM('pending', 'accepted', 'declined');--> statement-breakpoint
CREATE TABLE "peer_connect_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requester_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"status" "peer_connect_status" DEFAULT 'pending' NOT NULL,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "peer_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"content" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "peer_connect_requests" ADD CONSTRAINT "peer_connect_requests_requester_id_users_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_connect_requests" ADD CONSTRAINT "peer_connect_requests_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_messages" ADD CONSTRAINT "peer_messages_connection_id_peer_connect_requests_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."peer_connect_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_messages" ADD CONSTRAINT "peer_messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "peer_connect_requests_pair_unique" ON "peer_connect_requests" USING btree ("requester_id","recipient_id");--> statement-breakpoint
CREATE INDEX "peer_connect_requests_requester_status_idx" ON "peer_connect_requests" USING btree ("requester_id","status");--> statement-breakpoint
CREATE INDEX "peer_connect_requests_recipient_status_idx" ON "peer_connect_requests" USING btree ("recipient_id","status");--> statement-breakpoint
CREATE INDEX "peer_messages_connection_sent_at_idx" ON "peer_messages" USING btree ("connection_id","sent_at");

CREATE TABLE "checkouts" (
	"session_id" text PRIMARY KEY NOT NULL,
	"pending_id" uuid NOT NULL,
	"lifter_id" uuid,
	"plan" text NOT NULL,
	"meet_id" uuid,
	"payment_intent" text,
	"already_in" boolean DEFAULT false NOT NULL,
	"refunded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "emails" ALTER COLUMN "lifter_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "to_email" text;--> statement-breakpoint
ALTER TABLE "lifters" ADD COLUMN "join_email" text;--> statement-breakpoint
ALTER TABLE "lifters" ADD COLUMN "join_meet_id" uuid;--> statement-breakpoint
ALTER TABLE "lifters" ADD COLUMN "joined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_lifter_id_lifters_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "lifters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_meet_id_meets_id_fk" FOREIGN KEY ("meet_id") REFERENCES "meets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lifters" ADD CONSTRAINT "lifters_join_meet_id_meets_id_fk" FOREIGN KEY ("join_meet_id") REFERENCES "meets"("id") ON DELETE no action ON UPDATE no action;
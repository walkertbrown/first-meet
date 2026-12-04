ALTER TABLE "lifters" ADD COLUMN "session_days" smallint[] DEFAULT '{1,3,5}'::smallint[] NOT NULL;--> statement-breakpoint
ALTER TABLE "sets" ADD COLUMN "kind" text DEFAULT 'work' NOT NULL;
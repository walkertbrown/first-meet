ALTER TABLE "emails" ADD COLUMN "key" text;--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "drop_after" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "emails_key" ON "emails" USING btree ("key");
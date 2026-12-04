-- one open session per lifter and day: two "Start session" taps at once made two (NerdCider, phase 7, item 3).
-- First the doubles already made go: an empty one when its twin has sets, then the later of two.
DELETE FROM "sessions" a USING "sessions" b WHERE a."done_at" IS NULL AND b."done_at" IS NULL AND a."id" <> b."id" AND a."lifter_id" = b."lifter_id" AND a."week" = b."week" AND a."day" = b."day" AND NOT EXISTS (SELECT 1 FROM "sets" s WHERE s."session_id" = a."id") AND EXISTS (SELECT 1 FROM "sets" s WHERE s."session_id" = b."id");--> statement-breakpoint
DELETE FROM "sessions" a USING "sessions" b WHERE a."done_at" IS NULL AND b."done_at" IS NULL AND a."lifter_id" = b."lifter_id" AND a."week" = b."week" AND a."day" = b."day" AND (a."started_at", a."id") > (b."started_at", b."id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_open_once" ON "sessions" USING btree ("lifter_id","week","day") WHERE done_at is null;

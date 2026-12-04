-- one row per set: two saves of the same set at once (a tap, then its feel) could both insert (phase 7, Dec 3)
DELETE FROM "sets" a USING "sets" b WHERE a."session_id" = b."session_id" AND a."movement" = b."movement" AND a."set_no" = b."set_no" AND a.ctid < b.ctid;--> statement-breakpoint
CREATE UNIQUE INDEX "sets_session_movement_no" ON "sets" USING btree ("session_id","movement","set_no");

CREATE TABLE chapter_notes (
 id TEXT PRIMARY KEY NOT NULL,
 sender TEXT NOT NULL,
 recipient TEXT NOT NULL,
 title TEXT NOT NULL,
 packet TEXT NOT NULL,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX chapter_notes_sender ON chapter_notes(sender,created DESC,id DESC);
--> statement-breakpoint
CREATE INDEX chapter_notes_recipient ON chapter_notes(recipient,created DESC,id DESC);

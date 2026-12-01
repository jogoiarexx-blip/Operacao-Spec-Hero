CREATE TABLE limiar_rooms (
  code TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX limiar_rooms_expiry ON limiar_rooms (expires);
--> statement-breakpoint
CREATE TABLE limiar_signals (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  recipient TEXT NOT NULL,
  sender TEXT NOT NULL,
  created INTEGER NOT NULL,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX limiar_signal_inbox ON limiar_signals (code, recipient, seq);
--> statement-breakpoint
CREATE INDEX limiar_signal_expiry ON limiar_signals (created);

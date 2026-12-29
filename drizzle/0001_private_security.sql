CREATE TABLE private_credentials (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, salt TEXT NOT NULL, digest TEXT NOT NULL, failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE private_sessions (user_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, expires_at INTEGER NOT NULL);

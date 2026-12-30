CREATE TABLE backup_jobs (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', captured_at TEXT, synced_at TEXT, error TEXT, drive_folder_id TEXT, lease_until INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE backup_rows (job_id TEXT NOT NULL, table_name TEXT NOT NULL, row_key TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(job_id,table_name,row_key));
--> statement-breakpoint
CREATE INDEX backup_jobs_status ON backup_jobs(status,created_at);
--> statement-breakpoint
CREATE TABLE backup_settings (singleton INTEGER PRIMARY KEY CHECK(singleton=1), key_hash TEXT NOT NULL, updated_at TEXT NOT NULL, last_poll TEXT);

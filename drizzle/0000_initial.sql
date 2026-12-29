CREATE TABLE club_admin (singleton INTEGER PRIMARY KEY CHECK(singleton=1), user_id TEXT NOT NULL, email TEXT NOT NULL, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE grants (email TEXT PRIMARY KEY, modules TEXT NOT NULL, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE records (id TEXT PRIMARY KEY, module TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1)));
--> statement-breakpoint
CREATE INDEX records_module ON records(module,archived,updated_at);
--> statement-breakpoint
CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, before_data TEXT, after_data TEXT, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX attendance_unique ON records(json_extract(data,'$.jugador'),json_extract(data,'$.fecha')) WHERE module='attendance' AND archived=0;
--> statement-breakpoint
CREATE UNIQUE INDEX player_dni_unique ON records(json_extract(data,'$.dni')) WHERE module='players' AND archived=0 AND json_extract(data,'$.dni') <> '';

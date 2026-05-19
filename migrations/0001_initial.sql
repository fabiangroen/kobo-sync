CREATE TABLE IF NOT EXISTS kobo_user (
  id INTEGER PRIMARY KEY,
  kobo_only_shelves_sync INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS remote_auth_token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  auth_token TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES kobo_user(id),
  token_type INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS kobo_shelf (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER NOT NULL REFERENCES kobo_user(id),
  kobo_sync INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  last_modified INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kobo_book_shelf (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL,
  "order" INTEGER NOT NULL DEFAULT 0,
  shelf_id INTEGER NOT NULL REFERENCES kobo_shelf(id),
  date_added INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kobo_shelf_archive (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES kobo_user(id),
  last_modified INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kobo_read_book (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES kobo_user(id),
  read_status INTEGER NOT NULL DEFAULT 0,
  last_modified INTEGER NOT NULL,
  last_time_started_reading INTEGER,
  times_started_reading INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS kobo_reading_state (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES kobo_user(id),
  book_id INTEGER NOT NULL,
  read_book_id INTEGER REFERENCES kobo_read_book(id),
  last_modified INTEGER NOT NULL,
  priority_timestamp INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kobo_bookmark (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kobo_reading_state_id INTEGER NOT NULL REFERENCES kobo_reading_state(id),
  last_modified INTEGER NOT NULL,
  location_source TEXT,
  location_type TEXT,
  location_value TEXT,
  progress_percent REAL,
  content_source_progress_percent REAL
);

CREATE TABLE IF NOT EXISTS kobo_statistics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kobo_reading_state_id INTEGER NOT NULL REFERENCES kobo_reading_state(id),
  last_modified INTEGER NOT NULL,
  remaining_time_minutes INTEGER,
  spent_reading_minutes INTEGER
);

CREATE TABLE IF NOT EXISTS kobo_archived_book (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES kobo_user(id),
  book_id INTEGER NOT NULL,
  is_archived INTEGER NOT NULL DEFAULT 0,
  last_modified INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kobo_synced_books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES kobo_user(id),
  book_id INTEGER NOT NULL
);

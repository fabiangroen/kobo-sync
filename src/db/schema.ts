import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

// All timestamps stored as Unix milliseconds (integer) to avoid timezone issues.

export const koboUser = sqliteTable("kobo_user", {
  id: integer("id").primaryKey(),
  koboOnlyShelvesSync: integer("kobo_only_shelves_sync", { mode: "boolean" })
    .notNull()
    .default(false),
});

export const remoteAuthToken = sqliteTable("remote_auth_token", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  authToken: text("auth_token").notNull().unique(),
  userId: integer("user_id")
    .notNull()
    .references(() => koboUser.id),
  tokenType: integer("token_type").notNull().default(1),
});

export const shelf = sqliteTable("kobo_shelf", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  uuid: text("uuid").notNull().unique(),
  name: text("name").notNull(),
  isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
  userId: integer("user_id")
    .notNull()
    .references(() => koboUser.id),
  koboSync: integer("kobo_sync", { mode: "boolean" }).notNull().default(false),
  created: integer("created").notNull(), // Unix ms
  lastModified: integer("last_modified").notNull(), // Unix ms
});

export const bookShelf = sqliteTable("kobo_book_shelf", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookId: integer("book_id").notNull(),
  order: integer("order").notNull().default(0),
  shelfId: integer("shelf_id")
    .notNull()
    .references(() => shelf.id),
  dateAdded: integer("date_added").notNull(), // Unix ms
});

export const shelfArchive = sqliteTable("kobo_shelf_archive", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  uuid: text("uuid").notNull(),
  userId: integer("user_id")
    .notNull()
    .references(() => koboUser.id),
  lastModified: integer("last_modified").notNull(), // Unix ms
});

export const readBook = sqliteTable("kobo_read_book", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookId: integer("book_id").notNull(),
  userId: integer("user_id")
    .notNull()
    .references(() => koboUser.id),
  readStatus: integer("read_status").notNull().default(0), // 0=unread,1=finished,2=in_progress
  lastModified: integer("last_modified").notNull(), // Unix ms
  lastTimeStartedReading: integer("last_time_started_reading"), // Unix ms, nullable
  timesStartedReading: integer("times_started_reading").notNull().default(0),
});

export const koboReadingState = sqliteTable("kobo_reading_state", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id")
    .notNull()
    .references(() => koboUser.id),
  bookId: integer("book_id").notNull(),
  readBookId: integer("read_book_id").references(() => readBook.id),
  lastModified: integer("last_modified").notNull(), // Unix ms
  priorityTimestamp: integer("priority_timestamp").notNull(), // Unix ms
});

export const koboBookmark = sqliteTable("kobo_bookmark", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  koboReadingStateId: integer("kobo_reading_state_id")
    .notNull()
    .references(() => koboReadingState.id),
  lastModified: integer("last_modified").notNull(), // Unix ms
  locationSource: text("location_source"),
  locationType: text("location_type"),
  locationValue: text("location_value"),
  progressPercent: real("progress_percent"),
  contentSourceProgressPercent: real("content_source_progress_percent"),
});

export const koboStatistics = sqliteTable("kobo_statistics", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  koboReadingStateId: integer("kobo_reading_state_id")
    .notNull()
    .references(() => koboReadingState.id),
  lastModified: integer("last_modified").notNull(), // Unix ms
  remainingTimeMinutes: integer("remaining_time_minutes"),
  spentReadingMinutes: integer("spent_reading_minutes"),
});

export const archivedBook = sqliteTable("kobo_archived_book", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id")
    .notNull()
    .references(() => koboUser.id),
  bookId: integer("book_id").notNull(),
  isArchived: integer("is_archived", { mode: "boolean" }).notNull().default(false),
  lastModified: integer("last_modified").notNull(), // Unix ms
});

export const koboSyncedBooks = sqliteTable("kobo_synced_books", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id")
    .notNull()
    .references(() => koboUser.id),
  bookId: integer("book_id").notNull(),
});

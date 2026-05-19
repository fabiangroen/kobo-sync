import { and, eq, isNull, or } from "drizzle-orm";
import { KoboDb } from "./db/client.js";
import { archivedBook, bookShelf, koboSyncedBooks, shelfArchive } from "./db/schema.js";
import { now } from "./serializers.js";

export function addSyncedBook(db: KoboDb, userId: number, bookId: number): void {
  const existing = db.select().from(koboSyncedBooks)
    .where(and(eq(koboSyncedBooks.userId, userId), eq(koboSyncedBooks.bookId, bookId)))
    .get();
  if (!existing) {
    db.insert(koboSyncedBooks).values({ userId, bookId }).run();
  }
}

export function removeSyncedBook(db: KoboDb, bookId: number, userId?: number): void {
  if (userId !== undefined) {
    db.delete(koboSyncedBooks)
      .where(and(eq(koboSyncedBooks.userId, userId), eq(koboSyncedBooks.bookId, bookId)))
      .run();
  } else {
    db.delete(koboSyncedBooks).where(eq(koboSyncedBooks.bookId, bookId)).run();
  }
}

export function changeArchivedBook(
  db: KoboDb,
  userId: number,
  bookId: number,
  state?: boolean,
): boolean {
  const existing = db.select().from(archivedBook)
    .where(and(eq(archivedBook.userId, userId), eq(archivedBook.bookId, bookId)))
    .get();

  const newState = state !== undefined ? state : !existing?.isArchived;

  if (existing) {
    db.update(archivedBook)
      .set({ isArchived: newState, lastModified: now() })
      .where(eq(archivedBook.id, existing.id))
      .run();
  } else {
    db.insert(archivedBook).values({ userId, bookId, isArchived: newState, lastModified: now() }).run();
  }
  return newState;
}

export function updateOnSyncShelves(db: KoboDb, userId: number): void {
  // Delete BookShelf entries for books that are no longer in kobo_synced_books
  // (implementation matches Python's update_on_sync_shelfs)
  const syncedBookIds = db.select({ bookId: koboSyncedBooks.bookId })
    .from(koboSyncedBooks)
    .where(eq(koboSyncedBooks.userId, userId))
    .all()
    .map((r) => r.bookId);

  // Archive shelf entries for books not in synced set
  if (syncedBookIds.length > 0) {
    const orphans = db.select().from(bookShelf)
      .all()
      .filter((bs) => !syncedBookIds.includes(bs.bookId));
    for (const o of orphans) {
      db.delete(bookShelf).where(eq(bookShelf.id, o.id)).run();
    }
  }
}

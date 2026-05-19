import { and, eq, inArray, notInArray } from "drizzle-orm";
import { getConfig, getProvider } from "../context.js";
import { getDb } from "../db/client.js";
import { archivedBook, bookShelf, koboReadingState, koboSyncedBooks, shelf, shelfArchive } from "../db/schema.js";
import {
  buildMetadata, buildReadingStateResponse, createBookEntitlement,
  getOrCreateReadingState, ts,
} from "../serializers.js";
import { addSyncedBook } from "../sync-state.js";
import { SyncToken, SYNC_TOKEN_HEADER } from "../sync-token.js";
import { CurrentKoboUser } from "../types.js";
import { registerRoute } from "../router.js";

registerRoute("GET", /^\/(?<auth>[^/]+)\/v1\/library\/sync$/, handleSync);

async function handleSync(req: Request, _params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const db = getDb();
  const cfg = getConfig();
  const provider = getProvider();
  const syncToken = SyncToken.fromHeaders(req.headers);

  // First sync detection
  const hasSynced = db.select().from(koboSyncedBooks)
    .where(eq(koboSyncedBooks.userId, user.userId)).limit(1).get();
  if (!hasSynced) {
    syncToken.booksLastModified = new Date(0);
    syncToken.booksLastCreated = new Date(0);
    syncToken.readingStateLastModified = new Date(0);
  }

  let newBooksLastModified = syncToken.booksLastModified;
  let newBooksLastCreated = syncToken.booksLastCreated;
  let newReadingStateLastModified = syncToken.readingStateLastModified;
  let newArchivedLastModified = new Date(0);
  const syncResults: unknown[] = [];

  const onlyKoboShelves = await (provider.getKoboOnlyShelvesSyncEnabled?.(user.userId) ?? Promise.resolve(false));

  // Step 1: shelf book ids
  const shelfBookIds = new Set<number>();
  if (onlyKoboShelves) {
    const rows = db.select({ bookId: bookShelf.bookId })
      .from(bookShelf)
      .innerJoin(shelf, and(eq(shelf.id, bookShelf.shelfId), eq(shelf.userId, user.userId), eq(shelf.koboSync, true)))
      .all();
    for (const r of rows) shelfBookIds.add(r.bookId);
  }

  // Step 2: provider books
  const providerBooks = await provider.getBooksForSync(user.userId, onlyKoboShelves, syncToken.booksLastModified, shelfBookIds);

  // Step 3: exclude already-synced
  const syncedIds = new Set(
    db.select({ bookId: koboSyncedBooks.bookId }).from(koboSyncedBooks)
      .where(eq(koboSyncedBooks.userId, user.userId)).all().map((r) => r.bookId),
  );
  const unseenBooks = providerBooks.filter((b) => !syncedIds.has(b.id))
    .sort((a, b) => a.lastModified.getTime() - b.lastModified.getTime());

  // Step 4: archived map
  const candidateIds = unseenBooks.map((b) => b.id);
  const archivedMap = new Map<number, boolean>();
  const archivedLastModMap = new Map<number, number>();
  if (candidateIds.length) {
    const rows = db.select().from(archivedBook)
      .where(and(eq(archivedBook.userId, user.userId), inArray(archivedBook.bookId, candidateIds)))
      .all();
    for (const r of rows) {
      archivedMap.set(r.bookId, r.isArchived);
      archivedLastModMap.set(r.bookId, r.lastModified);
    }
  }

  // Step 5: shelf date map
  const shelfDateMap = new Map<number, number>();
  if (onlyKoboShelves && candidateIds.length) {
    const rows = db.select({ bookId: bookShelf.bookId, dateAdded: bookShelf.dateAdded })
      .from(bookShelf)
      .innerJoin(shelf, and(eq(shelf.id, bookShelf.shelfId), eq(shelf.userId, user.userId), eq(shelf.koboSync, true)))
      .where(inArray(bookShelf.bookId, candidateIds))
      .all();
    for (const r of rows) {
      const existing = shelfDateMap.get(r.bookId) ?? 0;
      if (r.dateAdded > existing) shelfDateMap.set(r.bookId, r.dateAdded);
    }
  }

  // Step 6: page and build entitlements
  const page = unseenBooks.slice(0, cfg.syncItemLimit);
  const readingStatesInNewEntitlements: number[] = [];

  for (const book of page) {
    const isArchived = archivedMap.get(book.id) ?? false;
    const rs = getOrCreateReadingState(db, user.userId, book.id);

    let epubLayout: string | null = null;
    for (const fmt of book.data) {
      if (["EPUB", "KEPUB", "EPUB3"].includes(fmt.format)) {
        epubLayout = await (provider.getEpubLayout?.(book, fmt) ?? Promise.resolve(null));
        if (epubLayout) break;
      }
    }

    const downloadUrl = await provider.getDownloadUrl(user.userId, book.id, book.data[0]?.format ?? "EPUB");
    const metadata = buildMetadata(book, downloadUrl, epubLayout);

    const entitlement: Record<string, unknown> = {
      BookEntitlement: createBookEntitlement(book, isArchived),
      BookMetadata: metadata,
    };

    if (rs.krs.lastModified > syncToken.readingStateLastModified.getTime()) {
      entitlement["ReadingState"] = buildReadingStateResponse(book, rs);
      newReadingStateLastModified = new Date(Math.max(newReadingStateLastModified.getTime(), rs.krs.lastModified));
      readingStatesInNewEntitlements.push(book.id);
    }

    const tsCreated = Math.max(book.timestamp.getTime(), shelfDateMap.get(book.id) ?? 0);
    if (tsCreated > syncToken.booksLastCreated.getTime()) {
      syncResults.push({ NewEntitlement: entitlement });
    } else {
      syncResults.push({ ChangedEntitlement: entitlement });
    }

    newBooksLastModified = new Date(Math.max(newBooksLastModified.getTime(), book.lastModified.getTime(), shelfDateMap.get(book.id) ?? 0));
    newBooksLastCreated = new Date(Math.max(newBooksLastCreated.getTime(), tsCreated));

    const archivedLm = archivedLastModMap.get(book.id);
    if (archivedLm) newArchivedLastModified = new Date(Math.max(newArchivedLastModified.getTime(), archivedLm));

    addSyncedBook(db, user.userId, book.id);
  }

  // Step 7: changed reading states
  const changedRsRows = db.select().from(koboReadingState)
    .where(
      and(
        eq(koboReadingState.userId, user.userId),
        ...(readingStatesInNewEntitlements.length
          ? [notInArray(koboReadingState.bookId, readingStatesInNewEntitlements)]
          : []),
      ),
    )
    .all()
    .filter((r) => r.lastModified > syncToken.readingStateLastModified.getTime());

  const contSync = unseenBooks.length > cfg.syncItemLimit || changedRsRows.length > cfg.syncItemLimit;

  for (const krs of changedRsRows.slice(0, cfg.syncItemLimit)) {
    const book = await provider.getBookById(user.userId, krs.bookId);
    if (book) {
      const rs = getOrCreateReadingState(db, user.userId, krs.bookId);
      syncResults.push({ ChangedReadingState: { ReadingState: buildReadingStateResponse(book, rs) } });
      newReadingStateLastModified = new Date(Math.max(newReadingStateLastModified.getTime(), krs.lastModified));
    }
  }

  // Step 8: shelf sync
  const newTagsLastModified = syncShelves(db, user.userId, syncToken, syncResults, onlyKoboShelves);

  // Step 9: update token
  if (!contSync) syncToken.booksLastCreated = newBooksLastCreated;
  syncToken.booksLastModified = newBooksLastModified;
  syncToken.archiveLastModified = newArchivedLastModified;
  syncToken.readingStateLastModified = newReadingStateLastModified;
  syncToken.tagsLastModified = newTagsLastModified;

  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    [SYNC_TOKEN_HEADER]: syncToken.toHeaderValue(),
  };
  if (contSync) headers["x-kobo-sync"] = "continue";

  return new Response(JSON.stringify(syncResults), { status: 200, headers });
}

function syncShelves(
  db: ReturnType<typeof getDb>,
  userId: number,
  syncToken: SyncToken,
  syncResults: unknown[],
  onlyKoboShelves: boolean,
): Date {
  let newTagsLastModified = syncToken.tagsLastModified;
  const tagsCutoff = syncToken.tagsLastModified.getTime();

  const archivedShelves = db.select().from(shelfArchive).where(eq(shelfArchive.userId, userId)).all();
  for (const a of archivedShelves) {
    newTagsLastModified = new Date(Math.max(newTagsLastModified.getTime(), a.lastModified));
    syncResults.push({ DeletedTag: { Tag: { Id: a.uuid, LastModified: ts(a.lastModified) } } });
    db.delete(shelfArchive).where(eq(shelfArchive.id, a.id)).run();
  }

  let shelves = db.select().from(shelf).where(eq(shelf.userId, userId)).all()
    .filter((s) => s.lastModified > tagsCutoff);
  if (onlyKoboShelves) shelves = shelves.filter((s) => s.koboSync);

  for (const s of shelves) {
    newTagsLastModified = new Date(Math.max(newTagsLastModified.getTime(), s.lastModified));
    const items = db.select().from(bookShelf).where(eq(bookShelf.shelfId, s.id)).all();
    const tag = {
      Tag: {
        Created: ts(s.created), Id: s.uuid,
        Items: items.map((bs) => ({ RevisionId: String(bs.bookId), Type: "ProductRevisionTagItem" })),
        LastModified: ts(s.lastModified), Name: s.name, Type: "UserTag",
      },
    };
    syncResults.push(s.created > tagsCutoff ? { NewTag: tag } : { ChangedTag: tag });
  }

  return newTagsLastModified;
}

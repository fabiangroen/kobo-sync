import { v3 as uuidv3 } from "uuid";
import { BookInfo, BookFormatInfo } from "./types.js";
import { KoboDb } from "./db/client.js";
import {
  koboReadingState, koboBookmark, koboStatistics, readBook,
} from "./db/schema.js";
import { and, eq } from "drizzle-orm";

const KOBO_FORMATS: Record<string, string[]> = {
  KEPUB: ["KEPUB"],
  EPUB: ["EPUB3", "EPUB"],
};

// ---------------------------------------------------------------------------
// Timestamp helpers
// ---------------------------------------------------------------------------

export function ts(ms: number | null | undefined): string {
  const d = ms != null ? new Date(ms) : new Date();
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function now(): number {
  return Date.now();
}

// ---------------------------------------------------------------------------
// Book entitlement + metadata
// ---------------------------------------------------------------------------

export function createBookEntitlement(book: BookInfo, archived: boolean): Record<string, unknown> {
  const n = ts(Date.now());
  return {
    Accessibility: "Full",
    ActivePeriod: { From: n },
    Created: ts(book.timestamp.getTime()),
    CrossRevisionId: book.uuid,
    Id: book.uuid,
    IsRemoved: archived,
    IsHiddenFromArchive: false,
    IsLocked: false,
    LastModified: ts(book.lastModified.getTime()),
    OriginCategory: "Imported",
    RevisionId: book.uuid,
    Status: "Active",
  };
}

function authorFields(book: BookInfo): Record<string, unknown> {
  if (!book.authors?.length) return { Contributors: null };
  return {
    ContributorRoles: book.authors.map((a) => ({ Name: a })),
    Contributors: book.authors,
  };
}

function cleanProgress(v: number | null | undefined): number | null | undefined {
  if (v != null && v === Math.floor(v)) return Math.floor(v);
  return v;
}

export function buildDownloadUrls(
  book: BookInfo,
  downloadUrl: string,
  epubLayout: string | null,
): Record<string, unknown>[] {
  const kepubs = book.data.filter((d) => d.format === "KEPUB");
  const candidates = kepubs.length ? kepubs : book.data;
  const urls: Record<string, unknown>[] = [];

  for (const fmt of candidates) {
    if (!(fmt.format in KOBO_FORMATS)) continue;
    for (let koboFmt of KOBO_FORMATS[fmt.format]!) {
      if (epubLayout === "pre-paginated") koboFmt = "EPUB3FL";
      urls.push({ Format: koboFmt, Size: fmt.uncompressedSize, Url: downloadUrl, Platform: "Generic" });
    }
  }
  return urls;
}

export function buildMetadata(
  book: BookInfo,
  downloadUrl: string,
  epubLayout: string | null = null,
): Record<string, unknown> {
  const meta: Record<string, unknown> = {
    Categories: ["00000000-0000-0000-0000-000000000001"],
    CoverImageId: book.uuid,
    CrossRevisionId: book.uuid,
    CurrentDisplayPrice: { CurrencyCode: "USD", TotalAmount: 0 },
    CurrentLoveDisplayPrice: { TotalAmount: 0 },
    Description: book.description ?? null,
    DownloadUrls: buildDownloadUrls(book, downloadUrl, epubLayout),
    EntitlementId: book.uuid,
    ExternalIds: [],
    Genre: "00000000-0000-0000-0000-000000000001",
    IsEligibleForKoboLove: false,
    IsInternetArchive: false,
    IsPreOrder: false,
    IsSocialEnabled: true,
    Language: book.language ?? "en",
    PhoneticPronunciations: {},
    PublicationDate: book.pubdate ? ts(book.pubdate.getTime()) : ts(null),
    Publisher: { Imprint: "", Name: book.publisher ?? null },
    RevisionId: book.uuid,
    Title: book.title,
    WorkId: book.uuid,
    ...authorFields(book),
  };

  if (book.seriesName) {
    meta["Series"] = {
      Name: book.seriesName,
      Number: book.seriesIndex ?? 1,
      NumberFloat: book.seriesIndex ?? 1.0,
      Id: uuidv3(book.seriesName, uuidv3.DNS),
    };
  }

  return meta;
}

// ---------------------------------------------------------------------------
// Reading state — DB helpers
// ---------------------------------------------------------------------------

export interface ReadingStateRow {
  krs: typeof koboReadingState.$inferSelect;
  bookmark: typeof koboBookmark.$inferSelect | null;
  stats: typeof koboStatistics.$inferSelect | null;
  rb: typeof readBook.$inferSelect | null;
}

export function getOrCreateReadingState(db: KoboDb, userId: number, bookId: number): ReadingStateRow {
  const krsRow = db
    .select()
    .from(koboReadingState)
    .where(and(eq(koboReadingState.userId, userId), eq(koboReadingState.bookId, bookId)))
    .get();

  if (krsRow) {
    const bookmark = db.select().from(koboBookmark).where(eq(koboBookmark.koboReadingStateId, krsRow.id)).get() ?? null;
    const stats = db.select().from(koboStatistics).where(eq(koboStatistics.koboReadingStateId, krsRow.id)).get() ?? null;
    const rb = krsRow.readBookId
      ? db.select().from(readBook).where(eq(readBook.id, krsRow.readBookId)).get() ?? null
      : null;
    return { krs: krsRow, bookmark, stats, rb };
  }

  // Create ReadBook
  const n = now();
  let rbRow = db.select().from(readBook)
    .where(and(eq(readBook.userId, userId), eq(readBook.bookId, bookId)))
    .get();

  if (!rbRow) {
    const inserted = db.insert(readBook).values({
      bookId, userId, readStatus: 0, lastModified: n, timesStartedReading: 0,
    }).returning().get();
    rbRow = inserted;
  }

  const krsInserted = db.insert(koboReadingState).values({
    userId, bookId, readBookId: rbRow.id, lastModified: n, priorityTimestamp: n,
  }).returning().get();

  const bmInserted = db.insert(koboBookmark).values({
    koboReadingStateId: krsInserted.id, lastModified: n,
  }).returning().get();

  const statsInserted = db.insert(koboStatistics).values({
    koboReadingStateId: krsInserted.id, lastModified: n,
  }).returning().get();

  return { krs: krsInserted, bookmark: bmInserted, stats: statsInserted, rb: rbRow };
}

export function buildReadingStateResponse(book: BookInfo, rs: ReadingStateRow): Record<string, unknown> {
  return {
    EntitlementId: book.uuid,
    Created: ts(book.timestamp.getTime()),
    LastModified: ts(rs.krs.lastModified),
    PriorityTimestamp: ts(rs.krs.priorityTimestamp),
    StatusInfo: buildStatusInfo(rs.rb),
    Statistics: buildStatistics(rs.stats),
    CurrentBookmark: buildBookmark(rs.bookmark),
  };
}

function readStatusToKobo(status: number | null): string {
  if (status === 1) return "Finished";
  if (status === 2) return "Reading";
  return "ReadyToRead";
}

export function koboStatusToDb(koboStatus: string | null): number | null {
  if (koboStatus === "Finished") return 1;
  if (koboStatus === "Reading") return 2;
  if (koboStatus === "ReadyToRead") return 0;
  return null;
}

function buildStatusInfo(rb: typeof readBook.$inferSelect | null): Record<string, unknown> {
  if (!rb) return { LastModified: ts(null), Status: "ReadyToRead", TimesStartedReading: 0 };
  const resp: Record<string, unknown> = {
    LastModified: ts(rb.lastModified),
    Status: readStatusToKobo(rb.readStatus),
    TimesStartedReading: rb.timesStartedReading,
  };
  if (rb.lastTimeStartedReading) resp["LastTimeStartedReading"] = ts(rb.lastTimeStartedReading);
  return resp;
}

function buildStatistics(stats: typeof koboStatistics.$inferSelect | null): Record<string, unknown> {
  if (!stats) return { LastModified: ts(null) };
  const resp: Record<string, unknown> = { LastModified: ts(stats.lastModified) };
  if (stats.spentReadingMinutes) resp["SpentReadingMinutes"] = stats.spentReadingMinutes;
  if (stats.remainingTimeMinutes) resp["RemainingTimeMinutes"] = stats.remainingTimeMinutes;
  return resp;
}

function buildBookmark(bm: typeof koboBookmark.$inferSelect | null): Record<string, unknown> {
  if (!bm) return { LastModified: ts(null) };
  const resp: Record<string, unknown> = { LastModified: ts(bm.lastModified) };
  if (bm.progressPercent != null) resp["ProgressPercent"] = cleanProgress(bm.progressPercent);
  if (bm.contentSourceProgressPercent != null) resp["ContentSourceProgressPercent"] = cleanProgress(bm.contentSourceProgressPercent);
  if (bm.locationValue) {
    resp["Location"] = { Value: bm.locationValue, Type: bm.locationType, Source: bm.locationSource };
  }
  return resp;
}

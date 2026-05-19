/** Port of kobo_sync/sync_token.py */

const SYNC_TOKEN_HEADER = "x-kobo-synctoken";
const VERSION = "1-1-0";
const MIN_VERSION = "1-0-0";

function toEpoch(d: Date): number {
  return d.getTime() / 1000;
}

function fromEpoch(data: Record<string, unknown>, field: string): Date {
  const v = data[field];
  if (typeof v === "number" && isFinite(v)) {
    try {
      return new Date(v * 1000);
    } catch {
      // fall through
    }
  }
  return new Date(0);
}

export class SyncToken {
  rawKoboStoreToken: string;
  booksLastCreated: Date;
  booksLastModified: Date;
  archiveLastModified: Date;
  readingStateLastModified: Date;
  tagsLastModified: Date;

  constructor(opts: Partial<SyncToken> = {}) {
    this.rawKoboStoreToken = opts.rawKoboStoreToken ?? "";
    this.booksLastCreated = opts.booksLastCreated ?? new Date(0);
    this.booksLastModified = opts.booksLastModified ?? new Date(0);
    this.archiveLastModified = opts.archiveLastModified ?? new Date(0);
    this.readingStateLastModified = opts.readingStateLastModified ?? new Date(0);
    this.tagsLastModified = opts.tagsLastModified ?? new Date(0);
  }

  static fromHeaders(headers: Headers): SyncToken {
    const raw = headers.get(SYNC_TOKEN_HEADER) ?? "";
    if (!raw) return new SyncToken();

    if (raw.includes(".")) return new SyncToken({ rawKoboStoreToken: raw });

    try {
      const padded = raw + "=".repeat((4 - (raw.length % 4)) % 4);
      const parsed = JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
      if (!parsed?.version || parsed.version < MIN_VERSION) throw new Error("old version");
      const data = parsed.data ?? {};
      return new SyncToken({
        rawKoboStoreToken: typeof data.raw_kobo_store_token === "string" ? data.raw_kobo_store_token : "",
        booksLastModified: fromEpoch(data, "books_last_modified"),
        booksLastCreated: fromEpoch(data, "books_last_created"),
        archiveLastModified: fromEpoch(data, "archive_last_modified"),
        readingStateLastModified: fromEpoch(data, "reading_state_last_modified"),
        tagsLastModified: fromEpoch(data, "tags_last_modified"),
      });
    } catch {
      return new SyncToken();
    }
  }

  toHeaderValue(): string {
    const data = {
      version: VERSION,
      data: {
        raw_kobo_store_token: this.rawKoboStoreToken,
        books_last_modified: toEpoch(this.booksLastModified),
        books_last_created: toEpoch(this.booksLastCreated),
        archive_last_modified: toEpoch(this.archiveLastModified),
        reading_state_last_modified: toEpoch(this.readingStateLastModified),
        tags_last_modified: toEpoch(this.tagsLastModified),
      },
    };
    return Buffer.from(JSON.stringify(data)).toString("base64");
  }
}

export { SYNC_TOKEN_HEADER };

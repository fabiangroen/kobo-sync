export interface BookFormatInfo {
  format: string;         // "EPUB", "KEPUB", "EPUB3"
  uncompressedSize: number;
  name: string;           // filename stem
}

export interface BookInfo {
  id: number;
  uuid: string;
  title: string;
  timestamp: Date;        // date added — determines New vs Changed entitlement
  lastModified: Date;
  pubdate?: Date;
  data: BookFormatInfo[];
  authors?: string[];
  description?: string;
  publisher?: string;
  seriesName?: string;
  seriesIndex?: number;
  language?: string;
  hasCover?: boolean;
  path?: string;
}

export enum CoverResolution {
  SMALL = 0,
  MEDIUM = 1,
  LARGE = 2,
}

export interface KoboConfig {
  /** SQLite file path, e.g. "./kobo-sync.db" */
  databaseUrl: string;
  /** Public base URL of your app, e.g. "https://myapp.example.com" */
  baseUrl: string;
  /** Path prefix where the router is mounted, e.g. "/kobo" */
  mountPrefix: string;
  /** Proxy unimplemented endpoints to Kobo's servers. Default: false */
  proxyKoboStore?: boolean;
  /** Max books returned per sync page. Default: 100 */
  syncItemLimit?: number;
}

export interface KoboProvider {
  // --- Required ---
  getBookByUuid(userId: number, uuid: string): Promise<BookInfo | null>;
  getBookById(userId: number, bookId: number): Promise<BookInfo | null>;
  getBooksForSync(
    userId: number,
    onlyKoboShelves: boolean,
    since: Date,
    shelfBookIds: Set<number>,
  ): Promise<BookInfo[]>;
  getDownloadUrl(userId: number, bookId: number, format: string): Promise<string>;

  // --- Optional (defaults provided) ---
  getBookCover?(uuid: string, resolution: CoverResolution): Promise<Buffer | null>;
  getEpubLayout?(book: BookInfo, fmt: BookFormatInfo): Promise<string | null>;
  canEditShelf?(userId: number, isPublic: boolean): Promise<boolean>;
  canViewShelf?(userId: number, isPublic: boolean): Promise<boolean>;
  getKoboOnlyShelvesSyncEnabled?(userId: number): Promise<boolean>;
}

export interface CurrentKoboUser {
  userId: number;
  koboOnlyShelvesSync: boolean;
}

# kobo-sync

A Kobo e-reader sync handler for Next.js App Router (and any Web API runtime).

You implement a small `KoboProvider` interface against your own book catalog. The library handles all Kobo protocol logic — authentication, library sync, reading state, shelves, covers — and stores its own sync state in a separate SQLite database.

## Installation

```bash
npm install kobo-sync
```

## Quick start

```ts
// app/api/kobo/[...path]/route.ts
import { createKoboRouter, KoboProvider, BookInfo } from 'kobo-sync'

class MyProvider implements KoboProvider {
  async getBookByUuid(userId: number, uuid: string): Promise<BookInfo | null> { ... }
  async getBookById(userId: number, id: number): Promise<BookInfo | null> { ... }
  async getBooksForSync(userId, onlyKoboShelves, since, shelfBookIds): Promise<BookInfo[]> { ... }
  async getDownloadUrl(userId: number, bookId: number, format: string): Promise<string> { ... }
}

const kobo = await createKoboRouter({
  provider: new MyProvider(),
  config: {
    databaseUrl: './kobo-sync.db',
    baseUrl: 'https://myapp.example.com',
    mountPrefix: '/api/kobo',
  },
})

export const GET = kobo.handle
export const POST = kobo.handle
export const PUT = kobo.handle
export const DELETE = kobo.handle
```

```ts
// app/api/kobo-admin/[...path]/route.ts
// Protect this with your own auth middleware
export const GET = kobo.managementHandle
export const POST = kobo.managementHandle
export const DELETE = kobo.managementHandle
```

Then point your Kobo device at `https://myapp.example.com/api/kobo/{auth_token}`.

## Issuing auth tokens

```bash
curl -X POST http://localhost:3000/api/kobo-admin/tokens \
  -H "Content-Type: application/json" \
  -d '{"user_id": 42}'
# → {"user_id": 42, "auth_token": "abc123..."}
```

To revoke all tokens for a user:

```bash
curl -X DELETE http://localhost:3000/api/kobo-admin/tokens/42
```

## KoboProvider interface

### Required

| Method | Description |
|---|---|
| `getBookByUuid(userId, uuid)` | Look up one book by UUID. Returns `BookInfo` or `null`. |
| `getBookById(userId, bookId)` | Look up one book by integer ID. Returns `BookInfo` or `null`. |
| `getBooksForSync(userId, onlyKoboShelves, since, shelfBookIds)` | Return books the user should see. |
| `getDownloadUrl(userId, bookId, format)` | Return a download URL (direct link, presigned S3, etc.). |

### Optional (safe defaults provided)

| Method | Default |
|---|---|
| `getBookCover(uuid, resolution)` | `null` — 404 or CDN redirect if `proxyKoboStore: true` |
| `getEpubLayout(book, fmt)` | `null` — no fixed layout |
| `canEditShelf(userId, isPublic)` | `true` |
| `canViewShelf(userId, isPublic)` | `true` |
| `getKoboOnlyShelvesSyncEnabled(userId)` | `false` |

## BookInfo

```ts
import { BookInfo, BookFormatInfo } from 'kobo-sync'

const book: BookInfo = {
  id: 42,                          // your internal integer ID
  uuid: '...',
  title: 'My Book',
  timestamp: new Date('2024-01-01'),   // date added — determines New vs Changed entitlement
  lastModified: new Date('2024-06-01'),
  data: [{ format: 'EPUB', uncompressedSize: 500_000, name: 'my_book' }],
  authors: ['Author Name'],
  language: 'en',
  // optional: description, publisher, seriesName, seriesIndex, pubdate, path, hasCover
}
```

## Config

```ts
{
  databaseUrl: './kobo-sync.db',        // SQLite file path (created automatically)
  baseUrl: 'https://myapp.example.com', // public base URL of your app
  mountPrefix: '/api/kobo',             // path prefix where the router is mounted
  proxyKoboStore: false,                // proxy unknown endpoints to Kobo's servers
  syncItemLimit: 100,                   // books per sync page
}
```

## Architecture

The library stores sync state (reading positions, shelves, auth tokens) in its own SQLite database, completely separate from your app's database. All catalog access goes through your `KoboProvider` implementation — no shared ORM, no migrations in your schema.

## License

GNU Lesser General Public License v3 or later (LGPLv3+). See [LICENSE](LICENSE).

Derived from [Calibre-Web](https://github.com/janeczku/calibre-web) (GPLv3).

This library was developed with AI assistance (Claude).

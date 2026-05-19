/**
 * HTTP server wrapper for differential testing.
 * Starts our koboRouter on a local port and bridges Node http ↔ Web API Request/Response.
 * Usage: npx tsx test_diff_server.ts <port>
 */
import http from "node:http";
import { createKoboRouter, type KoboProvider, type BookInfo } from "./src/index.js";
import { getDb } from "./src/db/client.js";
import { koboUser, remoteAuthToken } from "./src/db/schema.js";

const PORT = parseInt(process.argv[2] ?? "8084", 10);
const AUTH_TOKEN = process.argv[3] ?? "test-diff-token-abcdef";

// Mirror the two test books that test_differential.py puts in metadata.db
const BOOKS: BookInfo[] = [
  {
    id: 1,
    uuid: "aaaaaaaa-0001-0001-0001-000000000001",
    title: "Test Book One",
    timestamp: new Date("2024-01-01T00:00:00Z"),
    lastModified: new Date("2024-06-01T00:00:00Z"),
    pubdate: new Date("2020-01-01T00:00:00Z"),
    data: [{ format: "EPUB", uncompressedSize: 500_000, name: "test_book_one" }],
    authors: ["Author One"],
    description: "A test book.",
    publisher: "Test Publisher",
    language: "en",
    hasCover: true,
  },
  {
    id: 2,
    uuid: "aaaaaaaa-0002-0002-0002-000000000002",
    title: "Test Book Two",
    timestamp: new Date("2024-02-01T00:00:00Z"),
    lastModified: new Date("2024-07-01T00:00:00Z"),
    data: [{ format: "EPUB", uncompressedSize: 300_000, name: "test_book_two" }],
    authors: ["Author Two"],
    language: "en",
  },
];

const byUuid = new Map(BOOKS.map((b) => [b.uuid, b]));
const byId = new Map(BOOKS.map((b) => [b.id, b]));

const provider: KoboProvider = {
  async getBookByUuid(_userId, uuid) { return byUuid.get(uuid) ?? null; },
  async getBookById(_userId, id) { return byId.get(id) ?? null; },
  async getBooksForSync() { return [...BOOKS]; },
  async getDownloadUrl(_userId, bookId, fmt) {
    return `http://localhost:${PORT}/download/${bookId}/${fmt.toLowerCase()}`;
  },
  async getBookCover(uuid, _res) {
    if (uuid === BOOKS[0]!.uuid) {
      return Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(100).fill(0)]);
    }
    return null;
  },
};

const kobo = await createKoboRouter({
  provider,
  config: {
    databaseUrl: ":memory:",
    baseUrl: `http://localhost:${PORT}`,
    mountPrefix: "/kobo",
  },
});

// Seed a known auth token directly into the DB
const db = getDb();
db.delete(remoteAuthToken).run();
db.delete(koboUser).run();
db.insert(koboUser).values({ id: 1, koboOnlyShelvesSync: false }).run();
db.insert(remoteAuthToken).values({ authToken: AUTH_TOKEN, userId: 1, tokenType: 1 }).run();

const server = http.createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const bodyBuf = Buffer.concat(chunks);

  const url = `http://localhost:${PORT}${req.url}`;
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === "string") headers[k] = v;
    else if (Array.isArray(v)) headers[k] = v.join(", ");
  }

  const webReq = new Request(url, {
    method: req.method ?? "GET",
    headers,
    body: bodyBuf.length > 0 ? bodyBuf : undefined,
  });

  const webRes = await kobo.handle(webReq, { params: Promise.resolve({ path: [] }) });

  const resBody = Buffer.from(await webRes.arrayBuffer());
  const resHeaders: Record<string, string> = {};
  webRes.headers.forEach((v, k) => { resHeaders[k] = v; });

  res.writeHead(webRes.status, resHeaders);
  res.end(resBody);
});

server.listen(PORT, "127.0.0.1", () => {
  process.stdout.write(`READY:${PORT}\n`);
});

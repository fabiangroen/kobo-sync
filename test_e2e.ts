/**
 * End-to-end test for kobo-sync TypeScript library.
 * Run with: npx tsx test_e2e.ts
 */
import { createKoboRouter, BookInfo, BookFormatInfo, CoverResolution, KoboProvider } from "./src/index.js";

// ---------------------------------------------------------------------------
// Mock provider
// ---------------------------------------------------------------------------

const MOCK_BOOKS: BookInfo[] = [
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

const bookByUuid = new Map(MOCK_BOOKS.map((b) => [b.uuid, b]));
const bookById = new Map(MOCK_BOOKS.map((b) => [b.id, b]));

const provider: KoboProvider = {
  async getBookByUuid(_userId, uuid) { return bookByUuid.get(uuid) ?? null; },
  async getBookById(_userId, id) { return bookById.get(id) ?? null; },
  async getBooksForSync() { return [...MOCK_BOOKS]; },
  async getDownloadUrl(_userId, bookId, fmt) { return `https://example.com/download/${bookId}/${fmt.toLowerCase()}`; },
  async getBookCover(_uuid, _res) {
    if (_uuid === MOCK_BOOKS[0]!.uuid) return Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(100).fill(0)]);
    return null;
  },
};

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

let passed = 0, failed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail = ""): void {
  if (condition) {
    passed++;
    console.log(`  [\x1b[32mPASS\x1b[0m] ${name}`);
  } else {
    failed++;
    failures.push(`${name}: ${detail}`);
    console.log(`  [\x1b[31mFAIL\x1b[0m] ${name} — ${detail}`);
  }
}

async function req(
  kobo: Awaited<ReturnType<typeof createKoboRouter>>,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  const request = new Request(`http://testserver${path}`, {
    method,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    headers: { "Content-Type": "application/json", ...headers },
  });
  return kobo.handle(request, { params: Promise.resolve({ path: [] }) });
}

async function mgmt(
  kobo: Awaited<ReturnType<typeof createKoboRouter>>,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const request = new Request(`http://testserver${path}`, {
    method,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    headers: { "Content-Type": "application/json" },
  });
  return kobo.managementHandle(request, { params: Promise.resolve({ path: [] }) });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const TOKEN = "test-auth-token-12345";
const PFX = `/kobo/${TOKEN}`;

const kobo = await createKoboRouter({
  provider,
  config: { databaseUrl: ":memory:", baseUrl: "http://testserver", mountPrefix: "/kobo" },
});

// Seed auth token via management endpoint
const seedR = await mgmt(kobo, "POST", "/tokens", { user_id: 1 });
// Override with our known token
import { getDb } from "./src/db/client.js";
import { koboUser, remoteAuthToken } from "./src/db/schema.js";
import { eq } from "drizzle-orm";
const db = getDb();
db.delete(remoteAuthToken).run();
db.delete(koboUser).run();
db.insert(koboUser).values({ id: 1, koboOnlyShelvesSync: false }).run();
db.insert(remoteAuthToken).values({ authToken: TOKEN, userId: 1, tokenType: 1 }).run();

// --- Initialization ---
console.log("\n--- Initialization ---");
{
  const r = await req(kobo, "GET", `${PFX}/v1/initialization`);
  check("init status 200", r.status === 200, String(r.status));
  const body = await r.json() as Record<string, unknown>;
  check("init has Resources", "Resources" in body);
  const res = body["Resources"] as Record<string, unknown>;
  check("init has image_url_template", "image_url_template" in res);
  check("init x-kobo-apitoken header", r.headers.get("x-kobo-apitoken") === "e30=");
}

// --- Auth ---
console.log("\n--- Auth ---");
{
  const r = await req(kobo, "POST", `${PFX}/v1/auth/device`, { AffiliateName: "Kobo", AppVersion: "4.0", ClientKey: "abc" });
  check("auth/device 200", r.status === 200, String(r.status));
  const body = await r.json() as Record<string, unknown>;
  check("auth has UserKey", "UserKey" in body);
}

// --- First Sync ---
console.log("\n--- First Sync ---");
let syncToken = "";
{
  const r = await req(kobo, "GET", `${PFX}/v1/library/sync`);
  check("first sync 200", r.status === 200, String(r.status));
  const entries = await r.json() as unknown[];
  check("first sync returns 2 books", entries.length === 2, `got ${entries.length}`);
  const kinds = new Set(entries.map((e) => Object.keys(e as object)[0]));
  check("first sync NewEntitlement", kinds.has("NewEntitlement"), [...kinds].join(","));
  syncToken = r.headers.get("x-kobo-synctoken") ?? "";
  check("first sync has sync token", !!syncToken);
}

// --- Second Sync ---
console.log("\n--- Second Sync (incremental) ---");
{
  const r = await req(kobo, "GET", `${PFX}/v1/library/sync`, undefined, { "x-kobo-synctoken": syncToken });
  check("second sync 200", r.status === 200, String(r.status));
  const entries = await r.json() as unknown[];
  check("second sync returns 0 items", entries.length === 0, `got ${entries.length}`);
}

// --- Metadata ---
console.log("\n--- Metadata ---");
const uuid1 = MOCK_BOOKS[0]!.uuid;
{
  const r = await req(kobo, "GET", `${PFX}/v1/library/${uuid1}/metadata`);
  check("metadata 200", r.status === 200, String(r.status));
  const list = await r.json() as Record<string, unknown>[];
  check("metadata is list of 1", Array.isArray(list) && list.length === 1);
  check("metadata title", list[0]!["Title"] === "Test Book One", String(list[0]!["Title"]));
  check("metadata has DownloadUrls", Array.isArray(list[0]!["DownloadUrls"]));
}

// --- State GET ---
console.log("\n--- Reading State GET ---");
{
  const r = await req(kobo, "GET", `${PFX}/v1/library/${uuid1}/state`);
  check("state GET 200", r.status === 200, String(r.status));
  const list = await r.json() as Record<string, unknown>[];
  check("state GET returns list of 1", Array.isArray(list) && list.length === 1);
  check("state has EntitlementId", "EntitlementId" in list[0]!);
  check("state has StatusInfo", "StatusInfo" in list[0]!);
}

// --- State PUT ---
console.log("\n--- Reading State PUT ---");
{
  const payload = {
    ReadingStates: [{
      EntitlementId: uuid1,
      CurrentBookmark: {
        LastModified: "2024-08-01T12:00:00Z",
        Location: { Source: "test", Type: "CFI", Value: "/6/4[ch01]!/4/2" },
        ProgressPercent: 0.42,
        ContentSourceProgressPercent: 0.42,
      },
      Statistics: { LastModified: "2024-08-01T12:00:00Z", SpentReadingMinutes: 15, RemainingTimeMinutes: 120 },
      StatusInfo: { LastModified: "2024-08-01T12:00:00Z", Status: "Reading" },
    }],
  };
  const r = await req(kobo, "PUT", `${PFX}/v1/library/${uuid1}/state`, payload);
  check("state PUT 200", r.status === 200, String(r.status));
  const body = await r.json() as Record<string, unknown>;
  check("state PUT has RequestResult", body["RequestResult"] === "Success");
}

// --- State GET after PUT ---
console.log("\n--- Reading State GET after PUT ---");
{
  const r = await req(kobo, "GET", `${PFX}/v1/library/${uuid1}/state`);
  check("state GET after PUT 200", r.status === 200, String(r.status));
  const list = await r.json() as Record<string, unknown>[];
  const bm = list[0]!["CurrentBookmark"] as Record<string, unknown>;
  const progress = bm?.["ProgressPercent"] as number;
  check("progress persisted", Math.abs(progress - 0.42) < 0.01, `got ${progress}`);
}

// --- Cover ---
console.log("\n--- Cover ---");
{
  const r = await req(kobo, "GET", `${PFX}/${uuid1}/300/400/false/image.jpg`);
  check("cover (local) 200", r.status === 200, String(r.status));
  check("cover content-type", r.headers.get("content-type")?.startsWith("image/jpeg") ?? false);

  const uuid2 = MOCK_BOOKS[1]!.uuid;
  const r2 = await req(kobo, "GET", `${PFX}/${uuid2}/300/400/false/image.jpg`);
  check("cover (no cover) 307 or 404", r2.status === 307 || r2.status === 404, String(r2.status));
}

// --- Book Deletion ---
console.log("\n--- Book Deletion ---");
{
  const r = await req(kobo, "DELETE", `${PFX}/v1/library/${uuid1}`);
  check("delete 204", r.status === 204, String(r.status));
}

// --- Token Management ---
console.log("\n--- Token Management ---");
{
  const r = await mgmt(kobo, "POST", "/tokens", { user_id: 2 });
  check("create token 201", r.status === 201, String(r.status));
  const body = await r.json() as Record<string, unknown>;
  check("create token has auth_token", typeof body["auth_token"] === "string");

  const r2 = await mgmt(kobo, "DELETE", "/tokens/2");
  check("revoke token 204", r2.status === 204, String(r2.status));
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log(`\n${"=".repeat(60)}`);
console.log(`Results: ${passed}/${passed + failed} passed`);
if (failures.length) {
  console.log("\nFailed:");
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
} else {
  console.log("All tests passed!");
}

import { and, eq } from "drizzle-orm";
import { getProvider } from "../context.js";
import { getDb } from "../db/client.js";
import { bookShelf, shelf, shelfArchive } from "../db/schema.js";
import { now } from "../serializers.js";
import { CurrentKoboUser } from "../types.js";
import { registerRoute } from "../router.js";

registerRoute("POST", /^\/(?<auth>[^/]+)\/v1\/library\/tags$/, handleTagCreate);
registerRoute("DELETE", /^\/(?<auth>[^/]+)\/v1\/library\/tags\/(?<tagId>[^/]+)$/, handleTagUpdate);
registerRoute("PUT", /^\/(?<auth>[^/]+)\/v1\/library\/tags\/(?<tagId>[^/]+)$/, handleTagUpdate);
registerRoute("POST", /^\/(?<auth>[^/]+)\/v1\/library\/tags\/(?<tagId>[^/]+)\/items$/, handleTagAddItems);
registerRoute("POST", /^\/(?<auth>[^/]+)\/v1\/library\/tags\/(?<tagId>[^/]+)\/items\/delete$/, handleTagRemoveItems);

function getShelfRow(db: ReturnType<typeof getDb>, tagId: string, userId: number) {
  return db.select().from(shelf).where(and(eq(shelf.uuid, tagId), eq(shelf.userId, userId))).get() ?? null;
}

async function addItemsToShelf(db: ReturnType<typeof getDb>, items: unknown[], shelfId: number, userId: number) {
  const provider = getProvider();
  const existing = new Set(
    db.select({ bookId: bookShelf.bookId }).from(bookShelf).where(eq(bookShelf.shelfId, shelfId)).all().map((r) => r.bookId),
  );
  for (const item of items as Record<string, unknown>[]) {
    if (item["Type"] !== "ProductRevisionTagItem") continue;
    const book = await provider.getBookByUuid(userId, item["RevisionId"] as string);
    if (!book || existing.has(book.id)) continue;
    db.insert(bookShelf).values({ bookId: book.id, shelfId, dateAdded: now() }).run();
    existing.add(book.id);
  }
}

async function handleTagCreate(req: Request, _params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const db = getDb();
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const name = body?.["Name"] as string | undefined;
  if (!name) return Response.json({ error: "Missing Name" }, { status: 400 });
  const items: unknown[] = (body?.["Items"] as unknown[]) ?? [];

  let shelfRow = db.select().from(shelf).where(and(eq(shelf.name, name), eq(shelf.userId, user.userId))).get();
  if (!shelfRow) {
    const n = now();
    shelfRow = db.insert(shelf).values({ uuid: crypto.randomUUID(), name, userId: user.userId, isPublic: false, koboSync: false, created: n, lastModified: n }).returning().get();
  }
  await addItemsToShelf(db, items, shelfRow.id, user.userId);
  return new Response(JSON.stringify(shelfRow.uuid), { status: 201, headers: { "Content-Type": "application/json" } });
}

async function handleTagUpdate(req: Request, params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const db = getDb();
  const shelfRow = getShelfRow(db, params["tagId"] ?? "", user.userId);
  if (!shelfRow) return Response.json({ error: "Not found" }, { status: 404 });

  if (req.method === "DELETE") {
    db.insert(shelfArchive).values({ uuid: shelfRow.uuid, userId: user.userId, lastModified: now() }).run();
    db.delete(bookShelf).where(eq(bookShelf.shelfId, shelfRow.id)).run();
    db.delete(shelf).where(eq(shelf.id, shelfRow.id)).run();
  } else {
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    const name = body?.["Name"] as string | undefined;
    if (!name) return Response.json({ error: "Missing Name" }, { status: 400 });
    db.update(shelf).set({ name, lastModified: now() }).where(eq(shelf.id, shelfRow.id)).run();
  }
  return new Response(null, { status: 200 });
}

async function handleTagAddItems(req: Request, params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const db = getDb();
  const shelfRow = getShelfRow(db, params["tagId"] ?? "", user.userId);
  if (!shelfRow) return Response.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  await addItemsToShelf(db, (body?.["Items"] as unknown[]) ?? [], shelfRow.id, user.userId);
  return new Response(null, { status: 201 });
}

async function handleTagRemoveItems(req: Request, params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const db = getDb();
  const provider = getProvider();
  const shelfRow = getShelfRow(db, params["tagId"] ?? "", user.userId);
  if (!shelfRow) return Response.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  for (const item of ((body?.["Items"] as unknown[]) ?? []) as Record<string, unknown>[]) {
    if (item["Type"] !== "ProductRevisionTagItem") continue;
    const book = await provider.getBookByUuid(user.userId, item["RevisionId"] as string);
    if (book) db.delete(bookShelf).where(and(eq(bookShelf.shelfId, shelfRow.id), eq(bookShelf.bookId, book.id))).run();
  }
  return new Response(null, { status: 200 });
}

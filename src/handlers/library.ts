import { eq } from "drizzle-orm";
import { getProvider } from "../context.js";
import { getDb } from "../db/client.js";
import { CurrentKoboUser } from "../types.js";
import { changeArchivedBook, removeSyncedBook } from "../sync-state.js";
import { registerRoute } from "../router.js";

registerRoute("GET", /^\/(?<auth>[^\/]+)\/$/, (_req, _p, _u) => Response.json({}));
registerRoute("DELETE", /^\/(?<auth>[^\/]+)\/v1\/library\/(?<uuid>[^\/]+)$/, handleBookDelete);

async function handleBookDelete(_req: Request, params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const provider = getProvider();
  const db = getDb();
  const book = await provider.getBookByUuid(user.userId, params["uuid"] ?? "");
  if (!book) return Response.json({ error: "Not found" }, { status: 404 });
  const isArchived = changeArchivedBook(db, user.userId, book.id, true);
  if (isArchived) removeSyncedBook(db, book.id, user.userId);
  return new Response(null, { status: 204 });
}

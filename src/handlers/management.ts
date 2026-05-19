import { eq } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { koboUser, remoteAuthToken } from "../db/schema.js";
import { registerMgmtRoute } from "../router.js";
import { randomBytes } from "crypto";

registerMgmtRoute("POST", /^\/tokens$/, handleCreateToken);
registerMgmtRoute("DELETE", /^\/tokens\/(?<userId>\d+)$/, handleRevokeTokens);

async function handleCreateToken(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const userId = body?.["user_id"] as number | undefined;
  if (!userId) return Response.json({ error: "Missing user_id" }, { status: 400 });

  const db = getDb();
  let user = db.select().from(koboUser).where(eq(koboUser.id, userId)).get();
  if (!user) {
    user = db.insert(koboUser).values({ id: userId, koboOnlyShelvesSync: false }).returning().get();
  }

  const token = randomBytes(16).toString("hex");
  db.insert(remoteAuthToken).values({ authToken: token, userId, tokenType: 1 }).run();
  return Response.json({ user_id: userId, auth_token: token }, { status: 201 });
}

async function handleRevokeTokens(_req: Request, params: Record<string, string>): Promise<Response> {
  const userId = parseInt(params["userId"] ?? "0", 10);
  const db = getDb();
  db.delete(remoteAuthToken).where(eq(remoteAuthToken.userId, userId)).run();
  return new Response(null, { status: 204 });
}

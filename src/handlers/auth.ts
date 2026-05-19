import { KoboDb } from "../db/client.js";
import { remoteAuthToken, koboUser } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { CurrentKoboUser } from "../types.js";

export async function verifyAuthToken(
  db: KoboDb,
  token: string,
): Promise<CurrentKoboUser | null> {
  const row = db
    .select({ userId: remoteAuthToken.userId, koboOnlyShelvesSync: koboUser.koboOnlyShelvesSync })
    .from(remoteAuthToken)
    .innerJoin(koboUser, eq(koboUser.id, remoteAuthToken.userId))
    .where(eq(remoteAuthToken.authToken, token))
    .get();

  if (!row) return null;
  return { userId: row.userId, koboOnlyShelvesSync: row.koboOnlyShelvesSync };
}

export function handleAuthDevice(): Response {
  return Response.json({
    AccessToken: "dummy-access-token",
    RefreshToken: "dummy-refresh-token",
    TokenType: "Bearer",
    TrackingId: crypto.randomUUID(),
    UserKey: crypto.randomUUID(),
  });
}

export function handleAuthRefresh(): Response {
  return Response.json({
    AccessToken: "dummy-access-token",
    RefreshToken: "dummy-refresh-token",
    TokenType: "Bearer",
    TrackingId: crypto.randomUUID(),
    UserKey: crypto.randomUUID(),
  });
}

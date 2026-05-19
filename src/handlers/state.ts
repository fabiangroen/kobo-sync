import { eq } from "drizzle-orm";
import { getProvider } from "../context.js";
import { getDb } from "../db/client.js";
import { koboBookmark, koboReadingState, koboStatistics, readBook } from "../db/schema.js";
import { buildReadingStateResponse, getOrCreateReadingState, koboStatusToDb, now, ts } from "../serializers.js";
import { CurrentKoboUser } from "../types.js";
import { registerRoute } from "../router.js";

registerRoute("GET", /^\/(?<auth>[^\/]+)\/v1\/library\/(?<uuid>[^\/]+)\/state$/, handleState);
registerRoute("PUT", /^\/(?<auth>[^\/]+)\/v1\/library\/(?<uuid>[^\/]+)\/state$/, handleState);

async function handleState(req: Request, params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const provider = getProvider();
  const db = getDb();
  const book = await provider.getBookByUuid(user.userId, params["uuid"] ?? "");
  if (!book?.data?.length) return Response.json({ error: "Not found" }, { status: 404 });

  const rs = getOrCreateReadingState(db, user.userId, book.id);

  if (req.method === "GET") {
    return Response.json([buildReadingStateResponse(book, rs)]);
  }

  // PUT
  const updateResults: Record<string, unknown> = { EntitlementId: book.uuid };
  try {
    const body = await req.json() as Record<string, unknown>;
    const readingState = (body["ReadingStates"] as Record<string, unknown>[])?.[0];
    if (!readingState) throw new Error("missing ReadingStates");

    const n = now();

    const bmData = readingState["CurrentBookmark"] as Record<string, unknown> | undefined;
    if (bmData && rs.bookmark) {
      const loc = bmData["Location"] as Record<string, unknown> | undefined;
      db.update(koboBookmark).set({
        progressPercent: bmData["ProgressPercent"] as number ?? null,
        contentSourceProgressPercent: bmData["ContentSourceProgressPercent"] as number ?? null,
        locationValue: loc?.["Value"] as string ?? null,
        locationType: loc?.["Type"] as string ?? null,
        locationSource: loc?.["Source"] as string ?? null,
        lastModified: n,
      }).where(eq(koboBookmark.id, rs.bookmark.id)).run();
      updateResults["CurrentBookmarkResult"] = { Result: "Success" };
    }

    const statsData = readingState["Statistics"] as Record<string, unknown> | undefined;
    if (statsData && rs.stats) {
      db.update(koboStatistics).set({
        spentReadingMinutes: statsData["SpentReadingMinutes"] as number ?? null,
        remainingTimeMinutes: statsData["RemainingTimeMinutes"] as number ?? null,
        lastModified: n,
      }).where(eq(koboStatistics.id, rs.stats.id)).run();
      updateResults["StatisticsResult"] = { Result: "Success" };
    }

    const statusData = readingState["StatusInfo"] as Record<string, unknown> | undefined;
    if (statusData && rs.rb) {
      const newStatus = koboStatusToDb(statusData["Status"] as string);
      const updates: Partial<typeof readBook.$inferInsert> = { readStatus: newStatus ?? rs.rb.readStatus, lastModified: n };
      if (newStatus === 2 && newStatus !== rs.rb.readStatus) {
        updates.timesStartedReading = rs.rb.timesStartedReading + 1;
        updates.lastTimeStartedReading = n;
      }
      db.update(readBook).set(updates).where(eq(readBook.id, rs.rb.id)).run();
      updateResults["StatusInfoResult"] = { Result: "Success" };
    }

    // Bump KRS last_modified
    db.update(koboReadingState).set({ lastModified: n, priorityTimestamp: n }).where(eq(koboReadingState.id, rs.krs.id)).run();
    updateResults["LastModified"] = ts(n);
    updateResults["PriorityTimestamp"] = ts(n);
  } catch {
    return Response.json({ error: "Malformed payload" }, { status: 400 });
  }

  return Response.json({ RequestResult: "Success", UpdateResults: [updateResults] });
}

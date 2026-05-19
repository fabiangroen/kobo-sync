import { getProvider } from "../context.js";
import { CurrentKoboUser } from "../types.js";
import { buildMetadata } from "../serializers.js";
import { registerRoute } from "../router.js";

registerRoute("GET", /^\/(?<auth>[^\/]+)\/v1\/library\/(?<uuid>[^\/]+)\/metadata$/, handleMetadata);

async function handleMetadata(_req: Request, params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const provider = getProvider();
  const book = await provider.getBookByUuid(user.userId, params["uuid"] ?? "");
  if (!book?.data?.length) return Response.json({ error: "Not found" }, { status: 404 });

  let epubLayout: string | null = null;
  for (const fmt of book.data) {
    if (["EPUB", "KEPUB", "EPUB3"].includes(fmt.format)) {
      epubLayout = await (provider.getEpubLayout?.(book, fmt) ?? Promise.resolve(null));
      if (epubLayout) break;
    }
  }

  const downloadUrl = await provider.getDownloadUrl(user.userId, book.id, book.data[0]!.format);
  const metadata = buildMetadata(book, downloadUrl, epubLayout);
  return new Response(JSON.stringify([metadata]), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } });
}

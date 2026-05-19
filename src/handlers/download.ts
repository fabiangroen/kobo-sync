import { getProvider } from "../context.js";
import { CurrentKoboUser } from "../types.js";
import { registerRoute } from "../router.js";

registerRoute("GET", /^\/(?<auth>[^\/]+)\/download\/(?<bookId>\d+)\/(?<format>[^\/]+)$/, handleDownload);

async function handleDownload(_req: Request, params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const provider = getProvider();
  const bookId = parseInt(params["bookId"] ?? "0", 10);
  const format = (params["format"] ?? "EPUB").toUpperCase();
  const url = await provider.getDownloadUrl(user.userId, bookId, format);
  if (!url) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.redirect(url, 302);
}

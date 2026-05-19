import { getConfig, getProvider } from "../context.js";
import { CoverResolution, CurrentKoboUser } from "../types.js";
import { registerRoute } from "../router.js";

const CDN = "https://cdn.kobo.com/book-images";

registerRoute("GET", /^\/(?<auth>[^\/]+)\/(?<uuid>[^\/]+)\/(?<w>[^\/]+)\/(?<h>[^\/]+)\/(?<grey>[^\/]+)\/image\.jpg$/, handleCover);
registerRoute("GET", /^\/(?<auth>[^\/]+)\/(?<uuid>[^\/]+)\/(?<w>[^\/]+)\/(?<h>[^\/]+)\/(?<q>[^\/]+)\/(?<grey>[^\/]+)\/image\.jpg$/, handleCover);

async function handleCover(_req: Request, params: Record<string, string>, user: CurrentKoboUser): Promise<Response> {
  const provider = getProvider();
  const cfg = getConfig();
  const uuid = params["uuid"] ?? "";
  const h = parseInt(params["h"] ?? "0", 10);
  const resolution = h > 1000 ? CoverResolution.LARGE : h > 500 ? CoverResolution.MEDIUM : CoverResolution.SMALL;

  const bytes = await (provider.getBookCover?.(uuid, resolution) ?? Promise.resolve(null));
  if (bytes) return new Response(bytes, { status: 200, headers: { "Content-Type": "image/jpeg" } });

  if (cfg.proxyKoboStore) {
    const w = params["w"] ?? "300";
    const cdnUrl = `${CDN}/${uuid}/${w}/${h}/false/image.jpg`;
    return Response.redirect(cdnUrl, 307);
  }

  return Response.json({ error: "Not found" }, { status: 404 });
}

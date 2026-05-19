import { configureDb, runMigrations } from "./db/client.js";
import { setContext, getConfig } from "./context.js";
import { handleKoboRequest, handleManagementRequest } from "./router.js";
import { KoboConfig, KoboProvider, BookInfo, BookFormatInfo, CoverResolution } from "./types.js";

export type { KoboConfig, KoboProvider, BookInfo, BookFormatInfo, CoverResolution };

export interface KoboRouter {
  /** Mount as GET/POST/PUT/DELETE in your Next.js App Router catch-all route */
  handle: (
    request: Request,
    context: { params: Promise<{ path: string[] }> },
  ) => Promise<Response>;
  /** Mount in a separate admin route (protect with your own middleware) */
  managementHandle: (
    request: Request,
    context: { params: Promise<{ path: string[] }> },
  ) => Promise<Response>;
}

export async function createKoboRouter(options: {
  provider: KoboProvider;
  config: KoboConfig;
}): Promise<KoboRouter> {
  const { provider, config } = options;

  configureDb(config.databaseUrl);
  runMigrations();
  setContext(provider, config);

  // Import Phase 2/3 handlers so their registerRoute() calls fire
  await import("./handlers/sync.js").catch(() => {});
  await import("./handlers/tags.js").catch(() => {});
  await import("./handlers/metadata.js").catch(() => {});
  await import("./handlers/state.js").catch(() => {});
  await import("./handlers/cover.js").catch(() => {});
  await import("./handlers/download.js").catch(() => {});
  await import("./handlers/library.js").catch(() => {});
  await import("./handlers/management.js").catch(() => {});
  await import("./handlers/passthrough.js").catch(() => {});

  const mountPrefix = config.mountPrefix.replace(/\/$/, "");

  const handle = async (
    request: Request,
    _context: { params: Promise<{ path: string[] }> },
  ): Promise<Response> => {
    return handleKoboRequest(request, mountPrefix);
  };

  const managementHandle = async (
    request: Request,
    _context: { params: Promise<{ path: string[] }> },
  ): Promise<Response> => {
    return handleManagementRequest(request);
  };

  return { handle, managementHandle };
}

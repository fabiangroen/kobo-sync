import { getDb } from "./db/client.js";
import { verifyAuthToken, handleAuthDevice, handleAuthRefresh } from "./handlers/auth.js";
import { handleInit } from "./handlers/init.js";
import { CurrentKoboUser } from "./types.js";

// Handlers populated in Phase 2/3 — imported lazily to keep Phase 1 self-contained
type HandlerFn = (req: Request, params: Record<string, string>, user: CurrentKoboUser) => Response | Promise<Response>;
type ManagementHandlerFn = (req: Request, params: Record<string, string>) => Response | Promise<Response>;

interface Route {
  method: string | null; // null = any method
  pattern: RegExp;
  handler: HandlerFn;
  noAuth?: boolean;
}

interface MgmtRoute {
  method: string | null;
  pattern: RegExp;
  handler: ManagementHandlerFn;
}

// Routes are matched in order; specific patterns must appear before catch-alls
const ROUTES: Route[] = [];
const MGMT_ROUTES: MgmtRoute[] = [];

export function registerRoute(method: string | null, pattern: RegExp, handler: HandlerFn, noAuth = false): void {
  ROUTES.push({ method, pattern, handler, noAuth });
}

export function registerMgmtRoute(method: string | null, pattern: RegExp, handler: ManagementHandlerFn): void {
  MGMT_ROUTES.push({ method, pattern, handler });
}

function extractPath(request: Request, mountPrefix: string): string {
  const url = new URL(request.url);
  let path = url.pathname;
  if (mountPrefix && path.startsWith(mountPrefix)) {
    path = path.slice(mountPrefix.length);
  }
  return path || "/";
}

export async function handleKoboRequest(
  request: Request,
  mountPrefix: string,
): Promise<Response> {
  const path = extractPath(request, mountPrefix);
  const method = request.method.toUpperCase();

  for (const route of ROUTES) {
    if (route.method && route.method !== method) continue;
    const m = route.pattern.exec(path);
    if (!m) continue;
    const params = m.groups ?? {};

    // Auth check
    if (!route.noAuth) {
      const token = params["auth"] ?? "";
      const db = getDb();
      const user = await verifyAuthToken(db, token);
      if (!user) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      return route.handler(request, params, user);
    }

    return route.handler(request, params, {} as CurrentKoboUser);
  }

  return new Response(JSON.stringify({}), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function handleManagementRequest(
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  for (const route of MGMT_ROUTES) {
    if (route.method && route.method !== method) continue;
    const m = route.pattern.exec(path);
    if (!m) continue;
    return route.handler(request, m.groups ?? {});
  }

  return new Response(JSON.stringify({ error: "Not found" }), {
    status: 404,
    headers: { "Content-Type": "application/json" },
  });
}

// Register Phase 1 routes inline
registerRoute(
  "GET",
  /^\/(?<auth>[^/]+)\/v1\/initialization$/,
  (_req, params) => handleInit(params["auth"] ?? ""),
);
registerRoute(
  "POST",
  /^\/(?<auth>[^/]+)\/v1\/auth\/device$/,
  () => handleAuthDevice(),
);
registerRoute(
  "POST",
  /^\/(?<auth>[^/]+)\/v1\/auth\/refresh$/,
  () => handleAuthRefresh(),
);

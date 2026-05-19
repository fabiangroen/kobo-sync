import { registerRoute } from "../router.js";

// Catch-all: return empty object for any unhandled Kobo API path
registerRoute(null, /^\/(?<auth>[^\/]+)\/.*$/, () => Response.json({}));

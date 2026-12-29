// Only retired image paths are routed here. Never serve a stale Pages asset.
import routes from "../../_routes.json" with { type: "json" };
const retired = new Set(routes.include.filter(p => p.startsWith("/images/")));
export function onRequest({ request, next }) {
  if (!retired.has(new URL(request.url).pathname)) return next();
  return new Response(null, {
    status: 410,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

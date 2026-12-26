// Stop legacy Worker source URLs before Pages consults its static asset cache.
// Booking, inquiry and gallery requests use separate /api routes.
export function onRequest() {
  return new Response(null, {
    status: 404,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

// A service binding keeps the gallery Worker off the public Internet.
export async function onRequest({ request, env }) {
  if (new URL(request.url).pathname === "/api/gallery/admin/rentals" && env.INQUIRY_WORKER)
    return env.INQUIRY_WORKER.fetch(request);
  if (env.EVS_GALLERIES) return env.EVS_GALLERIES.fetch(request);
  return Response.json(
    { error: "Client galleries are offline. Please contact the studio." },
    {
      status: 503,
      headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
    },
  );
}

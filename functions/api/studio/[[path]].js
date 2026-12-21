// All rental storage and email remain inside the private EVS Worker.
export async function onRequest({ request, env }) {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  try {
    if (env.INQUIRY_WORKER) return await env.INQUIRY_WORKER.fetch(request);
  } catch { /* Return a fixed message without leaking request or binding details. */ }
  return Response.json({ ok: false, error: "Studio booking is temporarily unavailable. Email hello@enhancevisualstudio.com." }, { status: 503, headers });
}

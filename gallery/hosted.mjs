import api from "./api.mjs";
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (
      url.origin !== env.ORIGIN ||
      !url.origin.startsWith("https://") ||
      env.LOCAL
    )
      return new Response(null, { status: 403 });
    if (url.pathname.startsWith("/api/gallery/"))
      return api.fetch(request, env);
    if (url.pathname === "/")
      return Response.redirect(url.origin + "/events", 302);
    if (url.pathname === "/robots.txt")
      return new Response("User-agent: *\nDisallow: /");
    const result = await env.ASSETS.fetch(request);
    if (result.status === 404 && url.pathname.endsWith(".html"))
      return Response.redirect(
        "https://www.enhancevisualstudio.com" + url.pathname + url.search,
        302,
      );
    const res = new Response(result.body, result);
    res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.headers.set("Referrer-Policy", "no-referrer");
    res.headers.set("X-Frame-Options", "DENY");
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    return res;
  },
};

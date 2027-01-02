import {
  watermark as renderJob,
  style as validateStyle,
  pending,
} from "./watermark.mjs";
import { security } from "./security.mjs";
import { drive } from "./drive.mjs";
import { createRemoteJWKSet, jwtVerify } from "jose";
const utf = new TextEncoder(),
  uid = () => crypto.randomUUID(),
  bytes = (s) => utf.encode(s);
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
const raw = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const now = () => Math.floor(Date.now() / 1000);
const check = (ok, message = "Access denied", status = 403) => {
  if (!ok) throw new Response(JSON.stringify({ error: message }), { status });
};
const valid = (ok, msg = "Check the supplied values") => check(ok, msg, 400);
const kinds = ["original", "preview", "thumb"];
async function derive(pass, salt, pepper) {
  const seed = await crypto.subtle.importKey(
    "raw",
    bytes(pass + "\0" + pepper),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return b64(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations: 100000,
        salt: bytes(salt),
      },
      seed,
      256,
    ),
  );
}
let jwks;
async function admin(req, e, local, cookie) {
  if (local) return cookie("evsa", "admin");
  if (!e.ACCESS_TEAM || !e.ACCESS_AUD || !e.ADMIN_EMAIL) return false;
  const issuer = "https://" + e.ACCESS_TEAM + ".cloudflareaccess.com";
  try {
    jwks ??= createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs"));
    const { payload } = await jwtVerify(
      req.headers.get("Cf-Access-Jwt-Assertion"),
      jwks,
      { issuer, audience: e.ACCESS_AUD, algorithms: ["RS256"] },
    );
    return payload.email === e.ADMIN_EMAIL && payload.exp > now();
  } catch {
    return false;
  }
}
async function run(req, e) {
  const url = new URL(req.url),
    path = url.pathname.slice("/api/gallery/".length),
    q = url.searchParams;
  const local =
    e.LOCAL === "yes" && ["127.0.0.1", "localhost"].includes(url.hostname);
  check(
    e.ORIGIN === url.origin && e.SESSION_KEY?.length >= 32,
    "Gallery configuration unavailable",
    503,
  );
  const post = req.method === "POST";
  check(post || req.method === "GET" || req.method === "PUT");
  if (post)
    check(
      req.headers.has("content-length") &&
        req.headers.get("origin") === e.ORIGIN &&
        req.headers.get("content-type") === "application/json" &&
        +req.headers.get("content-length") <= 90000,
    );
  const data = post ? await req.json() : {};
  const db = e.DB.withSession("first-primary");
  const sql = (s, ...v) =>
    v.length ? db.prepare(s).bind(...v) : db.prepare(s);
  const one = (s, ...v) => sql(s, ...v).first(),
    all = async (s, ...v) => (await sql(s, ...v).all()).results;
  const json = (x) => Response.json(x);
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(e.SESSION_KEY),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  async function sign(msg, ttl) {
    let exp = now() + ttl;
    return (
      exp +
      "." +
      encodeURIComponent(
        b64(await crypto.subtle.sign("HMAC", key, bytes(msg + ":" + exp))),
      )
    );
  }
  async function verify(msg, token) {
    try {
      const [expiry, sig] = token.split(".");
      return (
        +expiry > now() &&
        (await crypto.subtle.verify(
          "HMAC",
          key,
          raw(decodeURIComponent(sig)),
          bytes(msg + ":" + expiry),
        ))
      );
    } catch {
      return false;
    }
  }
  const cookie = (n, msg) =>
    verify(
      msg,
      (req.headers.get("cookie") || "")
        .split(/; */)
        .find((x) => x.startsWith(n + "="))
        ?.slice(n.length + 1),
    );
  async function session(n, msg, ttl = 14400, prefix = "") {
    let res = json({ ok: true });
    res.headers.set(
      "Set-Cookie",
      n +
        "=" +
        prefix +
        (await sign(msg, ttl)) +
        "; HttpOnly; SameSite=Strict; Path=/api/gallery/; Max-Age=" +
        ttl +
        (local ? "" : "; Secure"),
    );
    return res;
  }
  const ip = req.headers.get("cf-connecting-ip") || "local";
  async function limit(label, max = 6) {
    await sql("DELETE FROM attempts WHERE until<=?", now()).run();
    const hit = await one(
      "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END, until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING count",
      label,
      now() + 300,
      now(),
      now(),
    );
    check(hit.count <= max, "Too many attempts. Wait five minutes.", 429);
  }
  const hosted =
    [
      "https://evs-client-galleries-preview.bookenhancevisualstudio.workers.dev",
      "https://www.enhancevisualstudio.com",
    ].includes(url.origin) && /^[a-f0-9]{64}$/.test(e.ADMIN_HASH || "");
  async function record(action) {
    await db.batch([
      sql(
        "INSERT INTO studio_activity(time,action) VALUES(?,?)",
        now(),
        action,
      ),
      sql(
        "DELETE FROM studio_activity WHERE seq <= (SELECT max(seq)-25 FROM studio_activity)",
      ),
    ]);
  }
  async function requireKey() {
    await limit("login:" + ip);
    if (hosted) {
      check(typeof data.code === "string" && /^[a-f0-9]{64}$/.test(data.code));
      const digest = await crypto.subtle.digest("SHA-256", bytes(data.code));
      check(
        crypto.subtle.timingSafeEqual(
          digest,
          Uint8Array.from(e.ADMIN_HASH.match(/../g), (v) => parseInt(v, 16)),
        ),
      );
    } else check(data.code === e.LOCAL_CODE);
    await sql("DELETE FROM attempts WHERE key=?", "login:" + ip).run();
  }
  if ((local || hosted) && path === "login" && post) {
    await requireKey();
    return openSession("Admin key sign-in");
  }
  async function openSession(action) {
    await record(action);
    if (hosted) {
      const id = uid();
      await sql("DELETE FROM admin_sessions WHERE expires<=?", now()).run();
      await sql(
        "INSERT INTO admin_sessions(id,expires) VALUES(?,?)",
        id,
        now() + 28800,
      ).run();
      return session("evsa", "admin:" + id, 28800, id + ".");
    }
    return session("evsa", "admin", 28800);
  }
  const sid = (req.headers.get("cookie") || "").match(
    /(?:^|; *)evsa=([a-f0-9-]{36})\.([^;]+)/,
  );
  async function authenticated() {
    if (!hosted) return admin(req, e, local, cookie);
    return (
      !!sid &&
      (await verify("admin:" + sid[1], sid[2])) &&
      !!(await one(
        "SELECT id FROM admin_sessions WHERE id=? AND expires>?",
        sid[1],
        now(),
      ))
    );
  }
  if (path === "logout" && post) {
    if (hosted && (await authenticated()))
      await sql("DELETE FROM admin_sessions WHERE id=?", sid[1]).run();
    return session("evsa", "admin", 0);
  }
  const staff = path.startsWith("admin/");
  if (staff)
    check(await authenticated(), "Administrator sign-in required", 401);
  if (
    (local || hosted) &&
    [
      "passkey",
      "admin/security",
      "admin/register",
      "admin/remove-passkey",
    ].includes(path)
  )
    return security({
      path,
      data,
      post,
      sql,
      one,
      all,
      check,
      now,
      url,
      limit,
      ip,
      requireKey,
      openSession,
      record,
      sid: sid?.[1] || "local",
    });
  const store = local && !e.DRIVE_FOLDER ? e.BUCKET : drive(e, db);
  const cap = Math.min(8000000000, Number(e.MAX_BYTES || 8000000000)),
    maxA = Number(e.WRITE_LIMIT || 500000),
    maxB = Number(e.READ_LIMIT || 5000000);
  const month = new Date().toISOString().slice(0, 7);
  async function charge(w, r) {
    const u = await one(
      "INSERT INTO usage VALUES(?,?,?) ON CONFLICT(period) DO UPDATE SET writes=writes+excluded.writes,reads=reads+excluded.reads WHERE writes+excluded.writes<=? AND reads+excluded.reads<=? RETURNING period",
      month,
      w,
      r,
      maxA,
      maxB,
    );
    check(
      u && w <= maxA && r <= maxB,
      "Monthly gallery operation limit reached",
      429,
    );
  }
  if (path === "admin/watermark-defaults" && post) {
    await sql(
      "INSERT OR REPLACE INTO wm_settings VALUES('default',?)",
      validateStyle(data, valid),
    ).run();
    return json({});
  }
  const derivative = async (id) =>
    (await one("SELECT prefix FROM wm_active WHERE photo=?", id))?.prefix || id;
  if (path === "admin/list") {
    const albums = await all(
      "SELECT (SELECT style FROM wm_settings WHERE album=a.id) mark,id,share,title,event,description,cover,visibility,live,expires,downloads,watermark,visits,delivered,password!='' locked,(SELECT count(*) FROM photos WHERE album=a.id AND ready=1) count FROM albums a ORDER BY created DESC",
    );
    return json({
      albums,
      defaults: (
        await one("SELECT style FROM wm_settings WHERE album='default'")
      )?.style,
      cap,
      maxA,
      maxB,
      local,
      hosted,
      drive: store.quota
        ? await store.quota().catch(() => ({ unavailable: true }))
        : null,
      used: (
        await one(
          "SELECT coalesce(sum(bytes),0)+" + pending + " used FROM photos",
        )
      ).used,
      ...(await one("SELECT reads,writes FROM usage WHERE period=?", month)),
    });
  }
  if (path === "admin/save" && post) {
    let a = data.id
      ? await one("SELECT * FROM albums WHERE id=?", data.id)
      : null;
    valid(!data.id || a);
    let {
      title,
      event = "",
      description = "",
      visibility,
      expires = 0,
      pass = "",
      live,
      downloads,
      watermark,
    } = data;
    valid(
      typeof title === "string" &&
        title.trim() &&
        title.length <= 130 &&
        typeof description === "string" &&
        description.length <= 1500 &&
        ["private", "public"].includes(visibility) &&
        Number.isSafeInteger(expires) &&
        expires >= 0 &&
        (!event || /^\d{4}-\d\d-\d\d$/.test(event)),
    );
    let hash = data.clear ? "" : a?.password || "";
    if (pass) {
      valid(
        typeof pass === "string" && pass.length >= 12 && pass.length <= 150,
        "Use at least 12 characters",
      );
      let salt = uid();
      hash = salt + ":" + (await derive(pass, salt, e.SESSION_KEY));
    }
    valid(
      !live || visibility !== "private" || hash,
      "Set a password before publishing a private gallery.",
    );
    valid(
      visibility !== "public" || !hash,
      "For public access, remove the password and leave the new password blank.",
    );
    if (live) {
      valid(
        event &&
          !isNaN(Date.parse(event)) &&
          new Date(event).toISOString().slice(0, 10) === event,
        "Choose the event date before publishing.",
      );
      valid(
        a?.cover &&
          (await one(
            "SELECT id FROM photos WHERE id=? AND album=? AND ready=1",
            a.cover,
            a.id,
          )),
        "Save a draft, then upload and choose a cover before publishing.",
      );
    }
    const id = a?.id || uid();
    const mark =
      !a && data.mark
        ? validateStyle({ ...data.mark, enabled: !!watermark }, valid)
        : null;
    const values = [
      uid(),
      title.trim(),
      event,
      description,
      visibility,
      +!!live,
      hash,
      expires,
      +!!downloads,
      +!!watermark,
    ];
    if (a) {
      check(
        !(await one("SELECT 1 FROM wm_jobs WHERE album=?", id)),
        "Finish the preview job first.",
        409,
      );
      valid(
        a.watermark === +!!watermark ||
          !(await one("SELECT id FROM photos WHERE album=? LIMIT 1", id)),
        "Use the Watermark panel to rebuild existing previews.",
      );
      await sql(
        "UPDATE albums SET version=?,title=?,event=?,description=?,visibility=?,live=?,password=?,expires=?,downloads=?,watermark=? WHERE id=?",
        ...values,
        id,
      ).run();
    } else
      await sql(
        "INSERT INTO albums(version,title,event,description,visibility,live,password,expires,downloads,watermark,id,share) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        ...values,
        id,
        uid(),
      ).run();
    if (mark) await sql("INSERT INTO wm_settings VALUES(?,?)", id, mark).run();
    return json({ id });
  }
  if (path === "list")
    return json(
      await all(
        "SELECT share,title,event,password!='' locked,(SELECT count(*) FROM photos WHERE album=a.id AND ready=1) count FROM albums a WHERE live=1 AND (expires=0 OR expires>?) AND (visibility!='private' OR password!='') ORDER BY event DESC,created DESC,id",
        now(),
      ),
    );
  const share = q.get("a") || "";
  const a = await one("SELECT * FROM albums WHERE share=?", share);
  check(a, "Gallery unavailable", 404);
  const guest = "evs" + a.id;
  if (
    ((local && path === "put") || path === "admin/put") &&
    req.method === "PUT"
  ) {
    const k = q.get("k"),
      object = q.get("p") + "/" + k;
    check(
      kinds.includes(k) &&
        (await verify(object, q.get("sig"))) &&
        req.headers.get("origin") === e.ORIGIN,
    );
    const p = await one(
      "SELECT * FROM photos WHERE id=? AND album=?",
      q.get("p"),
      a.id,
    );
    check(
      p &&
        !p.ready &&
        +req.headers.get("content-length") ===
          JSON.parse(p.sizes)[kinds.indexOf(k)],
    );
    check(req.headers.get("content-type") === "image/jpeg");
    await store.put(
      object,
      req.body,
      store.quota
        ? { size: +req.headers.get("content-length") }
        : { onlyIf: { etagDoesNotMatch: "*" } },
    );
    return json({});
  }
  if (!staff) {
    check(
      a.live &&
        (!a.expires || a.expires > now()) &&
        (a.visibility !== "private" || a.password),
      "Gallery unavailable",
      404,
    );
    // Never accept a photo ID, resolution or download token on the public cover route.
    if (path === "cover") {
      check(
        req.method === "GET" &&
          [...q.keys()].length === 1 &&
          a.cover &&
          (await one(
            "SELECT id FROM photos WHERE id=? AND album=? AND ready=1",
            a.cover,
            a.id,
          )),
        "Cover unavailable",
        404,
      );
      await charge(0, 1);
      const file = await store.get((await derivative(a.cover)) + "/thumb");
      check(file, "Cover unavailable", 404);
      return new Response(file.body, {
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Length": String(file.size),
        },
      });
    }
    if (a.password) {
      if (path === "unlock" && post) {
        const key = "pw:" + a.id + ":" + ip;
        await limit(key);
        await limit("album:" + a.id, 120);
        valid(typeof data.pass === "string" && data.pass.length <= 150);
        let [salt, hash] = a.password.split(":");
        check(
          (await derive(data.pass, salt, e.SESSION_KEY)) === hash,
          "Incorrect password",
          401,
        );
        // Do not let successful guests at a shared venue exhaust the failure budget.
        await db.batch([
          sql("DELETE FROM attempts WHERE key=?", key),
          sql(
            "UPDATE attempts SET count=max(0,count-1) WHERE key=?",
            "album:" + a.id,
          ),
        ]);
        return session(guest, a.version);
      }
      check(await cookie(guest, a.version), "Password required", 401);
    }
  }
  const id = q.get("p") || "";
  const photo = () =>
    one("SELECT * FROM photos WHERE id=? AND album=?", id, a.id);
  if (path.startsWith("admin/wm/"))
    return renderJob({
      path,
      a,
      photo,
      sql,
      one,
      all,
      db,
      data,
      store,
      charge,
      check,
      valid,
      cap,
      req,
      post,
      url,
      uid,
    });
  if (["admin/reserve", "admin/remove", "admin/finish"].includes(path))
    check(
      !(await one("SELECT 1 FROM wm_jobs WHERE album=?", a.id)),
      "Finish the watermark job first.",
      409,
    );
  if (path === "admin/hide" && post) {
    await sql(
      "UPDATE albums SET version=?,live=0 WHERE id=?",
      uid(),
      a.id,
    ).run();
    return json({});
  }
  if (path === "admin/revoke" && post) {
    await sql(
      "UPDATE albums SET version=?,share=?,live=0 WHERE id=?",
      uid(),
      uid(),
      a.id,
    ).run();
    return json({});
  }
  if (path === "admin/cover" && post) {
    valid((await photo())?.ready);
    await sql("UPDATE albums SET cover=? WHERE id=?", id, a.id).run();
    return json({});
  }
  if (path === "admin/move" && post) {
    const p = await photo();
    valid(p?.ready);
    const op = data.up ? "<" : ">",
      dir = data.up ? "DESC" : "ASC";
    const other = await one(
      "SELECT * FROM photos WHERE album=? AND ready=1 AND position " +
        op +
        " ? ORDER BY position " +
        dir +
        " LIMIT 1",
      a.id,
      p.position,
    );
    if (other)
      await sql(
        "UPDATE photos SET position=CASE id WHEN ? THEN ? ELSE ? END WHERE album=? AND id IN (?,?)",
        id,
        other.position,
        p.position,
        a.id,
        id,
        other.id,
      ).run();
    return json({});
  }
  if (path === "admin/remove" && post) {
    if (id) {
      const p = await photo();
      if (p) {
        valid(
          !a.live || a.cover !== id,
          "Change the public cover or unpublish before deleting this photograph.",
        );
        await sql("UPDATE photos SET ready=0 WHERE id=?", id).run();
        const prefix = await derivative(id);
        await store.delete([
          id + "/original",
          prefix + "/preview",
          prefix + "/thumb",
        ]);
        await db.batch([
          sql("DELETE FROM photos WHERE id=?", id),
          sql("UPDATE albums SET cover='' WHERE id=? AND cover=?", a.id, id),
        ]);
      }
    } else
      await db.batch([
        sql("DELETE FROM albums WHERE id=?", a.id),
        sql("DELETE FROM wm_settings WHERE album=?", a.id),
      ]);
    return json({});
  }
  if (path === "admin/reserve" && post) {
    const { name, sizes, fingerprint } = data;
    valid(
      Array.isArray(sizes) &&
        sizes.length === 3 &&
        sizes.every(
          (b, i) =>
            Number.isInteger(b) && b > 0 && b <= [64000000, 4000000, 600000][i],
        ) &&
        /^[a-f0-9]{64}$/.test(fingerprint) &&
        typeof name === "string" &&
        name.length <= 255 &&
        /\.jpe?g$/i.test(name) &&
        !!data.watermark === !!a.watermark,
      "Check JPEG size, format and saved watermark setting",
    );
    const saved = (
      await one("SELECT style FROM wm_settings WHERE album=?", a.id)
    )?.style;
    check(
      !a.watermark || (saved || null) === (data.mark || null),
      "Watermark changed. Refresh and retry.",
      409,
    );
    const total = sizes.reduce((s, b) => s + b, 0);
    const room = store.quota ? (await store.quota()).available : cap;
    await sql(
      "INSERT OR IGNORE INTO photos(id,album,fingerprint,name,sizes,bytes,position) SELECT ?,?,?,?,?,?,(SELECT coalesce(max(position),0)+1 FROM photos WHERE album=?) WHERE (SELECT coalesce(sum(bytes),0) FROM photos)+" +
        pending +
        "+?<=? AND (SELECT coalesce(sum(bytes),0) FROM photos WHERE ready=0)+" +
        pending +
        "+?<=? AND NOT EXISTS(SELECT 1 FROM wm_jobs WHERE album=?)",
      uid(),
      a.id,
      fingerprint,
      name,
      JSON.stringify(sizes),
      total,
      a.id,
      total,
      cap,
      total,
      room,
      a.id,
    ).run();
    let p = await one(
      "SELECT * FROM photos WHERE album=? AND fingerprint=?",
      a.id,
      fingerprint,
    );
    check(
      p,
      "Storage limit reached. Check the 8 GB cap and 5 GB account reserve.",
      409,
    );
    if (p.ready) return json({ done: true, id: p.id });
    valid(
      p.sizes === JSON.stringify(sizes),
      "Remove this incomplete upload before retrying with a different encoder.",
    );
    await charge(3, 3);
    const urls = await Promise.all(
      kinds.map(async (k, i) => {
        let object = p.id + "/" + k;
        if ((await store.head(object))?.size === sizes[i]) return null;
        const target = local ? "put" : "admin/put";
        return (
          "/api/gallery/" +
          target +
          "?a=" +
          share +
          "&p=" +
          p.id +
          "&k=" +
          k +
          "&sig=" +
          encodeURIComponent(await sign(object, 300))
        );
      }),
    );
    return json({ urls, id: p.id });
  }
  if (path === "admin/finish" && post) {
    const p = await photo();
    valid(p);
    await charge(0, 3);
    const parts = await Promise.all(kinds.map((k) => store.head(id + "/" + k)));
    valid(
      parts.every((x, i) => x?.size === JSON.parse(p.sizes)[i]),
      "Upload incomplete. Retry the batch.",
    );
    await db.batch([
      sql("UPDATE photos SET ready=1 WHERE id=?", id),
      sql("UPDATE albums SET cover=? WHERE id=? AND cover=''", id, a.id),
    ]);
    return json({});
  }
  if (path === "album" || path === "admin/album") {
    if (!staff && post)
      await sql("UPDATE albums SET visits=visits+1 WHERE id=?", a.id).run();
    const photos = await all(
      "SELECT id,name,bytes,ready FROM photos WHERE album=? AND ready>=? ORDER BY position",
      a.id,
      staff ? 0 : 1,
    );
    return json({
      title: a.title,
      description: a.description,
      event: a.event,
      downloads: a.downloads,
      cover: a.cover,
      photos,
    });
  }
  if (path === "ticket" && post) {
    check(a.downloads && (await photo())?.ready);
    return json({ token: await sign(a.version + id, 90) });
  }
  if (path === "media" || path === "admin/media") {
    const k = q.get("k"),
      p = await photo();
    check(p?.ready && kinds.includes(k));
    if (k === "original")
      check(a.downloads && (await verify(a.version + id, q.get("sig"))));
    await charge(0, 1);
    const file = await store.get(
      (k === "original" ? id : await derivative(id)) + "/" + k,
    );
    check(file, "File unavailable", 404);
    if (k === "original")
      await sql(
        "UPDATE albums SET delivered=delivered+1 WHERE id=?",
        a.id,
      ).run();
    const headers = {
      "Content-Type": "image/jpeg",
      "Content-Length": String(file.size),
    };
    if (k === "original")
      headers["Content-Disposition"] =
        'attachment; filename="' +
        p.name.replace(/[^a-zA-Z0-9_.-]/g, "_") +
        '"';
    return new Response(file.body, { headers });
  }
  check(false, "Unknown route", 404);
}
export default {
  async fetch(req, e) {
    let res;
    try {
      res = await run(req, e);
    } catch (err) {
      res =
        err instanceof Response
          ? err
          : Response.json(
              { error: "Gallery temporarily unavailable. Please retry." },
              { status: 503 },
            );
    }
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("Cross-Origin-Resource-Policy", "same-origin");
    return res;
  },
};

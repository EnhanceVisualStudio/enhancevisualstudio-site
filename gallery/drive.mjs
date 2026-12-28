// Only the Worker can see the OAuth grant, object IDs or resumable session URLs.
const base = "https://www.googleapis.com/drive/v3/";
const upload =
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size";
const reserve = 5_000_000_000;
const validID = (x) =>
  typeof x === "string" && /^[A-Za-z0-9_-]{8,180}$/.test(x);
function requireOK(
  cond,
  msg = "Private storage unavailable. Contact the studio.",
  status = 503,
) {
  if (!cond) throw Response.json({ error: msg }, { status });
}
let cached;
export async function access(env, http = fetch) {
  const {
    DRIVE_CLIENT_ID: client_id,
    DRIVE_CLIENT_SECRET: client_secret,
    DRIVE_REFRESH_TOKEN: refresh_token,
  } = env;
  requireOK(client_id && client_secret && refresh_token);
  if (
    cached?.id === client_id &&
    cached.grant === refresh_token &&
    cached.until > Date.now()
  )
    return cached.token;
  const result = await http("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id,
      client_secret,
      refresh_token,
      grant_type: "refresh_token",
    }),
    redirect: "manual",
  });
  requireOK(result.ok);
  const grant = await result.json();
  requireOK(grant.access_token);
  cached = {
    id: client_id,
    grant: refresh_token,
    token: grant.access_token,
    until: Date.now() + Math.max(0, Number(grant.expires_in) - 120) * 1000,
  };
  return cached.token;
}
export function drive(env, db, http = fetch) {
  const folder = env.DRIVE_FOLDER;
  requireOK(validID(folder));
  let authorization;
  async function request(url, options = {}, missing = false) {
    const token = await (authorization ??= access(env, http));
    const r = await http(url, {
      ...options,
      redirect: "manual",
      headers: { ...options.headers, Authorization: "Bearer " + token },
    });
    if (missing && r.status === 404) return null;
    if (r.status === 401) cached = null;
    requireOK(r.ok);
    return r;
  }
  async function quota() {
    const { storageQuota: q } = await (
      await request(base + "about?fields=storageQuota")
    ).json();
    const size = Number(q?.limit),
      used = Number(q?.usage);
    requireOK(
      Number.isSafeInteger(size) &&
        size > 0 &&
        Number.isSafeInteger(used) &&
        used >= 0,
    );
    // Drive reports the account quota in bytes. The gallery cap is enforced separately.
    const free = Math.max(0, size - used);
    return { free, reserve, available: Math.max(0, free - reserve) };
  }
  const lookup = async (name) =>
    (
      await db
        .prepare("SELECT file_id FROM drive_objects WHERE object_key=?")
        .bind(name)
        .first()
    )?.file_id;
  async function metadata(id) {
    requireOK(validID(id));
    const r = await request(
      base + "files/" + id + "?fields=size,trashed,parents,shared,mimeType",
      {},
      true,
    );
    if (!r) return null;
    const file = await r.json();
    requireOK(
      file.trashed === false &&
        file.shared === false &&
        file.parents?.includes(folder) &&
        file.mimeType === "image/jpeg",
    );
    return { size: Number(file.size) };
  }
  async function head(name) {
    const id = await lookup(name);
    return id ? metadata(id) : null;
  }
  async function put(name, body, { size }) {
    const parent = await (
      await request(
        base + "files/" + folder + "?fields=shared,trashed,mimeType,ownedByMe",
      )
    ).json();
    requireOK(
      parent.shared === false &&
        parent.trashed === false &&
        parent.ownedByMe &&
        parent.mimeType === "application/vnd.google-apps.folder",
    );
    const available = (await quota()).available;
    requireOK(
      size > 0 && size <= available,
      "Upload paused to preserve 5 GB for the studio account.",
      409,
    );
    let id = await lookup(name);
    if (!id) {
      const { ids } = await (
        await request(base + "files/generateIds?count=1&space=drive")
      ).json();
      requireOK(validID(ids?.[0]));
      await db
        .prepare(
          "INSERT OR IGNORE INTO drive_objects(object_key,file_id) VALUES(?,?)",
        )
        .bind(name, ids[0])
        .run();
      id = await lookup(name);
    } else {
      const existing = await metadata(id);
      if (existing) {
        requireOK(existing.size === size);
        return;
      }
    }
    requireOK(validID(id));
    const session = await request(upload, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Upload-Content-Type": "image/jpeg",
        "X-Upload-Content-Length": String(size),
      },
      body: JSON.stringify({
        id,
        name: name.replace("/", "-") + ".jpg",
        mimeType: "image/jpeg",
        parents: [folder],
      }),
    });
    const target = new URL(session.headers.get("location"));
    requireOK(
      target.origin === "https://www.googleapis.com" &&
        target.pathname.startsWith("/upload/drive/v3/files"),
    );
    const result = await (
      await request(target.href, {
        method: "PUT",
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Length": String(size),
        },
        body,
      })
    ).json();
    requireOK(result.id === id && Number(result.size) === size);
  }
  async function get(name) {
    const id = await lookup(name);
    if (!id) return null;
    const info = await metadata(id);
    if (!info) return null;
    const response = await request(base + "files/" + id + "?alt=media");
    return { ...info, body: response.body };
  }
  async function remove(names) {
    for (const name of names) {
      const id = await lookup(name);
      if (!id) continue;
      if (await metadata(id))
        await request(base + "files/" + id, { method: "DELETE" }, true);
      await db
        .prepare("DELETE FROM drive_objects WHERE object_key=?")
        .bind(name)
        .run();
    }
  }
  return { quota, head, put, get, delete: remove };
}

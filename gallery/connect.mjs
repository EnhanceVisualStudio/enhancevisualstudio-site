// One-time, loopback-only OAuth setup. Never serve this behind Pages.
import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
const dir = path.resolve(
  process.env.EVS_DRIVE_DIR || path.join(os.homedir(), ".evs-drive-private"),
);
const file = path.join(dir, "grant.json");
if (dir.startsWith(path.resolve(new URL("..", import.meta.url).pathname)))
  throw Error("Use a private folder outside the site");
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
fs.chmodSync(dir, 0o700);
const random = () => randomBytes(32).toString("base64url");
const state = random(),
  verifier = random(),
  challenge = createHash("sha256").update(verifier).digest("base64url");
const origin = "http://127.0.0.1:8794",
  redirect_uri = origin + "/callback",
  scope = "https://www.googleapis.com/auth/drive.file";
const owner = "bookenhancevisualstudio@gmail.com";
let creds;
if (fs.existsSync(file)) {
  const prior = JSON.parse(fs.readFileSync(file));
  creds = {
    client_id: prior.DRIVE_CLIENT_ID,
    client_secret: prior.DRIVE_CLIENT_SECRET,
  };
}
const page = (msg) =>
  '<!doctype html><meta charset="utf-8"><title>EVS private connection</title><style>body{background:#0b0b0b;color:white;max-width:580px;margin:9vh auto;padding:20px;font:18px/1.6 system-ui}h1,a{color:#e0bb69}input,button{display:block;padding:14px;width:90%;margin:12px 0}button{background:#e0bb69}</style><h1>Enhance Visual Studio</h1>' +
  msg;
const handler = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'",
  );
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  try {
    if (req.headers.host !== "127.0.0.1:8794") throw Error();
    const url = new URL(req.url, origin);
    if (url.pathname === "/" && req.method === "GET" && !creds) {
      return res.end(
        page(
          '<p>Local setup · private Google Cloud desktop client</p><form method="post" autocomplete="off"><label>Client ID<input name="id" autocomplete="off" required></label><label>Desktop client secret<input type="password" autocomplete="new-password" name="secret" required></label><button>Prepare authorization</button></form>',
        ),
      );
    }
    if (url.pathname === "/" && req.method === "POST" && !creds) {
      if (
        req.headers.origin !== origin ||
        Number(req.headers["content-length"]) > 2000
      )
        throw Error();
      let data = "";
      for await (const chunk of req) {
        data += chunk;
        if (data.length > 2000) throw Error();
      }
      const form = new URLSearchParams(data),
        id = form.get("id")?.trim(),
        secret = form.get("secret")?.trim();
      if (
        !/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id) ||
        !/^GOCSPX-[\w-]{12,}$/.test(secret)
      )
        throw Error();
      creds = { client_id: id, client_secret: secret };
    }
    if (url.pathname === "/" && creds)
      return res.end(
        page(
          "<p>Continue with " +
            owner +
            '. The gallery will request access only to files created or explicitly opened through this app. No billing account is required.</p><a href="/authorize">Connect private Drive</a>',
        ),
      );
    if (url.pathname === "/authorize" && creds) {
      const query = new URLSearchParams({
        client_id: creds.client_id,
        redirect_uri,
        scope,
        state,
        access_type: "offline",
        response_type: "code",
        code_challenge: challenge,
        code_challenge_method: "S256",
        prompt: "consent",
        login_hint: owner,
      });
      return res
        .writeHead(302, {
          Location: "https://accounts.google.com/o/oauth2/v2/auth?" + query,
        })
        .end();
    }
    if (
      url.pathname !== "/callback" ||
      url.searchParams.get("state") !== state ||
      !url.searchParams.has("code")
    )
      return res.writeHead(404).end();
    const token = await (
      await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: new URLSearchParams({
          ...creds,
          code: url.searchParams.get("code"),
          redirect_uri,
          code_verifier: verifier,
          grant_type: "authorization_code",
        }),
      })
    ).json();
    if (!token.refresh_token || token.scope !== scope) throw Error();
    const headers = { Authorization: "Bearer " + token.access_token };
    const base = "https://www.googleapis.com/drive/v3/";
    const about = await (
      await fetch(base + "about?fields=user(emailAddress),storageQuota", {
        headers,
      })
    ).json();
    if (about.user?.emailAddress !== owner || !about.storageQuota?.limit)
      throw Error();
    const name = "Enhance Visual Studio - Private Gallery Files";
    const query = new URLSearchParams({
      q:
        "mimeType='application/vnd.google-apps.folder' and trashed=false and name='" +
        name +
        "' and 'root' in parents",
      fields: "files(id,shared,ownedByMe)",
    });
    const { files } = await (
      await fetch(base + "files?" + query, { headers })
    ).json();
    if (!files || files.length > 1) throw Error();
    const folder =
      files[0] ||
      (await (
        await fetch(base + "files?fields=id,shared,ownedByMe", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            mimeType: "application/vnd.google-apps.folder",
          }),
        })
      ).json());
    if (!folder.id || folder.shared !== false || !folder.ownedByMe)
      throw Error();
    const out = {
      DRIVE_FOLDER: folder.id,
      DRIVE_CLIENT_ID: creds.client_id,
      DRIVE_CLIENT_SECRET: creds.client_secret,
      DRIVE_REFRESH_TOKEN: token.refresh_token,
    };
    const tmp = file + "." + random();
    fs.writeFileSync(tmp, JSON.stringify(out), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
    res.end(
      page(
        "<p>Studio Drive connected. The private gallery folder is ready. You can close this tab.</p>",
      ),
    );
    handler.close();
  } catch {
    res.statusCode = 400;
    res.end(
      page(
        "<p>Connection not completed. Check the studio account and try again.</p>",
      ),
    );
  }
});
handler.listen(8794, "127.0.0.1", () =>
  console.log("Private authorization page at " + origin),
);
setTimeout(() => handler.close(), 1800000).unref();

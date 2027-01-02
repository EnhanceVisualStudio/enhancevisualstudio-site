// All handlers are behind the existing authenticated admin boundary.
export const pending =
  "(SELECT coalesce(sum(CASE WHEN phase='cleanup' THEN oldbytes ELSE bytes END),0) FROM wm_files JOIN wm_jobs USING(job))";
export function style(value, valid) {
  const { enabled, opacity, length, orientation, x, y } = value || {};
  valid(
    typeof enabled === "boolean" &&
      Number.isInteger(opacity) &&
      opacity >= 1 &&
      opacity <= 100 &&
      Number.isInteger(length) &&
      length >= 5 &&
      length <= 60 &&
      ["up", "down", "horizontal"].includes(orientation) &&
      ["left", "center", "right"].includes(x) &&
      ["top", "center", "bottom"].includes(y),
    "Invalid watermark settings",
  );
  return JSON.stringify({ enabled, opacity, length, orientation, x, y });
}
export async function watermark(ctx) {
  const {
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
  } = ctx;
  const action = path.slice("admin/wm/".length);
  const reply = (d) => Response.json(d);
  const job = await one("SELECT * FROM wm_jobs WHERE album=?", a.id);
  if (action === "status") {
    const files = job
      ? await all("SELECT photo,ready FROM wm_files WHERE job=?", job.job)
      : [];
    return reply({ job, files });
  }
  if (action === "source" && req.method === "GET") {
    const p = await photo();
    check(p?.ready, "Missing original", 404);
    await charge(0, 1);
    const file = await store.get(p.id + "/original");
    check(
      file && file.size === JSON.parse(p.sizes)[0],
      "Original missing or size mismatch",
      409,
    );
    return new Response(file.body, {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(file.size),
        "X-Original-SHA256": p.fingerprint,
      },
    });
  }
  if (action === "begin" && post) {
    const next = style(data.style, valid);
    const key = uid();
    const r = await sql(
      "INSERT OR IGNORE INTO wm_jobs SELECT ?,?,?,'building' WHERE NOT EXISTS(SELECT 1 FROM photos WHERE album=? AND ready=0)",
      a.id,
      key,
      next,
      a.id,
    ).run();
    check(
      r.meta.changes === 1,
      "Finish incomplete uploads or resume the existing job.",
      409,
    );
    return reply({ job: key });
  }
  check(
    job && job.job === url.searchParams.get("job"),
    "Refresh the album to resume.",
    409,
  );
  const building = job.phase === "building";
  if (post && action === "discard") {
    await sql(
      "UPDATE wm_jobs SET phase='discard' WHERE job=? AND phase='building'",
      job.job,
    ).run();
    return reply({});
  }
  if (post && action === "clean" && !building) {
    // Process one pair per request to bound Worker subrequests and allow retries.
    const f = await one("SELECT * FROM wm_files WHERE job=? LIMIT 1", job.job);
    if (!f) {
      await sql(
        "DELETE FROM wm_jobs WHERE job=? AND phase!='building'",
        job.job,
      ).run();
      return reply({ done: true });
    }
    const prefix = job.phase === "cleanup" ? f.previous : f.prefix;
    await charge(2, 2);
    await store.delete([prefix + "/thumb", prefix + "/preview"]);
    await sql(
      "DELETE FROM wm_files WHERE job=? AND photo=?",
      job.job,
      f.photo,
    ).run();
    return reply({ done: false });
  }
  check(building, "Finish cleanup first.", 409);
  if (post && action === "commit") {
    const key = job.job;
    // Single D1 transaction: nobody sees a partially regenerated album.
    const [r] = await db.batch([
      sql(
        "UPDATE wm_jobs SET phase='cleanup' WHERE job=? AND phase='building' AND NOT EXISTS(SELECT 1 FROM photos p LEFT JOIN wm_files w ON w.photo=p.id AND w.job=? WHERE p.album=? AND (p.ready=0 OR w.ready IS NOT 1))",
        key,
        key,
        a.id,
      ),
      sql(
        "INSERT OR REPLACE INTO wm_active SELECT photo,prefix FROM wm_files JOIN wm_jobs USING(job) WHERE job=? AND phase='cleanup'",
        key,
      ),
      sql(
        "UPDATE photos SET sizes=w.sizes,bytes=json_extract(w.sizes,'$[0]')+w.bytes FROM wm_files w JOIN wm_jobs j USING(job) WHERE photos.id=w.photo AND j.job=? AND j.phase='cleanup'",
        key,
      ),
      sql(
        "INSERT OR REPLACE INTO wm_settings SELECT album,style FROM wm_jobs WHERE job=? AND phase='cleanup'",
        key,
      ),
      sql(
        "UPDATE albums SET watermark=? WHERE id=? AND EXISTS(SELECT 1 FROM wm_jobs WHERE job=? AND phase='cleanup')",
        +JSON.parse(job.style).enabled,
        a.id,
        key,
      ),
    ]);
    check(
      r.meta.changes === 1,
      "Some previews are incomplete. Resume to retry.",
      409,
    );
    return reply({});
  }
  const p = await photo();
  check(p?.ready);
  const row = () =>
    one("SELECT * FROM wm_files WHERE job=? AND photo=?", job.job, p.id);
  if (post && action === "stage") {
    const sizes = data.sizes,
      old = JSON.parse(p.sizes);
    valid(
      data.hash === p.fingerprint &&
        Array.isArray(sizes) &&
        sizes.length === 2 &&
        sizes.every(
          (n, i) =>
            Number.isSafeInteger(n) && n > 0 && n <= [4000000, 600000][i],
        ),
      "Check original fingerprint and preview sizes",
    );
    const bytes = sizes[0] + sizes[1];
    const room = store.quota ? (await store.quota()).available : cap;
    const encoded = JSON.stringify([old[0], ...sizes]);
    await sql(
      "INSERT OR IGNORE INTO wm_files(job,photo,prefix,previous,sizes,bytes,oldbytes) SELECT ?,?,?,coalesce((SELECT prefix FROM wm_active WHERE photo=?),?),?,?,? WHERE EXISTS(SELECT 1 FROM wm_jobs WHERE job=? AND phase='building') AND (SELECT coalesce(sum(bytes),0) FROM photos)+" +
        pending +
        "+?<=? AND (SELECT coalesce(sum(bytes),0) FROM photos WHERE ready=0)+" +
        pending +
        "+?<=?",
      job.job,
      p.id,
      uid(),
      p.id,
      p.id,
      encoded,
      bytes,
      old[1] + old[2],
      job.job,
      bytes,
      cap,
      bytes,
      room,
    ).run();
    const f = await row();
    check(
      f,
      "Insufficient staging space. Current previews are unchanged.",
      409,
    );
    check(
      f.sizes === encoded,
      "Resume in the original browser or discard and restart.",
      409,
    );
    return reply({ ready: f.ready });
  }
  const f = await row();
  check(f);
  const sizes = JSON.parse(f.sizes);
  if (req.method === "PUT" && action === "upload") {
    const kind = url.searchParams.get("k");
    const n = sizes[kind === "preview" ? 1 : 2];
    check(
      !f.ready &&
        ["preview", "thumb"].includes(kind) &&
        req.headers.get("origin") === url.origin &&
        req.headers.get("content-type") === "image/jpeg" &&
        +req.headers.get("content-length") === n,
    );
    await charge(1, 1);
    const object = f.prefix + "/" + kind;
    if (!(await store.head(object)))
      await store.put(
        object,
        req.body,
        store.quota ? { size: n } : { onlyIf: { etagDoesNotMatch: "*" } },
      );
    return reply({});
  }
  if (post && action === "finish") {
    await charge(0, 2);
    const pair = await Promise.all(
      ["preview", "thumb"].map((k) => store.head(f.prefix + "/" + k)),
    );
    check(
      pair.every((o, i) => o?.size === sizes[i + 1]),
      "Incomplete derivative",
      409,
    );
    await sql(
      "UPDATE wm_files SET ready=1 WHERE job=? AND photo=?",
      job.job,
      p.id,
    ).run();
    return reply({});
  }
  check(false);
}

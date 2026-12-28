import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";

export async function security({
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
  sid,
}) {
  const rpID = url.hostname;
  const key = () => one("SELECT * FROM studio_passkey WHERE slot=1");
  if (path === "admin/security" && !post) {
    return Response.json({
      registered: !!(await key()),
      activity: await all(
        "SELECT time,action FROM studio_activity ORDER BY seq DESC LIMIT 25",
      ),
    });
  }
  check(post);
  const register = path === "admin/register";
  if (path === "admin/remove-passkey") {
    await requireKey();
    await sql("DELETE FROM studio_passkey WHERE slot=1").run();
    await sql("DELETE FROM admin_sessions WHERE id<>?", sid).run();
    await record("Passkey removed");
    return Response.json({ ok: true });
  }
  check(register || path === "passkey");
  await limit("passkey:" + ip, 16);
  const purpose = register ? "register:" + sid : "login";
  if (data.begin === true) {
    if (register) await requireKey();
    const options = register
      ? await generateRegistrationOptions({
          rpName: "Enhance Visual Studio",
          rpID,
          userName: "EVS administrator",
          attestationType: "none",
          supportedAlgorithmIDs: [-7, -257],
          authenticatorSelection: {
            residentKey: "required",
            userVerification: "required",
          },
        })
      : await generateAuthenticationOptions({
          rpID,
          userVerification: "required",
        });
    const id = crypto.randomUUID();
    await sql("DELETE FROM studio_challenges WHERE expires<=?", now()).run();
    await sql(
      "INSERT INTO studio_challenges VALUES(?,?,?,?)",
      id,
      purpose,
      options.challenge,
      now() + 120,
    ).run();
    return Response.json({ options, id });
  }
  check(typeof data.id === "string" && data.response);
  const row = await one(
    "DELETE FROM studio_challenges WHERE id=? AND purpose=? AND expires>? RETURNING challenge",
    data.id,
    purpose,
    now(),
  );
  check(row, "Expired or used request. Please try again.");
  const expected = {
    response: data.response,
    expectedOrigin: url.origin,
    expectedRPID: rpID,
    expectedChallenge: row.challenge,
    requireUserVerification: true,
  };
  if (register) {
    const result = await verifyRegistrationResponse(expected).catch(() => null);
    check(result?.verified, "Passkey registration failed.");
    const c = result.registrationInfo.credential;
    const saved = await sql(
      "INSERT OR IGNORE INTO studio_passkey VALUES(1,?,?,?)",
      c.id,
      btoa(String.fromCharCode(...c.publicKey)),
      c.counter,
    ).run();
    check(
      saved.meta.changes === 1,
      "Remove the existing passkey before adding another.",
    );
    await record("Passkey added");
    return Response.json({ ok: true });
  }
  const stored = await key();
  check(stored && stored.credential === data.response.id);
  const result = await verifyAuthenticationResponse({
    ...expected,
    credential: {
      id: stored.credential,
      publicKey: Uint8Array.from(atob(stored.pub), (c) => c.charCodeAt(0)),
      counter: stored.counter,
    },
  }).catch(() => null);
  check(result?.verified, "Passkey verification failed.");
  const changed = await sql(
    "UPDATE studio_passkey SET counter=? WHERE slot=1 AND credential=? AND counter=?",
    result.authenticationInfo.newCounter,
    stored.credential,
    stored.counter,
  ).run();
  check(changed.meta.changes === 1);
  return openSession("Passkey sign-in");
}

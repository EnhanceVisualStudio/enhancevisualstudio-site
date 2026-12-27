import assert from "node:assert/strict";
import { confirmReceipt } from "../worker/confirmations.mjs";
const ref = "EVS-1234ABCD-ABCD";
const env = {
  MAIL_REFRESH_TOKEN: "mock",
  MAIL_CLIENT_ID: "test",
  INQUIRY_LIMITER: { limit: async () => ({ success: true }) },
};
let sent = [];
const http = async (url, init) => {
  if (url === "https://oauth2.googleapis.com/token")
    return Response.json({
      access_token: "mock",
      scope: "https://www.googleapis.com/auth/gmail.send",
      expires_in: 3600,
    });
  assert.equal(
    url,
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
  );
  const raw = Buffer.from(JSON.parse(init.body).raw, "base64url").toString();
  const [headers, body] = raw.split("\r\n\r\n");
  assert(headers.includes("To: <test@example.com>"));
  assert(headers.includes("Reply-To: hello@enhancevisualstudio.com"));
  assert(headers.includes(ref));
  const text = Buffer.from(body, "base64").toString();
  assert(text.includes(ref) && !text.includes("private note"));
  sent.push(text);
  return Response.json({ id: "mock" });
};
const data = {
  kind: "contact",
  email: "test@example.com",
  message: "private note",
};
await confirmReceipt(env, data, ref, http);
await confirmReceipt(env, { ...data, service: "studio-rental" }, ref, http);
await confirmReceipt(env, { ...data, kind: "booking" }, ref, http);
await confirmReceipt(env, { ...data, kind: "collective" }, ref, http);
await confirmReceipt({ ...env, STUDIO_PREVIEW: "true" }, data, ref, http);
assert.equal(sent.length, 3);
assert.match(sent[1], /does not hold studio time/);
assert.match(sent[2], /does not reserve a date/);
await assert.rejects(
  confirmReceipt(
    env,
    { ...data, email: "a@example.com\r\nBcc: b@example.com" },
    ref,
    http,
  ),
);
await assert.rejects(
  confirmReceipt(
    { ...env, INQUIRY_LIMITER: { limit: async () => ({ success: false }) } },
    data,
    ref,
    http,
  ),
);
await assert.rejects(
  confirmReceipt(
    env,
    data,
    ref,
    async () => new Response(null, { status: 503 }),
  ),
);

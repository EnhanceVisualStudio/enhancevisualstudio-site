// Only studio-written copy and the server-generated reference enter the receipt.
const sender = "bookenhancevisualstudio@gmail.com";
const scope = "https://www.googleapis.com/auth/gmail.send";
const encode = (text) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)));
let cached;

export async function confirmReceipt(
  env,
  { kind, email, service },
  reference,
  http = fetch,
) {
  if (
    !["contact", "booking"].includes(kind) ||
    env.STUDIO_PREVIEW === "true" ||
    !env.MAIL_REFRESH_TOKEN
  )
    return;
  const booking = kind === "booking";
  const topic = booking
    ? "photography booking request"
    : service === "studio-rental"
      ? "photo studio rental inquiry"
      : "inquiry";
  const text = [
    "Thank you for contacting Enhance Visual Studio.",
    "We received your " + topic + ". Your reference is " + reference + ".",
    booking
      ? "Your request does not reserve a date or confirm an appointment. We’ll review your session details and reply by email to discuss availability and next steps."
      : service === "studio-rental"
        ? "This inquiry does not hold studio time or confirm a reservation. We’ll reply by email to discuss your rental."
        : "We’ll review your message and reply by email.",
    "To add details, reply to this email and keep the reference in the subject line.",
    "Enhance Visual Studio\r\nOakland, California\r\nPose. Click. Enhance",
  ].join("\r\n\r\n");
  return sendReceipt(env,email,reference,"We received your "+topic,text,http);
}

export async function sendReceipt(env,email,reference,subject,text,http=fetch) {
  if (env.STUDIO_PREVIEW === "true" || !env.MAIL_REFRESH_TOKEN || /[\r\n]/.test(subject+reference)) throw Error("Invalid configuration");
  if (
    !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(
      email,
    ) ||
    /[\r\n]/.test(email) ||
    !/^EVS-R-[A-F0-9-]{36}$/.test(reference) && !/^EVS-[A-F0-9]{8}-[A-F0-9]{4}$/.test(reference)
  )
    throw Error("Invalid receipt");
  const recipient = email.toLowerCase().replace(/^([^@+]+)\+[^@]*@/, "$1@");
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(recipient),
  );
  if (
    !(
      await env.INQUIRY_LIMITER.limit({
        key: "receipt:" + btoa(String.fromCharCode(...new Uint8Array(hash))),
      })
    ).success
  )
    throw Error("Receipt limit");
  if (
    !cached ||
    cached.until <= Date.now() ||
    cached.client !== env.MAIL_CLIENT_ID
  ) {
    const r = await http("https://oauth2.googleapis.com/token", {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
      body: new URLSearchParams({
        client_id: env.MAIL_CLIENT_ID,
        client_secret: env.MAIL_CLIENT_SECRET,
        refresh_token: env.MAIL_REFRESH_TOKEN,
        grant_type: "refresh_token",
      }),
    });
    if (!r.ok) throw Error("Authorization failed");
    const grant = await r.json();
    if (!grant.access_token || grant.scope !== scope)
      throw Error("Unexpected authorization");
    cached = {
      client: env.MAIL_CLIENT_ID,
      token: grant.access_token,
      until: Date.now() + Math.max(0, Number(grant.expires_in) - 120) * 1000,
    };
  }
  const message = [
    "From: Enhance Visual Studio <" + sender + ">",
    "To: <" + email + ">",
    "Reply-To: hello@enhancevisualstudio.com",
    "Subject: " + subject + " | " + reference,
    "Auto-Submitted: auto-replied",
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    encode(text)
      .match(/.{1,76}/g)
      .join("\r\n"),
  ].join("\r\n");
  const raw = encode(message)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  const result = await http(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(7000),
      headers: {
        Authorization: "Bearer " + cached.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
    },
  );
  if (!result.ok || !(await result.json()).id) {
    cached = null;
    throw Error("Receipt failed");
  }
}

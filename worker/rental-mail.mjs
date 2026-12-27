import { sendReceipt } from "./confirmations.mjs";
import { timeLabel } from "../assets/studio-schedule.mjs";

// Claim one job per invocation. The lease also covers interrupted Workers.
export async function deliverRental(env, http = fetch, target = null) {
  if (env.STUDIO_PREVIEW === "true" || !env.MAIL_REFRESH_TOKEN) return;
  const db = env.STUDIO_DB.withSession("first-primary");
  const job = await db.prepare(`UPDATE rental_mail SET attempts=attempts+1,
    due=CASE WHEN attempts<4 THEN unixepoch()+300*(1<<attempts) ELSE unixepoch()+120 END
    WHERE rowid=(SELECT rowid FROM rental_mail WHERE due<=unixepoch() AND attempts<5 AND (? IS NULL OR reservation_id=?) ORDER BY due LIMIT 1)
    RETURNING reservation_id,phase,attempts`).bind(target,target).first();
  if (!job) return;
  const {reservation_id:id, phase, attempts} = job;
  const row = await db.prepare(`SELECT day,start_minute,duration,amount_cents,
    json_extract(request_json,'$.email') AS email FROM studio_reservations
    WHERE id=? AND status=? AND payment_method='majority'`).bind(id,phase).first();
  if (!row) return;
  const paid = phase === "confirmed";
  if (paid && !env.RENTAL_ARRIVAL_ADDRESS?.trim()) {
    console.error("Missing rental arrival configuration");
    return;
  }
  const amount = "$"+(row.amount_cents/100).toFixed(2)+" USD";
  const text = [
    paid ? "Your studio rental is confirmed. We verified your full payment of "+amount+"."
      : "Your studio time is on hold pending payment verification. Full payment upfront: "+amount+".",
    "Reservation: "+id,
    row.day+" · "+timeLabel(row.start_minute)+" – "+timeLabel(row.start_minute+row.duration)+" Pacific time · Oakland, California",
    paid ? "Studio address: "+env.RENTAL_ARRIVAL_ADDRESS.trim()+"\r\nPlease keep these arrival details private. Reply to this email with any questions."
      : "Already paid? Please don’t pay again. Wait for our confirmation email.\r\n\r\nOtherwise, send "+amount+" through MAJORITY only to Raheim Romario D. Include your reservation reference if possible.\r\nhttps://pay.majority.com/pay/raheimruls\r\n\r\nOpening the link or sending a transfer does not confirm your rental. We’ll email you after we verify receipt.",
    "Enhance Visual Studio\r\nPose. Click. Enhance"
  ].join("\r\n\r\n");
  try {
    await sendReceipt(env,row.email,id,paid?"Studio rental confirmed":"Studio rental payment instructions",text,http);
  } catch {
    console.error("Rental mail failed",phase,attempts);
    return;
  }
  await db.prepare("UPDATE rental_mail SET due=NULL,sent_at=unixepoch() WHERE reservation_id=? AND phase=? AND attempts=?")
    .bind(id,phase,attempts).run();
}

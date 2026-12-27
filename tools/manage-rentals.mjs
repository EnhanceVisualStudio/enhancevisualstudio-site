// Owner-only local tool. Uses Wrangler's authenticated D1 session.
// No admin operations or account credentials are exposed to website visitors.
import {execFileSync} from "node:child_process";
import {createInterface} from "node:readline/promises";
import {fileURLToPath} from "node:url";
import {timeLabel} from "../assets/studio-schedule.mjs";

const target = process.argv[2];
if (!["production","preview"].includes(target)) throw Error("Choose preview or production.");
const database = "evs-studio-rentals"+(target==="preview"?"-preview":"");
const config = fileURLToPath(new URL("../worker/wrangler.toml",import.meta.url));
const remote = execFileSync("git",["remote","get-url","origin"],{cwd:fileURLToPath(new URL("../",import.meta.url)),encoding:"utf8"}).trim();
if (remote !== "https://github.com/EnhanceVisualStudio/enhancevisualstudio-site.git") throw Error("Check repository identity.");
function query(sql) {
  const args = ["d1","execute",database,"--config",config,"--remote","--env",target==="preview"?"preview":"","--json","--command",sql];
  const output = process.env.EVS_WRANGLER_JS ?
    execFileSync(process.execPath,[process.env.EVS_WRANGLER_JS,...args]) : execFileSync("wrangler",args);
  const [response]=JSON.parse(output);
  if(!response.success) throw Error("Check Cloudflare access.");
  return response.results;
}
if(target==="production"){
  const failed=query("SELECT reservation_id,phase FROM rental_mail JOIN studio_reservations ON id=reservation_id WHERE phase=status AND attempts>=5 AND sent_at IS NULL AND (due IS NULL OR due<=unixepoch()) ORDER BY created_at DESC LIMIT 20");
  for(const item of failed) console.warn("Check Gmail Sent before following up manually:",item.reservation_id,item.phase);
}
const rows=query("SELECT id,day,start_minute,duration,amount_cents,notified_at FROM studio_reservations WHERE status='pending' ORDER BY day,start_minute LIMIT 100");
console.log(database,rows.length,"pending");
for(const [i,r] of rows.entries()){
  console.log(i+1,r.id,r.day,timeLabel(r.start_minute),"Pacific",r.duration/60,"hours","$"+r.amount_cents/100,r.notified_at?"":"(notification unverified)");
}
if(rows.length){
  const ui=createInterface({input:process.stdin,output:process.stdout});
  try {
    const r=rows[Number(await ui.question("Choose row number or press Return to exit > "))-1];
    if(!r) process.exitCode=0;
    else {
      if(!/^EVS-R-[A-F0-9-]{36}$/.test(r.id)||!Number.isSafeInteger(r.amount_cents)) throw Error("Invalid reservation.");
      console.log(r.id,r.day,timeLabel(r.start_minute),"Pacific");
      const expected="RECEIVED "+r.amount_cents/100;
      const answer=(await ui.question("After checking MAJORITY, type "+expected+" to confirm full receipt, CANCEL UNPAID to release an unpaid hold, or Return to exit > ")).trim();
      const status=answer===expected?"confirmed":answer==="CANCEL UNPAID"?"cancelled":null;
      if(status){
        const changed=query("UPDATE studio_reservations SET status='"+status+"' WHERE status='pending' AND id='"+r.id+"' AND amount_cents="+r.amount_cents+" RETURNING id,status,json_extract(request_json,'$.email') AS email");
        console.log(changed.length?(target==="preview"?"Preview saved. No email sent.":status==="confirmed"?"Payment verified. Confirmation with private arrival details queued for "+changed[0].email:"Unpaid hold cancelled."):"Nothing changed. Check the current reservation.");
      }
    }
  } finally {ui.close()}
}

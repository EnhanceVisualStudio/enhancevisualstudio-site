import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { handleStudio } from "../worker/studio-rental.mjs";
import { studio, toUTC, availableStarts, slotKeys, rentalAmount, pacificDate, addDays } from "../assets/studio-schedule.mjs";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(await readFile(new URL("../worker/studio-schema.sql", import.meta.url), "utf8"));
function statement(sql, args = []) {
  return {
    sql, args,
    bind(...values) { return statement(sql, values); },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { return sqlite.prepare(sql).run(...args); },
  };
}
import { deliverRental } from "../worker/rental-mail.mjs";
const env={STUDIO_DB:{withSession:()=>({prepare:statement})},MAIL_CLIENT_ID:"mock",MAIL_REFRESH_TOKEN:"mock",INQUIRY_LIMITER:{limit:async()=>({success:true})}};
const address="123 Example Road, Suite 42";
env.RENTAL_ARRIVAL_ADDRESS=address;
const sent=[];
let fail=true;
const http=async(url,opts)=>{
 if(url.includes("oauth2")) return Response.json({access_token:"mock",scope:"https://www.googleapis.com/auth/gmail.send",expires_in:3600});
 if(fail){fail=false;return new Response(null,{status:503})}
 const raw=Buffer.from(JSON.parse(opts.body).raw,"base64url").toString();
 assert(raw.includes("To: <test@example.org>"));
 sent.push(Buffer.from(raw.split("\r\n\r\n")[1],"base64").toString());
 return Response.json({id:"mock"});
};
const run=()=>deliverRental(env,http);
const add=()=>{
 const id="EVS-R-"+crypto.randomUUID().toUpperCase();
 sqlite.prepare("INSERT INTO studio_reservations VALUES(?,?,?,'2027-02-01',600,150,12500,'majority','pending',1,NULL)").run(id,id,'{"email":"test@example.org"}');
 sqlite.prepare("UPDATE studio_reservations SET notified_at=1 WHERE id=?").run(id);
 return id;
};
add();
sqlite.exec(await readFile(new URL("../worker/rental-mail.sql",import.meta.url),"utf8"));
await run();
assert(fail);
const ref=add();
await run();
assert(!fail);
sqlite.exec("UPDATE rental_mail SET due=0");
await Promise.all([run(),run()]);
assert.equal(sent.length,1);
assert(!sent[0].includes(address));
for(const value of [ref,"$125.00 USD","Raheim Romario D.","https://pay.majority.com/pay/raheimruls","Pacific"]) assert(sent[0].includes(value));
sqlite.prepare("UPDATE studio_reservations SET status='confirmed' WHERE id=?").run(ref);
delete env.RENTAL_ARRIVAL_ADDRESS;
await run();
assert.equal(sent.length,1);
env.RENTAL_ARRIVAL_ADDRESS=address;
sqlite.exec("UPDATE rental_mail SET due=0 WHERE phase='confirmed'");
await run();
await run();
assert(sent[1].includes(address));
assert.match(sent[1],/verified your full payment of \$125.00/);
assert(!sent[1].includes("https:"));
sqlite.prepare("UPDATE studio_reservations SET status='cancelled' WHERE id=?").run(add());
await run();
assert.equal(sent.length,2);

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

// Dashboard integration against SQLite and a simulated session service.
import {rentalAdmin} from "../worker/rental-admin.mjs";
const origin="https://www.enhancevisualstudio.com";
const dashboard={STUDIO_DB:env.STUDIO_DB,ADMIN_AUTH:{fetch:async(url,{headers})=>Response.json({hosted:headers.cookie==="evsa=valid"})}};
async function manage(body,expected=200,cookie="evsa=valid",source=origin){
 const data=body&&JSON.stringify(body);
 const response=await rentalAdmin(new Request(origin+"/api/gallery/admin/rentals",{
 method:data?"POST":"GET",headers:{cookie,origin:source,"content-length":String(data?.length||0),"content-type":"application/json"},body:data
 }),dashboard,{waitUntil(){}});
 assert.equal(response.status,expected);
 return response.json();
}
const hold=add(), confirm={id:hold,cents:12500,action:"confirm"};
await manage(null,401,"");
await manage(confirm,401,"evsa=expired");
await manage(confirm,403,"evsa=valid","https://example.org");
await manage({...confirm,cents:1},409);
await manage({...confirm,action:"resend",sentAt:null},409);
assert((await manage()).rows.some(r=>r.id===hold));
await manage(confirm);
await manage(confirm,409);
await manage({...confirm,action:"cancel"},409);
await manage({...confirm,action:"resend",sentAt:null},409);
await run();
assert(sent.at(-1).includes(address));
sqlite.exec("UPDATE rental_mail SET sent_at=1 WHERE phase='confirmed'");
const resend={...confirm,action:"resend",sentAt:1};
await manage(resend);
await manage(resend,409);
await run();
assert.equal(sent.length,4);
const unpaid=add();
sqlite.prepare("INSERT INTO studio_slots VALUES ('example','2027-02-01',600,?,NULL)").run(unpaid);
await manage({...confirm,id:unpaid,action:"cancel"});
assert.equal(sqlite.prepare("SELECT count(*) n FROM studio_slots").get().n,0);
await manage({...confirm,id:unpaid},409);
await run();
assert.equal(sent.length,4);
sqlite.prepare("UPDATE rental_mail SET attempts=5,sent_at=NULL,due=unixepoch()+120 WHERE reservation_id=? AND phase='confirmed'").run(hold);
await manage({...resend,sentAt:null},409);
sqlite.prepare("UPDATE rental_mail SET due=1 WHERE reservation_id=? AND phase='confirmed'").run(hold);
await run();
assert.equal(sent.length,4);
await manage({...resend,sentAt:null});
await run();
assert.equal(sent.length,5);

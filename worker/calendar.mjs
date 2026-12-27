import {studio, toUTC} from "../assets/studio-schedule.mjs";

const calendar = "bookenhancevisualstudio@gmail.com";
const tokenURL = "https://oauth2.googleapis.com/token";
const scope = "https://www.googleapis.com/auth/calendar.events.freebusy";
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/, "");
const utf8 = value => new TextEncoder().encode(value);
const part = value => encode(utf8(JSON.stringify(value)));
let cached;

async function accessToken(secret, requested=scope) {
  const {client_email, private_key, private_key_id} = JSON.parse(secret);
  if (!client_email.endsWith(".iam.gserviceaccount.com") || !private_key_id) throw Error();
  const now = Math.floor(Date.now()/1000);
  if (cached?.key === private_key_id+requested && cached.until > now + 90) return cached.token;
  const body = part({alg:"RS256", typ:"JWT", kid:private_key_id}) + "." +
    part({iss:client_email, aud:tokenURL, scope:requested, iat:now, exp:now+1800});
  const der = atob(private_key.replace(/-----[^-]+-----|\s/g,""));
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(der,c=>c.charCodeAt(0)),
    {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const signature = await crypto.subtle.sign(key.algorithm.name,key,utf8(body));
  const assertion = body+"."+encode(new Uint8Array(signature));
  const response = await fetch(tokenURL,{method:"POST",redirect:"manual",signal:AbortSignal.timeout(4500),
    body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});
  if (!response.ok) throw Error();
  const result = await response.json();
  if (!result.access_token || result.token_type !== "Bearer") throw Error();
  cached = {key:private_key_id+requested,token:result.access_token,until:now+Math.min(1800,Number(result.expires_in))};
  return result.access_token;
}

// Extend the Google query on both sides, including outside opening hours.
// D1 already reserves cleanup after each rental. Apply the Google buffer
// directly to each candidate rental, without rounding busy periods to slots.
export async function calendarStarts(day,duration,starts,env) {
  const token = await accessToken(env.GOOGLE_CALENDAR_SERVICE_ACCOUNT);
  const instant = minute => toUTC(day,minute)*1000;
  const from = instant(studio.openMinute-studio.bufferMinutes);
  const to = instant(studio.closeMinute+studio.bufferMinutes);
  const response = await fetch("https://www.googleapis.com/calendar/v3/freeBusy",{
    method:"POST", redirect:"manual", signal:AbortSignal.timeout(5500),
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:JSON.stringify({timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),
      timeZone:studio.timeZone,items:[{id:calendar}]})
  });
  if (!response.ok) { cached = undefined; throw Error(); }
  const result = await response.json();
  const entry = result.calendars?.[calendar];
  if (result.error || result.kind !== "calendar#freeBusy" || Date.parse(result.timeMin)!==from ||
      Date.parse(result.timeMax)!==to || !entry || entry.errors?.length || !Array.isArray(entry.busy)) throw Error();
  const busy = entry.busy.map(({start,end})=>{
    if (![start,end].every(s=>typeof s==="string" && /T.*(Z|[+-]\d\d:\d\d)$/.test(s))) throw Error();
    const a = Date.parse(start), b = Date.parse(end);
    if (!(a < b)) throw Error();
    return [a,b];
  });
  return starts.filter(start=>{
    const first = instant(start-studio.bufferMinutes);
    const last = instant(start+duration+studio.bufferMinutes);
    return !busy.some(([a,b])=>a<last && b>first);
  });
}

// Only the dedicated secondary calendar can receive EVS session events.
export async function syncPhoto(env,row){
 const calendarId=env.PHOTO_CALENDAR_ID;
 if(!/^[a-z0-9]+@group\.calendar\.google\.com$/.test(calendarId))throw Error("Sessions calendar unavailable");
 const token=await accessToken(env.GOOGLE_CALENDAR_SERVICE_ACCOUNT,"https://www.googleapis.com/auth/calendar.events");
 const base="https://www.googleapis.com/calendar/v3/calendars/"+encodeURIComponent(calendarId)+"/events";
 const id="evs"+row.id.slice(4).replaceAll("-","").toLowerCase();
 const request=(method,path,data,etag)=>fetch(base+path+"?sendUpdates=none",{
 method,signal:AbortSignal.timeout(6000),redirect:"manual",
 headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",...(etag?{"If-Match":etag}:{})},
 body:data?JSON.stringify(data):undefined
 });
 const stamp=m=>({dateTime:new Date(toUTC(row.day,m)*1000).toISOString(),timeZone:studio.timeZone});
 const entry={summary:"Photography session · "+row.id,visibility:"private",transparency:"opaque",
 start:stamp(row.start),end:stamp(row.start+row.minutes),extendedProperties:{private:{evs:row.id,revision:String(row.revision)}}};
 const path="/"+id;
 const current=await request("GET",path);
 const cancel=row.action==="cancel";
 if(current.status===404||current.status===410){
 if(cancel)return;
 if(!(await request("POST","",{id,...entry})).ok)throw Error();
 return;
 }
 if(!current.ok)throw Error();
 const event=await current.json();
 if(cancel&&event.status==="cancelled")return;
 if(!event.etag||event.extendedProperties?.private?.evs!==row.id)throw Error();
 if(!cancel&&event.extendedProperties.private.revision===String(row.revision))return;
 const result=await request(cancel?"DELETE":"PATCH",path,cancel?undefined:entry,event.etag);
 if(!result.ok)throw Error();
}

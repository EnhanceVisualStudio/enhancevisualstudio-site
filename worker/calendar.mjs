import {studio, toUTC} from "../assets/studio-schedule.mjs";

const calendar = "bookenhancevisualstudio@gmail.com";
const tokenURL = "https://oauth2.googleapis.com/token";
const scope = "https://www.googleapis.com/auth/calendar.events.freebusy";
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/, "");
const utf8 = value => new TextEncoder().encode(value);
const part = value => encode(utf8(JSON.stringify(value)));
let cached;

async function accessToken(secret) {
  const {client_email, private_key, private_key_id} = JSON.parse(secret);
  if (!client_email.endsWith(".iam.gserviceaccount.com") || !private_key_id) throw Error();
  const now = Math.floor(Date.now()/1000);
  if (cached?.key === private_key_id && cached.until > now + 90) return cached.token;
  const body = part({alg:"RS256", typ:"JWT", kid:private_key_id}) + "." +
    part({iss:client_email, aud:tokenURL, scope, iat:now, exp:now+1800});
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
  cached = {key:private_key_id,token:result.access_token,until:now+Math.min(1800,Number(result.expires_in))};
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

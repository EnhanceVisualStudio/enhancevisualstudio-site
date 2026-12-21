import {studio, validDate, pacificDate, toUTC, slotKeys} from "../assets/studio-schedule.mjs";
import {durationFor, clockValue} from "../assets/photo-schedule.mjs";
import {calendarStarts} from "./calendar.mjs";

const unavailable = "We couldn’t check availability. Please retry or leave the dates blank for a flexible inquiry.";
const validDay = day => validDate(day) && day >= pacificDate();
async function schedule(env,day,duration) {
  const db = env.STUDIO_DB.withSession("first-primary");
  const {results} = await db.prepare("SELECT slot FROM studio_slots WHERE day = ?").bind(day).all();
  const occupied = new Set(results.map(row=>row.slot));
  const choices = [];
  for(let start=studio.openMinute; start+duration<=studio.closeMinute; start+=studio.stepMinutes){
    if(toUTC(day,start)*1000>Date.now()) choices.push(start);
  }
  const free = choices.filter(start=>!slotKeys(day,start,duration).some(key=>occupied.has(key)));
  const starts = await calendarStarts(day,duration,free,env);
  return {day,duration,choices,starts};
}

export async function photographyTimes(request,env) {
  const url = new URL(request.url);
  const reply = (status,body)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  if (request.method!=="GET") return reply(405,{error:"Use GET."});
  if (!(env.ALLOWED_ORIGINS||"").split(",").includes(url.origin)) return reply(403,{error:"Invalid site."});
  const day=url.searchParams.get("date");
  const duration=durationFor(url.searchParams.get("package"),url.searchParams.get("minutes"));
  if (!validDay(day)||!duration) return reply(400,{error:"Choose a valid date and session length."});
  try {
    const limit=await env.INQUIRY_LIMITER.limit({key:"photo-times:"+(request.headers.get("CF-Connecting-IP")||"unknown")});
    if (!limit.success) return reply(429,{error:"Please wait a minute before checking more dates."});
    return reply(200,await schedule(env,day,duration));
  } catch { return reply(503,{error:unavailable}); }
}

export async function checkPhotoRequest(data,env) {
  if (data.kind!=="booking") return;
  const dates=[[data.preferredDate,data.time],[data.alternateDate,data.alternateTime]];
  if (dates.some(([day,time])=>!day && time)) return [400,"Select a date for each requested time."];
  if (dates.some(([day,time])=>day && !time)) return [400,"Choose a start time for each date."];
  if (!dates.some(([day])=>day)) return;
  const duration=durationFor(data.package,data.sessionMinutes);
  if (!duration) return [400,"Choose a session length."];
  try {
    const available=await Promise.all(dates.map(async ([day,time])=>{
      if (!day) return true;
      const {starts}=await schedule(env,day,duration);
      return starts.some(start=>clockValue(start)===time);
    }));
    if (available.includes(false)) return [409,"Availability changed. Please check your preferred and alternate times again."];
    data.sessionMinutes=String(duration);
  } catch { return [503,unavailable]; }
}

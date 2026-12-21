import {studio} from "./studio-schedule.mjs";

// For packages with a time range, check enough space for the full package.
export const sessionMinutes = Object.freeze({essential:45, signature:90, "creative-campaign":180});
export function durationFor(key, requested) {
  if (Object.hasOwn(sessionMinutes,key)) return sessionMinutes[key];
  const minutes = Number(requested);
  if (key !== "custom" || !Number.isInteger(minutes) || minutes < 30 ||
      minutes > studio.closeMinute-studio.openMinute || minutes%30) return null;
  return minutes;
}

export function clockValue(minute) {
  return [Math.floor(minute/60),minute%60].map(n=>String(n).padStart(2,"0")).join(":");
}

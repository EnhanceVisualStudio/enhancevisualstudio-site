// Shared rules for the rental calendar and the server. Prices are in cents.
export const studio = Object.freeze({
  hourlyRate: 5000, minimumMinutes: 120, stepMinutes: 30,
  openMinute: 480, closeMinute: 1200, bufferMinutes: 30,
  advanceDays: 90, timeZone: "America/Los_Angeles",
});

export function pacificDate(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: studio.timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function validDate(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value = new Date(date + "T12:00:00Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

export function addDays(date, days) {
  const value = new Date(date + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// Studio hours avoid the ambiguous/missing 1–3 a.m. DST transition times.
export function toUTC(date, minute) {
  const wall = Date.parse(date + "T00:00:00Z") + minute * 60000;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: studio.timeZone, timeZoneName: "longOffset",
  });
  let result = wall;
  for (let i = 0; i < 2; i++) {
    const offset = formatter.formatToParts(new Date(result)).find(p => p.type === "timeZoneName").value;
    const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(offset);
    const minutes = match ? (Number(match[2]) * 60 + Number(match[3])) * (match[1] === "+" ? 1 : -1) : 0;
    result = wall - minutes * 60000;
  }
  return Math.floor(result / 1000);
}

export function timeLabel(minute) {
  const hour = Math.floor(minute / 60);
  return `${hour % 12 || 12}:${String(minute % 60).padStart(2, "0")} ${hour < 12 ? "a.m." : "p.m."}`;
}

export function rentalAmount(duration) {
  if (!Number.isInteger(duration) || duration < studio.minimumMinutes ||
      duration > studio.closeMinute - studio.openMinute || duration % studio.stepMinutes) {
    throw new Error("Choose at least two hours, in 30-minute increments.");
  }
  return duration / 60 * studio.hourlyRate;
}

export function slotKeys(date, start, duration) {
  const end = Math.min(studio.closeMinute, start + duration + studio.bufferMinutes);
  const keys = [];
  for (let minute = start; minute < end; minute += studio.stepMinutes) keys.push(`${date}/${minute}`);
  return keys;
}

export function availableStarts(date, duration, occupied = [], now = Date.now()) {
  rentalAmount(duration);
  const busy = new Set(occupied);
  const result = [];
  for (let start = studio.openMinute; start + duration <= studio.closeMinute; start += studio.stepMinutes) {
    if (toUTC(date, start) * 1000 <= now) continue;
    if (slotKeys(date, start, duration).some(key => busy.has(key))) continue;
    result.push(start);
  }
  return result;
}

import { studio, addDays, pacificDate, rentalAmount, timeLabel } from "./studio-schedule.mjs";

const form = document.querySelector("#rental-form");
if (location.hostname.endsWith(".pages.dev") || location.hostname === "127.0.0.1") {
  const banner = document.createElement("p");
  banner.className = "wrap payment-instructions";
  banner.textContent = "Rental preview only · Use sample details. No real bookings or payments.";
  document.querySelector("main").prepend(banner);
}
const date = form.elements.date;
const duration = form.elements.duration;
const times = document.querySelector("#rental-times");
const availableStatus = document.querySelector("#availability-status");
const status = document.querySelector("#rental-status");
const submit = form.querySelector("[type=submit]");
const refresh = document.querySelector("#refresh-times");
const money = cents => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
const dateLabel = day => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"));
let start = null;
let availableController;
let latestCheck = 0;
let sending = false;
let uncertain = false;
let requestId = crypto.randomUUID();
let pendingData;

date.min = pacificDate();
date.max = addDays(date.min, studio.advanceDays);
date.value = addDays(date.min, 1);
duration.replaceChildren();
for (let minutes = studio.minimumMinutes; minutes <= studio.closeMinute - studio.openMinute; minutes += studio.stepMinutes) {
  const option = new Option(`${minutes / 60} hours · ${money(rentalAmount(minutes))}`, String(minutes));
  duration.add(option);
}

function summary() {
  document.querySelector("#summary-date").textContent = date.value ? dateLabel(date.value) : "Select a date";
  document.querySelector("#summary-duration").textContent = Number(duration.value) / 60 + " hours";
  document.querySelector("#summary-time").textContent = start === null ? "Choose a start time" : timeLabel(start) + " – " + timeLabel(start + Number(duration.value));
  document.querySelector("#summary-total").textContent = money(rentalAmount(Number(duration.value)));
  submit.disabled = sending || start === null;
}

async function readJSON(response) {
  const result = await response.json();
  if (!response.ok || result.ok !== true) throw Error(typeof result.error === "string" ? result.error : "Please email hello@enhancevisualstudio.com for help.");
  return result;
}

async function checkTimes() {
  if (sending || uncertain) return;
  const sequence = ++latestCheck;
  availableController?.abort();
  start = null;
  times.replaceChildren();
  summary();
  refresh.hidden = true;
  delete availableStatus.dataset.state;
  if (!date.value || !date.checkValidity()) {
    availableStatus.textContent = "Choose a valid date within the next 90 days.";
    return;
  }
  availableStatus.textContent = "Checking studio availability…";
  const controller = availableController = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const query = new URLSearchParams({ date: date.value, duration: duration.value });
    const response = await fetch("/api/studio/availability?" + query, { headers: { Accept: "application/json" }, credentials: "omit", cache: "no-store", signal: controller.signal });
    const result = await readJSON(response);
    if (sequence !== latestCheck) return;
    if (!Array.isArray(result.starts) || result.date !== date.value || result.duration !== Number(duration.value) ||
        result.amount !== rentalAmount(Number(duration.value)) || result.starts.some(value => !Number.isInteger(value) || value < studio.openMinute || value + Number(duration.value) > studio.closeMinute || value % studio.stepMinutes)) {
      throw Error("Availability could not be confirmed. Please try again or email the studio.");
    }
    availableStatus.textContent = result.starts.length ? "Choose a start time below. Your rental must end by 8 p.m." : "No times fit this rental on that date. Try another date or a shorter duration.";
    for (const minute of result.starts) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = timeLabel(minute);
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => {
        if (sending || uncertain) return;
        start = minute;
        for (const other of times.children) other.setAttribute("aria-pressed", String(other === button));
        summary();
      });
      times.append(button);
    }
    refresh.hidden = false;
  } catch (error) {
    if (sequence !== latestCheck) return;
    availableStatus.dataset.state = "error";
    availableStatus.textContent = error.name === "AbortError" ? "Availability took too long to load. Try again or email hello@enhancevisualstudio.com." :
      error instanceof TypeError || error instanceof SyntaxError ? "Online availability is temporarily unavailable. Email hello@enhancevisualstudio.com." : error.message;
    refresh.hidden = false;
  } finally { clearTimeout(timer); }
}

function showReservation(result) {
  if (typeof result.reference !== "string" || !/^EVS-R-[A-F\d-]+$/.test(result.reference) ||
      !["pending", "confirmed"].includes(result.status) || result.payment?.method !== "majority" || result.payment.recipient !== "Raheim Romario D." ||
      result.date !== pendingData.date || result.start !== pendingData.start || result.duration !== pendingData.duration ||
      result.amount !== rentalAmount(pendingData.duration) || typeof result.message !== "string") throw Error("Reservation details could not be confirmed. Please email the studio before sending payment.");
  const section = document.querySelector("#rental-result");
  document.querySelector("#reservation-message").textContent = result.message;
  if (result.status === "confirmed") section.querySelector(".eyebrow").textContent = "Reservation confirmed";
  const details = document.querySelector("#reservation-details");
  details.replaceChildren();
  for (const [label, value] of [
    ["Reference", result.reference], ["Date", dateLabel(result.date)],
    ["Pacific time", timeLabel(result.start) + " – " + timeLabel(result.start + result.duration)],
    ["Rental total", money(result.amount)], ["Payment", result.payment.label],
  ]) {
    const row = document.createElement("div");
    const dt = document.createElement("dt"); dt.textContent = label;
    const dd = document.createElement("dd"); dd.textContent = value;
    row.append(dt, dd); details.append(row);
  }
  document.querySelector("#payment-title").textContent = result.payment.label + " instructions";
  document.querySelector("#payment-instructions").textContent = result.payment.instructions;
  document.querySelector("#payment-recipient").textContent = result.payment.recipient ? "Recipient: " + result.payment.recipient : "";
  const link = document.querySelector("#payment-link");
  if (result.status === "confirmed") {
    section.querySelector(".payment-instructions").hidden = true;
    section.querySelector(".field-note").hidden = true;
  } else if (result.payment.url === "https://pay.majority.com/pay/raheimruls") {
    link.href = result.payment.url;
    link.hidden = false;
    link.textContent = "Open MAJORITY · " + money(result.amount) + " ↗";
  }
  document.querySelector("#email-reference").href = "mailto:hello@enhancevisualstudio.com?subject=" + encodeURIComponent("Studio rental " + result.reference);
  document.querySelector(".rental-layout").hidden = true;
  section.hidden = false;
  section.focus();
}

date.addEventListener("change", checkTimes);
duration.addEventListener("change", checkTimes);
refresh.addEventListener("click", checkTimes);

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (sending || start === null || !form.reportValidity()) return;
  const data = uncertain && pendingData ? pendingData : Object.fromEntries(new FormData(form));
  data.start = start;
  data.duration = Number(data.duration);
  data.requestId = requestId;
  pendingData = data;
  sending = true;
  const controls = [...form.querySelectorAll("input, select, textarea, button")];
  controls.forEach(control => control.disabled = true);
  refresh.disabled = true;
  delete status.dataset.state;
  status.textContent = "Reserving your studio time…";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch("/api/studio/reservations", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(data), credentials: "omit", signal: controller.signal });
    const result = await readJSON(response);
    showReservation(result);
    status.textContent = "Reservation received.";
  } catch (error) {
    status.dataset.state = "error";
    status.textContent = error.name === "AbortError" || error instanceof SyntaxError || error instanceof TypeError ?
      "Your reservation could not be confirmed. It may have been received. Do not send payment. Retry with the same details or email hello@enhancevisualstudio.com before starting again." : error.message;
    // Keep the same request ID and exact details after an uncertain result.
    // The server can safely return the existing reservation on a retry.
    uncertain = error.name === "AbortError" || error instanceof SyntaxError || error instanceof TypeError || /may be held|temporarily unavailable|could not be confirmed/i.test(error.message);
    if (/just reserved/.test(error.message)) {
      uncertain = false;
      requestId = crypto.randomUUID();
      sending = false;
      await checkTimes();
    }
  } finally {
    clearTimeout(timer);
    sending = false;
    controls.forEach(control => control.disabled = uncertain && control !== submit);
    refresh.disabled = uncertain;
    summary();
  }
});

summary();
checkTimes();

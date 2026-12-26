// Dates and clock times for a trip. A moment is a number of minutes since midnight
// on the trip's first day, in local time (Uzbekistan has one time zone and no DST).
export const DAY_MIN = 24 * 60;
const DAY_MS = 86400000;
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (number) => String(number).padStart(2, "0");

export const addDays = (date, days) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
export const weekday = (date) => WEEKDAYS[new Date(date).getUTCDay()];

/** "09:50" as minutes since midnight. */
export function minutes(clock) {
  const [hours, mins] = clock.split(":").map(Number);
  return hours * 60 + mins;
}

/** A moment as "HH:MM" on its own day. */
export function clock(moment) {
  const inDay = ((moment % DAY_MIN) + DAY_MIN) % DAY_MIN;
  return `${pad(Math.floor(inDay / 60))}:${pad(inDay % 60)}`;
}

export const dayOf = (moment) => Math.floor(moment / DAY_MIN);

/** "2 h 10 min" */
export function duration(mins) {
  const hours = Math.floor(mins / 60);
  return [hours && `${hours} h`, mins % 60 && `${mins % 60} min`].filter(Boolean).join(" ") || "0 min";
}

/** "16 Mar" */
export function shortDate(date) {
  const day = new Date(date);
  return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;
}

/** "16-18 Mar", or "30 Mar-2 Apr" across months. */
export function dateRange(from, to) {
  if (from === to) return shortDate(from);
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))}-${shortDate(to)}` : `${shortDate(from)}-${shortDate(to)}`;
}

/** "Tue, 16 Mar 2027" */
export function longDate(date) {
  const name = weekday(date);
  return `${name[0].toUpperCase()}${name.slice(1)}, ${shortDate(date)} ${date.slice(0, 4)}`;
}

/** The visitor's own date, not the UTC one. */
export const localToday = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

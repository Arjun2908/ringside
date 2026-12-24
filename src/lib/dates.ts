/** Day strings are always local calendar days, "YYYY-MM-DD". All math is done in UTC to stay DST-proof. */
export type Day = string;

export function toDay(d: Date): Day {
  return d.toISOString().slice(0, 10);
}
export function dayToDate(day: Day): Date {
  return new Date(`${day}T00:00:00Z`);
}
export function addDays(day: Day, n: number): Day {
  const d = dayToDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
}
export function diffDays(a: Day, b: Day): number {
  return Math.round((dayToDate(a).getTime() - dayToDate(b).getTime()) / 86400000);
}
export function dayRange(start: Day, end: Day): Day[] {
  const out: Day[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}
/** 0 = Monday … 6 = Sunday */
export function weekday(day: Day): number {
  return (dayToDate(day).getUTCDay() + 6) % 7;
}
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Today's calendar day for someone whose clock is `offsetMin` minutes ahead of UTC. */
export function todayFor(offsetMin: number, now = new Date()): Day {
  return toDay(new Date(now.getTime() + offsetMin * 60000));
}

/** "2026-12-23T23:41:07-05:00" → wall-clock parts, read straight from the string (no zone conversion). */
export function parseLocal(ts: string): { day: Day; minute: number; offsetMin: number } | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(ts);
  if (!m) return null;
  let offsetMin = 0;
  if (m[5] && m[5] !== "Z") {
    const sign = m[5][0] === "-" ? -1 : 1;
    const digits = m[5].slice(1).replace(":", "");
    offsetMin = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4)));
  }
  return { day: m[1], minute: Number(m[2]) * 60 + Number(m[3]) + Number(m[4] ?? 0) / 60, offsetMin };
}

/** Minutes from local midnight of `day` to the wall-clock time in `ts` (negative = evening before). */
export function minutesFromDay(ts: string, day: Day): number | null {
  const p = parseLocal(ts);
  if (!p) return null;
  return diffDays(p.day, day) * 1440 + p.minute;
}

export const WEEKDAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const LONG_MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "Thursday, December 24" */
export function fmtDayLong(day: Day): string {
  const d = dayToDate(day);
  return `${WEEKDAYS_LONG[weekday(day)]}, ${LONG_MONTH[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function fmtDay(day: Day, opts: { year?: boolean; weekday?: boolean } = {}): string {
  const d = dayToDate(day);
  const base = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  const wd = opts.weekday ? `${WEEKDAYS[weekday(day)]} ` : "";
  return `${wd}${base}${opts.year ? `, ${d.getUTCFullYear()}` : ""}`;
}

/** 1385 → "11:05 pm"; handles negatives and >1440 by wrapping. */
export function fmtClock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm} ${h < 12 ? "am" : "pm"}`;
}

export function fmtDuration(min: number, opts: { signed?: boolean } = {}): string {
  const sign = min < 0 ? "−" : opts.signed ? "+" : "";
  const a = Math.round(Math.abs(min));
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `${sign}${h > 0 ? `${h}h ` : ""}${h > 0 ? String(m).padStart(2, "0") : m}m`;
}

/** Current minute of the day (0–1439) on a clock `offsetMin` minutes ahead of UTC. */
export function minuteOfDay(offsetMin: number, now = new Date()): number {
  return (((now.getTime() / 60000 + offsetMin) % 1440) + 1440) % 1440;
}

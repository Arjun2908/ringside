import { addDays, dayRange, weekday, type Day } from "../dates";
import type { MetricKey } from "../metrics";
import type { DayRow } from "../store";

/** A gap-free run of days. Days with no data are null so index math (lags, windows) stays honest. */
export type Series = {
  days: Day[];
  rows: (DayRow | null)[];
  col: (key: MetricKey) => (number | null)[];
  index: (day: Day) => number;
  /** Index of the most recent day that has a value for this metric, or -1. */
  last: (key: MetricKey) => number;
};

export function makeSeries(rows: DayRow[], from?: Day, to?: Day): Series {
  const first = from ?? rows[0]?.day;
  const last = to ?? rows[rows.length - 1]?.day;
  const days = first && last && first <= last ? dayRange(first, last) : [];
  const by = new Map(rows.map((r) => [r.day, r]));
  const filled = days.map((d) => by.get(d) ?? null);
  const pos = new Map(days.map((d, i) => [d, i]));
  const cache = new Map<MetricKey, (number | null)[]>();
  const col = (key: MetricKey) => {
    let c = cache.get(key);
    if (!c) {
      c = filled.map((r) => {
        const v = r?.[key];
        return typeof v === "number" && Number.isFinite(v) ? v : null;
      });
      cache.set(key, c);
    }
    return c;
  };
  return {
    days,
    rows: filled,
    col,
    index: (d) => pos.get(d) ?? -1,
    last: (key) => {
      const c = col(key);
      for (let i = c.length - 1; i >= 0; i--) if (c[i] != null) return i;
      return -1;
    },
  };
}

export function sliceSeries(s: Series, from: Day, to: Day): Series {
  return makeSeries(s.rows.filter((r): r is DayRow => r != null && r.day >= from && r.day <= to), from < s.days[0] ? s.days[0] : from, to > s.days[s.days.length - 1] ? s.days[s.days.length - 1] : to);
}

export const isWeekendWake = (day: Day) => weekday(day) >= 5; // woke up on Sat or Sun
export { addDays };

import { addDays, weekday, type Day } from "./dates";

export type Bucketed = { labels: Day[]; unit: "day" | "week" | "month"; group: (values: (number | null)[], how?: "mean" | "sum") => (number | null)[] };

/**
 * Keep charts readable over long spans: past `maxBars` days, fold into weeks (starting Monday),
 * and past that into months. Returns the bucket start days and a function to fold any column the same way.
 */
export function bucket(days: Day[], maxBars = 100): Bucketed {
  const unit: Bucketed["unit"] = days.length <= maxBars ? "day" : days.length / 7 <= maxBars ? "week" : "month";
  if (unit === "day") return { labels: days, unit, group: (v) => v };
  const keyOf = (d: Day) => (unit === "week" ? addDays(d, -weekday(d)) : `${d.slice(0, 7)}-01`);
  const keys: Day[] = [];
  const idx: number[] = [];
  days.forEach((d) => {
    const k = keyOf(d);
    if (keys[keys.length - 1] !== k) keys.push(k);
    idx.push(keys.length - 1);
  });
  return {
    labels: keys,
    unit,
    group: (values, how = "mean") => {
      const sum = new Array<number>(keys.length).fill(0);
      const n = new Array<number>(keys.length).fill(0);
      values.forEach((v, i) => {
        if (v == null) return;
        sum[idx[i]] += v;
        n[idx[i]]++;
      });
      return sum.map((s, i) => (n[i] ? (how === "sum" ? s : s / n[i]) : null));
    },
  };
}

export const unitNote = (unit: Bucketed["unit"]) => (unit === "day" ? "" : unit === "week" ? "Weekly averages." : "Monthly averages.");

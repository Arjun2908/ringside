import { fmtClock, fmtDuration } from "./dates";
import { fmtMetric, fmtTick, type MetricKey, type Units } from "./metrics";

/** A serializable description of how to print a number, so server pages can tell client charts. */
export type Fmt =
  | { kind: "metric"; key: MetricKey; units?: Units }
  | { kind: "number"; digits?: number; suffix?: string; signed?: boolean }
  | { kind: "duration" }
  | { kind: "clock" }
  | { kind: "pct"; digits?: number };

export const metricFmt = (key: MetricKey, units: Units = "us"): Fmt => ({ kind: "metric", key, units });

export function fmtValue(f: Fmt, v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "–";
  switch (f.kind) {
    case "metric":
      return fmtMetric(f.key, v, f.units);
    case "duration":
      return fmtDuration(v);
    case "clock":
      return fmtClock(v);
    case "pct":
      return `${(v * 100).toFixed(f.digits ?? 0)}%`;
    case "number": {
      const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: f.digits ?? 0, maximumFractionDigits: f.digits ?? 0 });
      const zero = Number(s.replace(/,/g, "")) === 0; // never print "−0.00"
      return `${zero ? "" : v < 0 ? "−" : f.signed && v > 0 ? "+" : ""}${s}${f.suffix ?? ""}`;
    }
  }
}

export function fmtAxis(f: Fmt, v: number): string {
  switch (f.kind) {
    case "metric":
      return fmtTick(f.key, v, f.units);
    case "duration": {
      const a = Math.abs(v);
      return `${v < 0 ? "−" : ""}${a >= 60 ? `${Math.floor(a / 60)}h${a % 60 ? ` ${Math.round(a % 60)}m` : ""}` : `${Math.round(a)}m`}`;
    }
    case "clock":
      return fmtClock(v).replace(":00", "");
    case "pct":
      return `${(v * 100).toFixed(0)}%`;
    case "number":
      return `${Math.abs(v) >= 10000 ? `${(v / 1000).toFixed(0)}K` : f.digits != null ? v.toFixed(f.digits) : Number.isInteger(v) ? v.toLocaleString("en-US") : v.toFixed(1)}${f.digits != null && f.suffix === "×" ? "×" : ""}`.replace("-", "−");
  }
}

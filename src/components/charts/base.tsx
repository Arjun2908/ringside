"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { scaleLinear, type ScaleLinear } from "d3-scale";
import { METRIC } from "@/lib/metrics";
import type { Fmt } from "@/lib/fmt";

/** Measured width of a container. 0 until mounted, so charts render once at the right size. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => setWidth(Math.round(entries[0].contentRect.width)));
    ro.observe(el);
    setWidth(Math.round(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

/** Whether the dark theme is showing. Follows the saved theme, and the system when that is "auto". */
export function useDark(): boolean {
  const [dark, setDark] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const read = () => {
      const t = document.documentElement.dataset.theme;
      setDark(t === "light" ? false : t === "auto" ? !mq.matches : true);
    };
    read();
    mq.addEventListener("change", read);
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mq.removeEventListener("change", read);
      mo.disconnect();
    };
  }, []);
  return dark;
}

export type Tip = { x: number; y: number; content: ReactNode } | null;

/** Tooltip positioned inside its (relative) container, flipped to stay on screen. */
export function TipBox({ tip, width }: { tip: Tip; width: number }) {
  if (!tip) return null;
  const right = tip.x > width * 0.58;
  return (
    <div className="chart-tip" role="status" style={{ top: Math.max(0, tip.y), ...(right ? { right: Math.max(0, width - tip.x + 12) } : { left: tip.x + 12 }) }}>
      {tip.content}
    </div>
  );
}

export function TipRow({ color, label, value, line }: { color?: string; label: string; value: string; line?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {color ? <span aria-hidden style={{ background: color, width: line ? 10 : 8, height: line ? 2 : 8, borderRadius: line ? 1 : 2, flex: "none" }} /> : null}
      <strong className="num font-semibold">{value}</strong>
      <span className="text-ink-2">{label}</span>
    </div>
  );
}

export type LegendItem = { name: string; color: string; shape?: "line" | "rect" | "dot" };

export function Legend({ items }: { items: LegendItem[] }) {
  if (items.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-label="Legend">
      {items.map((it) => (
        <li key={it.name} className="flex items-center gap-1.5">
          <span aria-hidden style={{ background: it.color, width: it.shape === "line" ? 12 : 9, height: it.shape === "line" ? 2 : 9, borderRadius: it.shape === "dot" ? 9 : 2 }} />
          {it.name}
        </li>
      ))}
    </ul>
  );
}

export type TableData = { columns: string[]; rows: (string | number)[][] };

/**
 * Title, optional legend, the plot, and a "Table" switch.
 * The table is the accessible twin of every chart: same values, no color or hover needed.
 */
export function ChartFrame({
  title,
  note,
  legend,
  table,
  children,
  footer,
}: {
  title?: string;
  note?: ReactNode;
  legend?: LegendItem[];
  table?: TableData;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <figure className="min-w-0">
      {(title || table || (legend && legend.length > 1)) && (
        <figcaption className={title || note || (legend && legend.length > 1) ? "mb-2.5 flex items-start justify-between gap-3" : "chart-lift"}>
          <div className="min-w-0">
            {title ? <div className="font-semibold leading-snug">{title}</div> : null}
            {note ? <div className="text-sm leading-snug text-ink-2">{note}</div> : null}
            {legend && !showTable ? (
              <div className={title || note ? "mt-2" : "pt-1"}>
                <Legend items={legend} />
              </div>
            ) : null}
          </div>
          {table ? (
            <button type="button" className="icon-btn shrink-0" aria-pressed={showTable} aria-label={showTable ? "Show the chart" : "Show the numbers as a table"} title={showTable ? "Chart" : "Table"} onClick={() => setShowTable((s) => !s)}>
              {showTable ? (
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M2 12l3.5-4 3 2.5L14 4" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                  <path d="M2.5 4h11M2.5 8h11M2.5 12h11M6 4v8" />
                </svg>
              )}
            </button>
          ) : null}
        </figcaption>
      )}
      {showTable && table ? (
        <div className="max-h-80 overflow-auto">
          <table className="data">
            <thead>
              <tr>
                {table.columns.map((c, i) => (
                  <th key={c} className={i ? "r" : ""}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} className={j ? "r" : ""}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
      {footer ? <div className="mt-2 text-sm text-ink-2">{footer}</div> : null}
    </figure>
  );
}

/** Evenly spaced x-axis day labels that never collide: picks a step from the available width. */
export function dayTicks(days: string[], width: number, minGap = 64): number[] {
  if (!days.length) return [];
  const max = Math.max(2, Math.floor(width / minGap));
  const step = Math.max(1, Math.ceil(days.length / max));
  const out: number[] = [];
  for (let i = days.length - 1; i >= 0; i -= step) out.unshift(i);
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortDay(day: string, withYear = false): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}${withYear ? ` ’${String(y).slice(2)}` : ""}`;
}
export function longDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${wd}, ${MONTHS[m - 1]} ${d}, ${y}`;
}

/** Mid gray ↔ pole interpolation in sRGB, for sequential and diverging cells. */
export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * Math.max(0, Math.min(1, t))));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export const RAMP = {
  light: { seq: ["#dbe9fb", "#9dc8f7", "#519ced", "#2370cd", "#0e3d7e"], neg: "#c5302f", pos: "#1b64be", mid: "#e9ecf2", empty: "#eef0f5" },
  dark: { seq: ["#1a2740", "#1f4fa3", "#338ced", "#7fb6f5", "#d9eafe"], neg: "#eb6263", pos: "#338ced", mid: "#222a3c", empty: "#1a2132" },
};

/** t in 0..1 → color along a 5-stop single-hue ramp. */
export function seqColor(stops: string[], t: number): string {
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i], stops[i + 1], x - i);
}
/** t in -1..1 → diverging color with a neutral midpoint. */
export function divColor(r: { neg: string; pos: string; mid: string }, t: number): string {
  return t >= 0 ? mix(r.mid, r.pos, t) : mix(r.mid, r.neg, -t);
}

const isTime = (f: Fmt) => f.kind === "duration" || f.kind === "clock" || (f.kind === "metric" && (METRIC[f.key].unit === "min" || METRIC[f.key].unit === "clock"));

/**
 * A y-scale with round ticks. Minutes get clock-friendly steps (15, 30, 60, 120…)
 * instead of decimal ones, so an axis reads 6h / 8h rather than 6h 40m / 8h 20m.
 */
export function niceScale(fmt: Fmt, lo: number, hi: number, count = 4): { scale: ScaleLinear<number, number>; ticks: number[] } {
  if (!(hi > lo)) hi = lo + 1;
  if (isTime(fmt)) {
    const span = hi - lo;
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 480, 720].find((s) => span / s <= count + 0.5) ?? 1440;
    const d0 = Math.floor(lo / step) * step;
    const d1 = Math.ceil(hi / step) * step;
    const ticks: number[] = [];
    for (let t = d0; t <= d1 + 1e-9; t += step) ticks.push(t);
    return { scale: scaleLinear().domain([d0, d1]), ticks };
  }
  const scale = scaleLinear().domain([lo, hi]).nice(count);
  return { scale, ticks: scale.ticks(count) };
}

/** Text over data: a halo in the surface color keeps reference labels readable where they cross a mark. */
export const HALO = { paintOrder: "stroke", stroke: "var(--plane)", strokeWidth: 5, strokeLinejoin: "round" } as const;

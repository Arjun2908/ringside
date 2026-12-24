"use client";

import { useMemo, useState } from "react";
import { scaleLinear } from "d3-scale";
import { fmtClock, fmtDuration } from "@/lib/dates";
import { ChartFrame, TipBox, TipRow, dayTicks, longDay, shortDay, useWidth, type TableData, type Tip } from "./base";

export type RangeSeries = { name: string; color: string; start: (number | null)[]; end: (number | null)[] };

/** Floating bars from bedtime to wake time, one per night. Earlier is higher, like reading a clock down the evening. */
export function RangeChart({ days, series, title, note, height = 240, footer }: { days: string[]; series: RangeSeries[]; title?: string; note?: React.ReactNode; height?: number; footer?: React.ReactNode }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = days.length;

  const { y, ticks } = useMemo(() => {
    const all: number[] = [];
    for (const s of series) for (const v of [...s.start, ...s.end]) if (v != null) all.push(v);
    const lo = Math.floor((all.length ? Math.min(...all) : -60) / 60) * 60 - 30;
    const hi = Math.ceil((all.length ? Math.max(...all) : 480) / 60) * 60 + 30;
    const step = hi - lo > 720 ? 180 : 120;
    const t: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) t.push(v);
    return { y: scaleLinear().domain([lo, hi]), ticks: t };
  }, [series]);

  const m = { l: 50, r: 8, t: 8, b: 24 };
  const iw = Math.max(10, width - m.l - m.r);
  const ih = height - m.t - m.b;
  y.range([m.t, m.t + ih]);
  const band = iw / Math.max(1, n);
  const k = series.length;
  const bw = Math.max(1, Math.min(k > 1 ? 9 : 14, (band - (band > 5 ? 2 : 0)) / k));
  const cx = (i: number, j: number) => m.l + band * (i + 0.5) + (j - (k - 1) / 2) * (bw + (k > 1 && bw > 2 ? 1 : 0));
  const spanYears = n > 0 && days[0].slice(0, 4) !== days[n - 1].slice(0, 4);
  const xt = dayTicks(days, iw, spanYears ? 82 : 62);

  const table: TableData = {
    columns: ["Night ending", ...series.flatMap((s) => [`${s.name} bed`, `${s.name} wake`])],
    rows: days
      .map((d, i) => [shortDay(d, true), ...series.flatMap((s) => [s.start[i] == null ? "–" : fmtClock(s.start[i]!), s.end[i] == null ? "–" : fmtClock(s.end[i]!)])])
      .reverse()
      .slice(0, 400),
  };

  const tip: Tip =
    hover != null && width
      ? {
          x: m.l + band * (hover + 0.5),
          y: m.t,
          content: (
            <>
              <div className="mb-1 text-ink-2">Night ending {longDay(days[hover])}</div>
              {series.map((s) =>
                s.start[hover] != null && s.end[hover] != null ? (
                  <TipRow key={s.name} color={s.color} label={`${s.name} · ${fmtDuration(s.end[hover]! - s.start[hover]!)} in bed`} value={`${fmtClock(s.start[hover]!)} – ${fmtClock(s.end[hover]!)}`} />
                ) : (
                  <TipRow key={s.name} color={s.color} label={s.name} value="–" />
                ),
              )}
            </>
          ),
        }
      : null;
  const pick = (clientX: number, rect: DOMRect) => setHover(Math.max(0, Math.min(n - 1, Math.floor((clientX - rect.left - m.l) / band))));

  return (
    <ChartFrame title={title} note={note} legend={k > 1 ? series.map((s) => ({ name: s.name, color: s.color, shape: "rect" as const })) : undefined} table={table} footer={footer}>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${title ?? "Bedtime and wake time"}. Use the Table button for values.`}
            tabIndex={0}
            style={{ touchAction: "pan-y", display: "block" }}
            onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setHover(null)}
            onBlur={() => setHover(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1));
              if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
            }}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--axis)" : "var(--grid)"} strokeWidth={1} />
                <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--ink-2)" className="num">
                  {fmtClock(t).replace(":00", "")}
                </text>
              </g>
            ))}
            {xt.map((i) => (
              <text key={i} x={m.l + band * (i + 0.5)} y={height - 6} textAnchor={i === n - 1 ? "end" : "middle"} fontSize={11} fill="var(--ink-2)">
                {shortDay(days[i], spanYears)}
              </text>
            ))}
            {series.map((s, j) => (
              <g key={s.name} fill={s.color}>
                {days.map((_, i) => {
                  const a = s.start[i], b = s.end[i];
                  if (a == null || b == null) return null;
                  const r = Math.min(4, bw / 2);
                  return <rect key={i} x={cx(i, j) - bw / 2} y={y(a)} width={bw} height={Math.max(1, y(b) - y(a))} rx={r} opacity={hover != null && hover !== i ? 0.5 : 1} />;
                })}
              </g>
            ))}
          </svg>
        )}
        <TipBox tip={tip} width={width} />
      </div>
    </ChartFrame>
  );
}

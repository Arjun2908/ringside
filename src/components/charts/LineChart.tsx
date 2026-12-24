"use client";

import { useId, useMemo, useState } from "react";
import { area as d3area, line as d3line, curveLinear, curveMonotoneX, curveStepAfter } from "d3-shape";
import { fmtAxis, fmtValue, type Fmt } from "@/lib/fmt";
import { ChartFrame, HALO, TipBox, TipRow, dayTicks, longDay, niceScale, shortDay, useWidth, type LegendItem, type TableData, type Tip } from "./base";

export type LineSeries = {
  name: string;
  color: string;
  values: (number | null)[];
  /** "dots" = raw daily values as faint points; "line" = 2px line; "area" = line over a light wash. */
  kind?: "line" | "dots" | "area";
  /** Leave out of the legend and tooltip (pure context). */
  quiet?: boolean;
  /** Draw straight through missing days. For metrics that only update every few days. */
  connect?: boolean;
  /** Hold each value until the next one (for levels that change in steps). */
  step?: boolean;
};

export type LineChartProps = {
  days: string[];
  /** Category names for the x-axis when the points are not calendar days (hours, months). Same length as `days`. */
  labels?: string[];
  /** Shorter text for the axis when `labels` are long (the tooltip still shows the full label). */
  xTicks?: string[];
  series: LineSeries[];
  fmt: Fmt;
  title?: string;
  note?: React.ReactNode;
  height?: number;
  /** Shaded range, typically your normal range (baseline ± 1 SD). */
  band?: { lo: (number | null)[]; hi: (number | null)[]; label: string };
  refs?: { y: number; label: string }[];
  /** Vertical annotations: a change point, the start of an experiment. */
  marks?: { index: number; label: string }[];
  domain?: [number | null, number | null];
  footer?: React.ReactNode;
  hideTable?: boolean;
};

export function LineChart({ days, labels, xTicks, series, fmt, title, note, height = 220, band, refs = [], marks = [], domain, footer, hideTable }: LineChartProps) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  const lineCount = series.filter((s) => s.kind !== "dots").length;

  const { yTicks, y } = useMemo(() => {
    const all: number[] = [];
    for (const s of series) for (const v of s.values) if (v != null) all.push(v);
    if (band) for (const v of [...band.lo, ...band.hi]) if (v != null) all.push(v);
    for (const r of refs) all.push(r.y);
    let lo = all.length ? Math.min(...all) : 0;
    let hi = all.length ? Math.max(...all) : 1;
    if (lo === hi) {
      lo -= 1;
      hi += 1;
    }
    const pad = (hi - lo) * 0.08;
    const d0 = domain?.[0] ?? lo - pad;
    const d1 = domain?.[1] ?? hi + pad;
    const ns = niceScale(fmt, d0, d1, 4);
    return { yTicks: ns.ticks, y: ns.scale };
  }, [series, band, refs, domain, fmt]);

  const tickLabels = yTicks.map((t) => fmtAxis(fmt, t));
  const m = { l: Math.max(30, Math.max(...tickLabels.map((t) => t.length)) * 6.4 + 10), r: 10, t: 10, b: 24 };
  const iw = Math.max(10, width - m.l - m.r);
  const ih = height - m.t - m.b;
  y.range([m.t + ih, m.t]);
  const x = (i: number) => m.l + (days.length <= 1 ? iw / 2 : (i / (days.length - 1)) * iw);
  const spanYears = !labels && days.length > 0 && days[0].slice(0, 4) !== days[days.length - 1].slice(0, 4);
  const xt = dayTicks(days, iw, xTicks ? 58 : labels ? 44 : spanYears ? 82 : 62);
  // Categories (weekdays, months, hours) are separate things, not a continuum: straight segments and visible points.
  const categorical = Boolean(labels) && days.length <= 14;
  const tickText = (i: number) => (xTicks ? xTicks[i] : labels ? labels[i] : shortDay(days[i], spanYears));
  const fullText = (i: number) => (labels ? labels[i] : longDay(days[i]));

  const legend: LegendItem[] = series.filter((s) => !s.quiet).map((s) => ({ name: s.name, color: s.color, shape: s.kind === "dots" ? "dot" : "line" }));
  if (band) legend.push({ name: band.label, color: "var(--muted)", shape: "rect" });

  const table: TableData | undefined = hideTable
    ? undefined
    : {
        columns: [labels ? "" : "Day", ...series.filter((s) => !s.quiet).map((s) => s.name)],
        rows: days
          .map((d, i) => [labels ? labels[i] : shortDay(d, true), ...series.filter((s) => !s.quiet).map((s) => fmtValue(fmt, s.values[i]))])
          .slice(-400),
      };
  if (table && !labels) table.rows.reverse();

  const onMove = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left;
    const i = Math.round(((px - m.l) / iw) * (days.length - 1));
    setHover(Math.max(0, Math.min(days.length - 1, i)));
  };

  const tip: Tip =
    hover != null && width
      ? {
          x: x(hover),
          y: m.t,
          content: (
            <>
              <div className="mb-1 text-ink-2">{fullText(hover)}</div>
              {series
                .filter((s) => !s.quiet)
                .map((s) => (
                  <TipRow key={s.name} color={s.color} line={s.kind !== "dots"} label={s.name} value={fmtValue(fmt, s.values[hover])} />
                ))}
              {band && band.lo[hover] != null ? <TipRow color="var(--muted)" label={band.label} value={`${fmtValue(fmt, band.lo[hover])} – ${fmtValue(fmt, band.hi[hover])}`} /> : null}
            </>
          ),
        }
      : null;

  return (
    <ChartFrame title={title} note={note} legend={legend} table={table} footer={footer}>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${title ?? "Line chart"}. ${days.length} days. Use the Table button for values.`}
            tabIndex={0}
            style={{ touchAction: "pan-y", display: "block" }}
            onPointerMove={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setHover(null)}
            onBlur={() => setHover(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? days.length - 1) - 1));
              if (e.key === "ArrowRight") setHover((h) => Math.min(days.length - 1, (h ?? days.length - 2) + 1));
              if (e.key === "Escape") setHover(null);
            }}
          >
            {yTicks.map((t, i) => (
              <g key={t}>
                <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} strokeDasharray="2 6" />
                <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--ink-3)" className="num">
                  {tickLabels[i]}
                </text>
              </g>
            ))}
            {xt.map((i) => (
              <text key={i} x={x(i)} y={height - 6} textAnchor={i === days.length - 1 ? "end" : "middle"} fontSize={10.5} fill="var(--ink-3)">
                {tickText(i)}
              </text>
            ))}
            {band && (
              <path
                d={
                  d3area<number>()
                    .defined((i) => band.lo[i] != null && band.hi[i] != null)
                    .x((i) => x(i))
                    .y0((i) => y(band.lo[i]!))
                    .y1((i) => y(band.hi[i]!))(days.map((_, i) => i)) ?? undefined
                }
                fill="var(--ink)"
                opacity={0.07}
              />
            )}
            {refs.map((r) => (
              <g key={r.label}>
                <line x1={m.l} x2={m.l + iw} y1={y(r.y)} y2={y(r.y)} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" />
                <text x={m.l + iw} y={y(r.y) - 5} textAnchor="end" fontSize={11} fill="var(--ink-2)" {...HALO}>
                  {r.label} {fmtValue(fmt, r.y)}
                </text>
              </g>
            ))}
            {marks.map((mk) => (
              <g key={mk.label + mk.index}>
                <line x1={x(mk.index)} x2={x(mk.index)} y1={m.t} y2={m.t + ih} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" />
                <text x={x(mk.index) + (mk.index > days.length * 0.7 ? -6 : 6)} y={m.t + 10} textAnchor={mk.index > days.length * 0.7 ? "end" : "start"} fontSize={11} fill="var(--ink-2)">
                  {mk.label}
                </text>
              </g>
            ))}
            {series.map((s, si) => {
              const idx = days.map((_, i) => i).filter((i) => !s.connect || s.values[i] != null);
              if (s.kind === "dots") {
                const r = days.length > 200 ? 1.25 : 1.9;
                return (
                  <g key={s.name} fill={s.color} opacity={0.3} className="fade-in">
                    {idx.map((i) => (s.values[i] != null ? <circle key={i} cx={x(i)} cy={y(s.values[i]!)} r={r} /> : null))}
                  </g>
                );
              }
              const gen = d3line<number>()
                .defined((i) => s.values[i] != null)
                .x((i) => x(i))
                .y((i) => y(s.values[i]!))
                .curve(s.step ? curveStepAfter : labels ? curveLinear : curveMonotoneX);
              // A lone line gets a soft wash underneath; several lines stay bare so they do not muddy each other.
              const wash = s.kind === "area" || (lineCount === 1 && !s.step && !categorical);
              let lastI = -1;
              for (let k = idx.length - 1; k >= 0; k--) if (s.values[idx[k]] != null) { lastI = idx[k]; break; }
              return (
                <g key={s.name}>
                  {wash && (
                    <>
                      <defs>
                        <linearGradient id={`${uid}-${si}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor={s.color} stopOpacity={0.34} />
                          <stop offset="0.6" stopColor={s.color} stopOpacity={0.07} />
                          <stop offset="1" stopColor={s.color} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <path
                        className="fade-in"
                        d={
                          d3area<number>()
                            .defined((i) => s.values[i] != null)
                            .x((i) => x(i))
                            .y0(m.t + ih)
                            .y1((i) => y(s.values[i]!))
                            .curve(s.step ? curveStepAfter : labels ? curveLinear : curveMonotoneX)(idx) ?? undefined
                        }
                        fill={`url(#${uid}-${si})`}
                      />
                    </>
                  )}
                  {!s.quiet && lineCount <= 3 ? <path className="glow fade-in" d={gen(idx) ?? undefined} fill="none" stroke={s.color} strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" /> : null}
                  <path className="draw" pathLength={1} style={{ ["--len" as string]: 1 }} d={gen(idx) ?? undefined} fill="none" stroke={s.color} strokeWidth={s.quiet ? 1.75 : 2.5} strokeLinejoin="round" strokeLinecap="round" />
                  {categorical && idx.map((i) => (s.values[i] != null ? <circle key={i} cx={x(i)} cy={y(s.values[i]!)} r={4} fill={s.color} stroke="var(--plane)" strokeWidth={2} /> : null))}
                  {!categorical && lineCount <= 2 && lastI >= 0 && hover == null && (
                    <g className="fade-in" style={{ animationDelay: "0.9s" }}>
                      <circle cx={x(lastI)} cy={y(s.values[lastI]!)} r={9} fill={s.color} opacity={0.2} />
                      <circle cx={x(lastI)} cy={y(s.values[lastI]!)} r={4} fill={s.color} stroke="var(--plane)" strokeWidth={2} />
                    </g>
                  )}
                </g>
              );
            })}
            <line x1={m.l} x2={m.l + iw} y1={m.t + ih} y2={m.t + ih} stroke="var(--grid)" strokeWidth={1} />
            {hover != null && (
              <g pointerEvents="none">
                <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} stroke="var(--axis)" strokeWidth={1} />
                {series.map((s) => (s.values[hover] != null ? <circle key={s.name} cx={x(hover)} cy={y(s.values[hover]!)} r={4.5} fill={s.color} stroke="var(--plane)" strokeWidth={2} /> : null))}
              </g>
            )}
          </svg>
        )}
        <TipBox tip={tip} width={width} />
      </div>
    </ChartFrame>
  );
}

/** A word-sized trend with a soft wash, for tiles and hub cards. */
export function Sparkline({ values, color = "var(--ink-2)", width = 84, height = 30, fill = true }: { values: (number | null)[]; color?: string; width?: number; height?: number; fill?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const v = values.filter((x): x is number => x != null);
  if (v.length < 3) return <svg width={width} height={height} aria-hidden />;
  const lo = Math.min(...v), hi = Math.max(...v);
  const y = (val: number) => 5 + (1 - (hi === lo ? 0.5 : (val - lo) / (hi - lo))) * (height - 10);
  const x = (i: number) => 2 + (i / (values.length - 1)) * (width - 8);
  const idx = values.map((_, i) => i).filter((i) => values[i] != null);
  const d = d3line<number>().x((i) => x(i)).y((i) => y(values[i]!)).curve(curveMonotoneX)(idx);
  const a = d3area<number>().x((i) => x(i)).y0(height).y1((i) => y(values[i]!)).curve(curveMonotoneX)(idx);
  const last = idx[idx.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden style={{ maxWidth: "100%" }}>
      {fill && (
        <>
          <defs>
            <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity={0.3} />
              <stop offset="1" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={a ?? undefined} fill={`url(#${uid})`} />
        </>
      )}
      <path d={d ?? undefined} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(values[last]!)} r={3} fill={color} stroke="var(--plane)" strokeWidth={1.5} />
    </svg>
  );
}

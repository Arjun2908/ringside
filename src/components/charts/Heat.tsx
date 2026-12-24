"use client";

import { useMemo, useState } from "react";
import { fmtValue, type Fmt } from "@/lib/fmt";
import { ChartFrame, RAMP, TipBox, divColor, longDay, seqColor, shortDay, useDark, useWidth, type TableData, type Tip } from "./base";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ScaleKey({ mode, lo, hi, dark, fmt, midLabel }: { mode: "seq" | "div"; lo: number; hi: number; dark: boolean; fmt: Fmt; midLabel?: string }) {
  const r = dark ? RAMP.dark : RAMP.light;
  const stops = Array.from({ length: 9 }, (_, i) => (mode === "seq" ? seqColor(r.seq, i / 8) : divColor(r, i / 4 - 1)));
  return (
    <div className="mt-2 flex items-center gap-2 text-xs text-ink-2 num">
      <span>{fmtValue(fmt, lo)}</span>
      <span aria-hidden className="inline-block h-2 w-28 rounded-sm" style={{ background: `linear-gradient(to right, ${stops.join(",")})` }} />
      <span>{fmtValue(fmt, hi)}</span>
      {midLabel ? <span className="ml-2">{midLabel}</span> : null}
    </div>
  );
}

/** One cell per day, weeks as columns. Sequential by default; diverging around `center` when given. */
export function HeatCalendar({ days, values, fmt, center, title, note, footer }: { days: string[]; values: (number | null)[]; fmt: Fmt; center?: number; title?: string; note?: React.ReactNode; footer?: React.ReactNode }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const dark = useDark();
  const [hover, setHover] = useState<number | null>(null);
  const ramp = dark ? RAMP.dark : RAMP.light;

  const layout = useMemo(() => {
    if (!days.length) return null;
    const wd = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
    const first = wd(days[0]);
    const cols = Math.ceil((days.length + first) / 7);
    const v = values.filter((x): x is number => x != null).sort((a, b) => a - b);
    const q = (p: number) => (v.length ? v[Math.min(v.length - 1, Math.floor(p * (v.length - 1)))] : 0);
    // Clip the color scale at the 3rd/97th percentile so one extreme day does not flatten everything else.
    const lo = q(0.03), hi = q(0.97);
    const spread = center != null ? Math.max(Math.abs(hi - center), Math.abs(center - lo)) || 1 : 0;
    return { first, cols, lo, hi, spread };
  }, [days, values, center]);

  if (!layout) return null;
  const labelW = 26;
  const cell = Math.max(3, Math.min(18, (width - labelW) / layout.cols));
  const gap = cell > 7 ? 2 : cell > 4 ? 1 : 0.5;
  const top = 16;
  const h = top + cell * 7 + 2;
  const pos = (i: number) => ({ c: Math.floor((i + layout.first) / 7), r: (i + layout.first) % 7 });
  const color = (v: number | null) => {
    if (v == null) return ramp.empty;
    if (center != null) return divColor(ramp, (v - center) / layout.spread);
    return seqColor(ramp.seq, layout.hi === layout.lo ? 0.5 : (v - layout.lo) / (layout.hi - layout.lo));
  };
  const monthLabels: { c: number; text: string }[] = [];
  days.forEach((d, i) => {
    if (d.endsWith("-01") || i === 0) {
      const c = pos(i).c;
      const mIdx = Number(d.slice(5, 7)) - 1;
      const text = mIdx === 0 || i === 0 ? `${MONTHS[mIdx]} ’${d.slice(2, 4)}` : MONTHS[mIdx];
      if (!monthLabels.length || (c - monthLabels[monthLabels.length - 1].c) * cell > 34) monthLabels.push({ c, text });
    }
  });

  const table: TableData = { columns: ["Day", title ?? "Value"], rows: days.map((d, i) => [shortDay(d, true), fmtValue(fmt, values[i])]).reverse().slice(0, 400) };
  const hp = hover != null ? pos(hover) : null;
  const tip: Tip =
    hover != null && hp
      ? { x: labelW + hp.c * cell + cell / 2, y: top + hp.r * cell - 34, content: <><div className="text-ink-2">{longDay(days[hover])}</div><strong className="num font-semibold">{fmtValue(fmt, values[hover])}</strong></> }
      : null;
  const pick = (cx: number, cy: number, rect: DOMRect) => {
    const c = Math.floor((cx - rect.left - labelW) / cell);
    const r = Math.floor((cy - rect.top - top) / cell);
    const i = c * 7 + r - layout.first;
    setHover(c >= 0 && r >= 0 && r < 7 && i >= 0 && i < days.length ? i : null);
  };

  return (
    <ChartFrame title={title} note={note} table={table} footer={footer}>
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg width={width} height={h} role="img" aria-label={`${title ?? "Calendar heatmap"}. Use the Table button for values.`} style={{ display: "block", touchAction: "pan-y" }} onPointerMove={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())} onPointerDown={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())} onPointerLeave={() => setHover(null)}>
            {monthLabels.map((ml) => (
              <text key={ml.c} x={labelW + ml.c * cell} y={10} fontSize={10.5} fill="var(--ink-2)">
                {ml.text}
              </text>
            ))}
            {cell >= 9 &&
              ["Mon", "Wed", "Fri", "Sun"].map((d, k) => (
                <text key={d} x={0} y={top + (k * 2 + 0.5) * cell} dy="0.32em" fontSize={10} fill="var(--ink-2)">
                  {d}
                </text>
              ))}
            {days.map((d, i) => {
              const p = pos(i);
              return <rect key={d} x={labelW + p.c * cell} y={top + p.r * cell} width={cell - gap} height={cell - gap} rx={cell > 8 ? 2 : 0} fill={color(values[i])} stroke={hover === i ? "var(--ink)" : "none"} strokeWidth={1.5} />;
            })}
          </svg>
        )}
        <TipBox tip={tip} width={width} />
        <ScaleKey mode={center != null ? "div" : "seq"} lo={center != null ? center - layout.spread : layout.lo} hi={center != null ? center + layout.spread : layout.hi} dark={dark} fmt={fmt} midLabel={center != null ? `Neutral at ${fmtValue(fmt, center)}` : undefined} />
      </div>
    </ChartFrame>
  );
}

/** A labelled matrix: hour-of-day by day, or metric by metric. */
export function HeatGrid({
  rows,
  cols,
  cells,
  fmt,
  mode = "seq",
  domain,
  title,
  note,
  footer,
  showValues,
  rowNames,
  colNames,
  joiner = " · ",
  rowLabelWidth = 92,
  maxCell = 44,
  colEvery = 1,
  hrefs,
}: {
  rows: string[];
  cols: string[];
  cells: (number | null)[][];
  fmt: Fmt;
  mode?: "seq" | "div";
  domain?: [number, number];
  title?: string;
  note?: React.ReactNode;
  footer?: React.ReactNode;
  showValues?: boolean;
  /** Full names for the tooltip when the axis labels are abbreviated. */
  rowNames?: string[];
  colNames?: string[];
  joiner?: string;
  rowLabelWidth?: number;
  maxCell?: number;
  colEvery?: number;
  /** Optional link per cell. */
  hrefs?: (string | null)[][];
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const dark = useDark();
  const ramp = dark ? RAMP.dark : RAMP.light;
  const [hover, setHover] = useState<[number, number] | null>(null);
  const flat = cells.flat().filter((x): x is number => x != null);
  const lo = domain?.[0] ?? (flat.length ? Math.min(...flat) : 0);
  const hi = domain?.[1] ?? (flat.length ? Math.max(...flat) : 1);
  const cw = Math.max(2, Math.min(maxCell, (width - rowLabelWidth) / Math.max(1, cols.length)));
  const ch = Math.max(10, Math.min(maxCell, rows.length > 20 ? 12 : Math.max(cw, 16)));
  const top = colEvery > 1 || cw >= 30 ? 18 : 2;
  const gap = cw > 8 ? 2 : cw > 4 ? 1 : 0;
  const color = (v: number | null) => (v == null ? ramp.empty : mode === "div" ? divColor(ramp, (v - (lo + hi) / 2) / ((hi - lo) / 2 || 1)) : seqColor(ramp.seq, hi === lo ? 0.5 : (v - lo) / (hi - lo)));
  const textOn = (v: number | null) => {
    if (v == null) return "var(--ink-2)";
    const t = mode === "div" ? Math.abs((v - (lo + hi) / 2) / ((hi - lo) / 2 || 1)) : (v - lo) / (hi - lo || 1);
    return t > 0.55 ? (dark && mode === "seq" ? "#0b0b0b" : "#ffffff") : "var(--ink)";
  };
  const table: TableData = { columns: ["", ...cols], rows: rows.map((r, i) => [r, ...cells[i].map((v) => fmtValue(fmt, v))]) };
  const tip: Tip = hover
    ? {
        x: rowLabelWidth + hover[1] * cw + cw / 2,
        y: top + hover[0] * ch - 36,
        content: (
          <>
            <div className="text-ink-2">{`${(rowNames ?? rows)[hover[0]]}${joiner}${(colNames ?? cols)[hover[1]]}`}</div>
            <strong className="num font-semibold">{fmtValue(fmt, cells[hover[0]][hover[1]])}</strong>
          </>
        ),
      }
    : null;
  const pick = (cx: number, cy: number, rect: DOMRect) => {
    const c = Math.floor((cx - rect.left - rowLabelWidth) / cw);
    const r = Math.floor((cy - rect.top - top) / ch);
    setHover(c >= 0 && c < cols.length && r >= 0 && r < rows.length ? [r, c] : null);
  };

  return (
    <ChartFrame title={title} note={note} table={table} footer={footer}>
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg
            width={width}
            height={top + rows.length * ch + 2}
            role="img"
            aria-label={`${title ?? "Heatmap"}. Use the Table button for values.`}
            style={{ display: "block", touchAction: "pan-y", cursor: hrefs ? "pointer" : undefined }}
            onPointerMove={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setHover(null)}
            onClick={() => {
              const href = hover && hrefs?.[hover[0]]?.[hover[1]];
              if (href) window.location.assign(href);
            }}
          >
            {cols.map((c, j) =>
              j % colEvery === 0 && (colEvery > 1 || cw >= 30) ? (
                <text key={j} x={rowLabelWidth + j * cw + (colEvery > 1 ? 0 : cw / 2)} y={11} textAnchor={colEvery > 1 ? "start" : "middle"} fontSize={10.5} fill="var(--ink-2)">
                  {c}
                </text>
              ) : null,
            )}
            {rows.map((r, i) => (
              <g key={i}>
                {(rows.length <= 20 || i % 3 === 0) && (
                  <text x={rowLabelWidth - 8} y={top + i * ch + ch / 2} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--ink-2)">
                    {r}
                  </text>
                )}
                {cells[i].map((v, j) => (
                  <g key={j}>
                    <rect x={rowLabelWidth + j * cw} y={top + i * ch} width={cw - gap} height={ch - gap} rx={cw > 10 ? 2 : 0} fill={color(v)} stroke={hover && hover[0] === i && hover[1] === j ? "var(--ink)" : "none"} strokeWidth={1.5} />
                    {showValues && cw >= 30 && v != null ? (
                      <text x={rowLabelWidth + j * cw + (cw - gap) / 2} y={top + i * ch + (ch - gap) / 2} dy="0.32em" textAnchor="middle" fontSize={10.5} fill={textOn(v)} className="num" pointerEvents="none">
                        {fmtValue(fmt, v)}
                      </text>
                    ) : null}
                  </g>
                ))}
              </g>
            ))}
          </svg>
        )}
        <TipBox tip={tip} width={width} />
        <ScaleKey mode={mode} lo={lo} hi={hi} dark={dark} fmt={fmt} />
      </div>
    </ChartFrame>
  );
}

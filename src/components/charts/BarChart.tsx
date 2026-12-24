"use client";

import { useId, useMemo, useState } from "react";
import { fmtAxis, fmtValue, type Fmt } from "@/lib/fmt";
import { ChartFrame, HALO, TipBox, TipRow, dayTicks, longDay, niceScale, shortDay, useWidth, type TableData, type Tip } from "./base";

export type BarStack = { name: string; color: string; values: (number | null)[] };

export type BarChartProps = {
  /** Day strings ("YYYY-MM-DD") when `isDays`, otherwise category names. */
  labels: string[];
  isDays?: boolean;
  /** Stacked from the baseline outward. Negative values stack downward. */
  stacks: BarStack[];
  fmt: Fmt;
  title?: string;
  note?: React.ReactNode;
  height?: number;
  refs?: { y: number; label: string }[];
  /** Index to emphasise; every other bar is drawn in the de-emphasis gray. */
  emphasize?: number;
  domain?: [number | null, number | null];
  /** Print values as magnitudes in the tooltip/table (for mirrored charts). */
  abs?: boolean;
  footer?: React.ReactNode;
  /** Optional line drawn over the bars on the same axis (e.g. a rolling average). */
  overlay?: { name: string; values: (number | null)[] };
};

export function BarChart({ labels, isDays, stacks, fmt, title, note, height = 200, refs = [], emphasize, domain, abs, footer, overlay }: BarChartProps) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  const n = labels.length;

  const { y, yTicks } = useMemo(() => {
    let hi = 0, lo = 0;
    for (let i = 0; i < n; i++) {
      let p = 0, q = 0;
      for (const s of stacks) {
        const v = s.values[i];
        if (v == null) continue;
        if (v >= 0) p += v;
        else q += v;
      }
      hi = Math.max(hi, p);
      lo = Math.min(lo, q);
    }
    for (const r of refs) hi = Math.max(hi, r.y);
    if (overlay) for (const v of overlay.values) if (v != null) hi = Math.max(hi, v);
    const ns = niceScale(fmt, domain?.[0] ?? lo, domain?.[1] ?? (hi || 1), 4);
    return { y: ns.scale, yTicks: ns.ticks };
  }, [stacks, refs, domain, n, overlay, fmt]);

  const show = (v: number | null | undefined) => fmtValue(fmt, v == null ? v : abs ? Math.abs(v) : v);
  const tickLabels = yTicks.map((t) => fmtAxis(fmt, abs ? Math.abs(t) : t));
  const m = { l: Math.max(30, Math.max(...tickLabels.map((t) => t.length)) * 6.4 + 10), r: 8, t: 10, b: 24 };
  const iw = Math.max(10, width - m.l - m.r);
  const ih = height - m.t - m.b;
  y.range([m.t + ih, m.t]);
  const band = iw / Math.max(1, n);
  const bw = Math.max(1, Math.min(24, band - (band > 6 ? 2 : band > 3 ? 1 : 0)));
  const cx = (i: number) => m.l + band * (i + 0.5);
  const labelW = isDays ? 62 : Math.max(...labels.map((l) => l.length), 1) * 6.4 + 10;
  const xt = isDays ? dayTicks(labels, iw, n > 0 && labels[0].slice(0, 4) !== labels[n - 1].slice(0, 4) ? 82 : 62) : labels.map((_, i) => i).filter((i) => band >= labelW || i % Math.ceil(labelW / band) === 0);
  const spanYears = isDays && n > 0 && labels[0].slice(0, 4) !== labels[n - 1].slice(0, 4);
  const zero = y(0);

  const table: TableData = {
    columns: [isDays ? "Day" : "", ...stacks.map((s) => s.name), ...(overlay ? [overlay.name] : [])],
    rows: (isDays ? labels.map((_, i) => n - 1 - i) : labels.map((_, i) => i))
      .slice(0, 400)
      .map((i) => [isDays ? shortDay(labels[i], true) : labels[i], ...stacks.map((s) => show(s.values[i])), ...(overlay ? [show(overlay.values[i])] : [])]),
  };

  const tip: Tip =
    hover != null && width
      ? {
          x: cx(hover),
          y: m.t,
          content: (
            <>
              <div className="mb-1 text-ink-2">{isDays ? longDay(labels[hover]) : labels[hover]}</div>
              {stacks.map((s) => (
                <TipRow key={s.name} color={s.color} label={s.name} value={show(s.values[hover])} />
              ))}
              {overlay ? <TipRow color="var(--ink)" line label={overlay.name} value={show(overlay.values[hover])} /> : null}
            </>
          ),
        }
      : null;

  const pick = (clientX: number, rect: DOMRect) => setHover(Math.max(0, Math.min(n - 1, Math.floor((clientX - rect.left - m.l) / band))));

  return (
    <ChartFrame title={title} note={note} legend={stacks.length > 1 ? stacks.map((s) => ({ name: s.name, color: s.color, shape: "rect" as const })) : undefined} table={table} footer={footer}>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${title ?? "Bar chart"}. Use the Table button for values.`}
            tabIndex={0}
            style={{ touchAction: "pan-y", display: "block" }}
            onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setHover(null)}
            onBlur={() => setHover(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1));
              if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
              if (e.key === "Escape") setHover(null);
            }}
          >
            {yTicks.map((t, i) => (
              <g key={t}>
                <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
                <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--ink-3)" className="num">
                  {tickLabels[i]}
                </text>
              </g>
            ))}
            {xt.map((i) => (
              <text key={i} x={cx(i)} y={height - 6} textAnchor={isDays && i === n - 1 ? "end" : "middle"} fontSize={11} fill="var(--ink-2)">
                {isDays ? shortDay(labels[i], spanYears) : labels[i]}
              </text>
            ))}
            <defs>
              {stacks.map((st, k) => (
                <g key={st.name}>
                  <linearGradient id={`${uid}-${k}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor={st.color} stopOpacity={1} />
                    <stop offset="1" stopColor={st.color} stopOpacity={stacks.length > 1 ? 0.82 : 0.55} />
                  </linearGradient>
                  <linearGradient id={`${uid}-${k}n`} x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0" stopColor={st.color} stopOpacity={1} />
                    <stop offset="1" stopColor={st.color} stopOpacity={0.55} />
                  </linearGradient>
                </g>
              ))}
            </defs>
            {labels.map((_, i) => {
              let up = zero, down = zero;
              const segs = stacks.filter((s) => s.values[i] != null && s.values[i] !== 0);
              return (
                <g key={i} opacity={hover != null && hover !== i ? 0.5 : 1} className="fade-in" style={{ animationDelay: `${Math.min(0.5, (i / Math.max(1, n)) * 0.5)}s` }}>
                  {segs.map((s, k) => {
                    const v = s.values[i]!;
                    const h = Math.abs(y(v) - zero);
                    const gap = h > 4 && k > 0 && bw > 3 ? 2 : 0;
                    const lastPos = v > 0 && !segs.slice(k + 1).some((o) => o.values[i]! > 0);
                    const lastNeg = v < 0 && !segs.slice(k + 1).some((o) => o.values[i]! < 0);
                    const r = Math.min(4, bw / 2, h / 2);
                    const x0 = cx(i) - bw / 2;
                    const fill = emphasize != null && emphasize !== i ? "var(--muted)" : `url(#${uid}-${stacks.indexOf(s)}${v < 0 ? "n" : ""})`;
                    let node;
                    if (v > 0) {
                      const top = up - h;
                      const bottom = up - gap;
                      node = <path key={s.name} d={lastPos ? `M${x0},${bottom}V${top + r}a${r},${r} 0 0 1 ${r},${-r}h${bw - 2 * r}a${r},${r} 0 0 1 ${r},${r}V${bottom}Z` : `M${x0},${bottom}V${top}h${bw}V${bottom}Z`} fill={fill} />;
                      up = top;
                    } else {
                      const top = down + gap;
                      const bottom = down + h;
                      node = <path key={s.name} d={lastNeg ? `M${x0},${top}V${bottom - r}a${r},${r} 0 0 0 ${r},${r}h${bw - 2 * r}a${r},${r} 0 0 0 ${r},${-r}V${top}Z` : `M${x0},${top}V${bottom}h${bw}V${top}Z`} fill={fill} />;
                      down = bottom;
                    }
                    return node;
                  })}
                </g>
              );
            })}
            {refs.map((r) => (
              <g key={r.label}>
                <line x1={m.l} x2={m.l + iw} y1={y(r.y)} y2={y(r.y)} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" />
                <text x={m.l + iw} y={y(r.y) - 5} textAnchor="end" fontSize={11} fill="var(--ink-2)" {...HALO}>
                  {r.label} {show(r.y)}
                </text>
              </g>
            ))}
            {overlay && (
              <polyline
                fill="none"
                stroke="var(--ink)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={overlay.values
                  .map((v, i) => (v == null ? null : `${cx(i)},${y(v)}`))
                  .filter(Boolean)
                  .join(" ")}
              />
            )}
            <line x1={m.l} x2={m.l + iw} y1={zero} y2={zero} stroke="var(--grid)" strokeWidth={1} />
          </svg>
        )}
        <TipBox tip={tip} width={width} />
      </div>
    </ChartFrame>
  );
}

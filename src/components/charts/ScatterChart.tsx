"use client";

import { useId, useMemo, useState } from "react";
import { scaleLinear } from "d3-scale";
import { fmtAxis, fmtValue, type Fmt } from "@/lib/fmt";
import { ChartFrame, TipBox, longDay, shortDay, useWidth, type TableData, type Tip } from "./base";

export type ScatterPoint = { x: number; y: number; day: string };

export function ScatterChart({
  points,
  xFmt,
  yFmt,
  xLabel,
  yLabel,
  fit,
  title,
  note,
  height = 280,
  footer,
}: {
  points: ScatterPoint[];
  xFmt: Fmt;
  yFmt: Fmt;
  xLabel: string;
  yLabel: string;
  fit?: { slope: number; intercept: number };
  title?: string;
  note?: React.ReactNode;
  height?: number;
  footer?: React.ReactNode;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const clipId = useId();
  const { x, y } = useMemo(() => {
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const ext = (v: number[]) => {
      const lo = Math.min(...v), hi = Math.max(...v);
      const pad = (hi - lo || 1) * 0.06;
      return [lo - pad, hi + pad];
    };
    return { x: scaleLinear().domain(points.length ? ext(xs) : [0, 1]).nice(5), y: scaleLinear().domain(points.length ? ext(ys) : [0, 1]).nice(4) };
  }, [points]);
  const yt = y.ticks(4);
  const yl = yt.map((t) => fmtAxis(yFmt, t));
  const m = { l: Math.max(34, Math.max(...yl.map((t) => t.length)) * 6.4 + 10), r: 12, t: 10, b: 40 };
  const iw = Math.max(10, width - m.l - m.r);
  const ih = height - m.t - m.b;
  x.range([m.l, m.l + iw]);
  y.range([m.t + ih, m.t]);
  const xt = x.ticks(Math.max(2, Math.floor(iw / 70)));
  const [x0, x1] = x.domain();

  // Nearest point wins, so nobody has to land on a 6px dot.
  const pick = (cx: number, cy: number, rect: DOMRect) => {
    const px = cx - rect.left, py = cy - rect.top;
    let best = -1, bd = 34 * 34;
    points.forEach((p, i) => {
      const d = (x(p.x) - px) ** 2 + (y(p.y) - py) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setHover(best >= 0 ? best : null);
  };
  const tip: Tip =
    hover != null
      ? {
          x: x(points[hover].x),
          y: y(points[hover].y) - 46,
          content: (
            <>
              <div className="text-ink-2">{longDay(points[hover].day)}</div>
              <div>
                <strong className="num font-semibold">{fmtValue(yFmt, points[hover].y)}</strong> <span className="text-ink-2">{yLabel}</span>
              </div>
              <div>
                <strong className="num font-semibold">{fmtValue(xFmt, points[hover].x)}</strong> <span className="text-ink-2">{xLabel}</span>
              </div>
            </>
          ),
        }
      : null;
  const table: TableData = { columns: ["Day", xLabel, yLabel], rows: points.slice(-400).reverse().map((p) => [shortDay(p.day, true), fmtValue(xFmt, p.x), fmtValue(yFmt, p.y)]) };

  return (
    <ChartFrame title={title} note={note} table={table} footer={footer}>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={`${title ?? "Scatter plot"}: ${yLabel} against ${xLabel}. Use the Table button for values.`} style={{ display: "block", touchAction: "pan-y" }} onPointerMove={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())} onPointerDown={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())} onPointerLeave={() => setHover(null)}>
            <clipPath id={clipId}>
              <rect x={m.l} y={m.t} width={iw} height={ih} />
            </clipPath>
            {yt.map((t, i) => (
              <g key={t}>
                <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
                <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--ink-3)" className="num">
                  {yl[i]}
                </text>
              </g>
            ))}
            {xt.map((t) => (
              <text key={t} x={x(t)} y={m.t + ih + 16} textAnchor="middle" fontSize={10.5} fill="var(--ink-3)" className="num">
                {fmtAxis(xFmt, t)}
              </text>
            ))}
            <line x1={m.l} x2={m.l + iw} y1={m.t + ih} y2={m.t + ih} stroke="var(--axis)" />
            <text x={m.l + iw} y={height - 6} textAnchor="end" fontSize={11} fill="var(--ink-2)">
              {xLabel}
            </text>
            <g fill="var(--s1)">
              {points.map((p, i) => (
                <circle key={i} cx={x(p.x)} cy={y(p.y)} r={points.length > 300 ? 2.5 : 3.5} opacity={hover == null ? 0.5 : hover === i ? 1 : 0.25} />
              ))}
            </g>
            {fit && <line x1={x(x0)} x2={x(x1)} y1={y(fit.intercept + fit.slope * x0)} y2={y(fit.intercept + fit.slope * x1)} stroke="var(--ink)" strokeWidth={2} strokeLinecap="round" clipPath={`url(#${clipId})`} />}
            {hover != null && <circle cx={x(points[hover].x)} cy={y(points[hover].y)} r={5.5} fill="var(--s1)" stroke="var(--plane)" strokeWidth={2} pointerEvents="none" />}
          </svg>
        )}
        <TipBox tip={tip} width={width} />
      </div>
    </ChartFrame>
  );
}

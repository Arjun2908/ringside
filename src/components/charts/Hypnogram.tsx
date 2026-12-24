"use client";

import { useState } from "react";
import { line as d3line, curveMonotoneX } from "d3-shape";
import { fmtClock, fmtDuration } from "@/lib/dates";
import { ChartFrame, TipBox, TipRow, useWidth, type TableData, type Tip } from "./base";

const STAGES = [
  { code: "4", name: "Awake", color: "var(--awake)" },
  { code: "3", name: "REM", color: "var(--rem)" },
  { code: "2", name: "Light", color: "var(--light)" },
  { code: "1", name: "Deep", color: "var(--deep)" },
];

/**
 * One night: sleep stages as lanes, with heart rate and HRV underneath on the same clock.
 * Three small charts sharing an x-axis, rather than three scales squeezed onto one plot.
 */
export function Hypnogram({ phases, startMin, hr, hrv, movement, compact, title, note }: { phases: string; startMin: number; hr?: (number | null)[]; hrv?: (number | null)[]; movement?: number[]; compact?: boolean; title?: string; note?: React.ReactNode }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = phases.length;
  const m = { l: 44, r: 8 };
  const iw = Math.max(10, width - m.l - m.r);
  const lane = compact ? 14 : 18;
  const hasMove = (movement?.length ?? 0) > 3;
  const moveH = hasMove ? 20 : 0;
  const stageH = lane * 4 + moveH;
  const subH = compact ? 46 : 58;
  const gapY = 18;
  const hasHr = (hr?.filter((v) => v != null).length ?? 0) > 3;
  const hasHrv = (hrv?.filter((v) => v != null).length ?? 0) > 3;
  const height = 6 + stageH + (hasHr ? gapY + subH : 0) + (hasHrv ? gapY + subH : 0) + 24;
  const x = (i: number) => m.l + (i / n) * iw;
  const endMin = startMin + n * 5;
  const hourTicks: number[] = [];
  const stepH = iw < 420 ? 120 : 60;
  for (let t = Math.ceil(startMin / stepH) * stepH; t <= endMin; t += stepH) hourTicks.push(t);
  const xOfMin = (min: number) => m.l + ((min - startMin) / (n * 5)) * iw;

  // Merge consecutive epochs of the same stage into runs so adjacent rects do not show seams.
  const runs: { code: string; from: number; to: number }[] = [];
  for (let i = 0; i < n; i++) {
    const last = runs[runs.length - 1];
    if (last && last.code === phases[i]) last.to = i + 1;
    else runs.push({ code: phases[i], from: i, to: i + 1 });
  }

  const sub = (vals: (number | null)[], top: number, color: string, unit: string) => {
    const v = vals.filter((a): a is number => a != null);
    const lo = Math.min(...v), hi = Math.max(...v);
    const y = (val: number) => top + 6 + (1 - (hi === lo ? 0.5 : (val - lo) / (hi - lo))) * (subH - 12);
    const xi = (i: number) => m.l + ((i + 0.5) / vals.length) * iw;
    const d = d3line<number>()
      .defined((i) => vals[i] != null)
      .x((i) => xi(i))
      .y((i) => y(vals[i]!))
      .curve(curveMonotoneX)(vals.map((_, i) => i));
    const hi2 = hover != null ? Math.min(vals.length - 1, Math.floor((hover / n) * vals.length)) : null;
    return (
      <g>
        <line x1={m.l} x2={m.l + iw} y1={top + subH} y2={top + subH} stroke="var(--grid)" />
        <text x={m.l - 8} y={y(hi)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--ink-2)" className="num">{Math.round(hi)}</text>
        <text x={m.l - 8} y={y(lo)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--ink-2)" className="num">{Math.round(lo)}</text>
        <text x={m.l + iw} y={top - 4} textAnchor="end" fontSize={10.5} fill="var(--ink-2)">{unit}</text>
        <path className="draw" pathLength={1} style={{ ["--len" as string]: 1 }} d={d ?? undefined} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hi2 != null && vals[hi2] != null && <circle cx={xi(hi2)} cy={y(vals[hi2]!)} r={4.5} fill={color} stroke="var(--plane)" strokeWidth={2} />}
      </g>
    );
  };

  const hrTop = 6 + stageH + gapY;
  const hrvTop = hrTop + (hasHr ? subH + gapY : 0);
  const at = (vals: (number | null)[] | undefined, i: number) => (vals && vals.length ? vals[Math.min(vals.length - 1, Math.floor((i / n) * vals.length))] : null);
  const stage = (code: string) => STAGES.find((s) => s.code === code);

  const tip: Tip =
    hover != null
      ? {
          x: x(hover + 0.5),
          y: 0,
          content: (
            <>
              <div className="mb-1 text-ink-2">{fmtClock(startMin + hover * 5)}</div>
              <TipRow color={stage(phases[hover])?.color} label="stage" value={stage(phases[hover])?.name ?? "–"} />
              {hasHr && <TipRow color="var(--s8)" line label="heart rate" value={at(hr, hover) != null ? `${at(hr, hover)} bpm` : "–"} />}
              {hasHrv && <TipRow color="var(--s7)" line label="HRV" value={at(hrv, hover) != null ? `${at(hrv, hover)} ms` : "–"} />}
            </>
          ),
        }
      : null;

  const count = (c: string) => phases.split(c).length - 1;
  const table: TableData = { columns: ["Stage", "Time"], rows: STAGES.map((s) => [s.name, fmtDuration(count(s.code) * 5)]) };
  const pick = (cx: number, rect: DOMRect) => setHover(Math.max(0, Math.min(n - 1, Math.floor(((cx - rect.left - m.l) / iw) * n))));

  return (
    <ChartFrame title={title} note={note} table={table} legend={[...STAGES.map((s) => ({ name: s.name, color: s.color, shape: "rect" as const })), ...(hasHr ? [{ name: "Heart rate", color: "var(--s8)", shape: "line" as const }] : []), ...(hasHrv ? [{ name: "HRV", color: "var(--s7)", shape: "line" as const }] : [])]}>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label="Sleep stages through the night with heart rate and HRV. Use the Table button for totals."
            tabIndex={0}
            style={{ display: "block", touchAction: "pan-y" }}
            onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setHover(null)}
            onBlur={() => setHover(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1));
              if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
            }}
          >
            {STAGES.map((s, k) => (
              <g key={s.code}>
                <line x1={m.l} x2={m.l + iw} y1={6 + (k + 1) * lane} y2={6 + (k + 1) * lane} stroke="var(--grid)" />
                <text x={m.l - 8} y={6 + k * lane + lane / 2} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--ink-2)">
                  {s.name}
                </text>
              </g>
            ))}
            {runs.map((r, i) => {
              const k = STAGES.findIndex((s) => s.code === r.code);
              if (k < 0) return null;
              const w = Math.max(1, x(r.to) - x(r.from) - (x(r.to) - x(r.from) > 4 ? 1 : 0));
              return <rect key={i} x={x(r.from)} y={6 + k * lane + 2} width={w} height={lane - 4} rx={Math.min(4, w / 2)} fill={STAGES[k].color} />;
            })}
            {hasMove && (
              <g>
                <text x={m.l - 8} y={6 + lane * 4 + 12} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--ink-2)">Moving</text>
                {movement!.map((v, k) => (v > 0.02 ? <rect key={k} x={x(k) + 0.5} y={6 + lane * 4 + 4 + (1 - Math.min(1, v * 1.6)) * 14} width={Math.max(1, iw / n - 1)} height={Math.max(1.5, Math.min(1, v * 1.6) * 14)} rx={1} fill="var(--ink-2)" opacity={0.55} /> : null))}
              </g>
            )}
            {hasHr && sub(hr!, hrTop, "var(--s8)", "bpm")}
            {hasHrv && sub(hrv!, hrvTop, "var(--s7)", "ms HRV")}
            {hourTicks.map((t) => (
              <text key={t} x={xOfMin(t)} y={height - 6} textAnchor="middle" fontSize={11} fill="var(--ink-2)">
                {fmtClock(t).replace(":00", "")}
              </text>
            ))}
            {hover != null && <line x1={x(hover + 0.5)} x2={x(hover + 0.5)} y1={4} y2={height - 22} stroke="var(--axis)" pointerEvents="none" />}
          </svg>
        )}
        <TipBox tip={tip} width={width} />
      </div>
    </ChartFrame>
  );
}

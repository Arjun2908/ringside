"use client";

import { useState, type ReactNode } from "react";
import { fmtClock } from "@/lib/dates";
import { TipBox, TipRow, useDark, useWidth, type Tip } from "./base";

const STAGE: Record<string, { name: string; color: string }> = {
  "1": { name: "Deep sleep", color: "var(--deep)" },
  "2": { name: "Light sleep", color: "var(--light)" },
  "3": { name: "REM sleep", color: "var(--rem)" },
  "4": { name: "Awake in bed", color: "var(--awake)" },
};
const ACT_NAME: Record<string, string> = { "2": "Still", "3": "Light movement", "4": "Moderate movement", "5": "Hard effort" };
// Movement intensity is a magnitude, so it gets one hue stepped light → dark (reversed on a dark surface).
const ACT = { light: { "2": "#dfe3ea", "3": "#f9c7a8", "4": "#f47230", "5": "#b84a12" }, dark: { "2": "#2a3345", "3": "#7a3a17", "4": "#e76624", "5": "#fbb48e" } } as Record<string, Record<string, string>>;

const TAU = Math.PI * 2;
const angle = (min: number) => ((((min % 1440) + 1440) % 1440) / 1440) * TAU - Math.PI / 2; // midnight at the top
function arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const p = (r: number, a: number) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r1, a0)}A${r1},${r1} 0 ${large} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${large} 0 ${p(r0, a0)}Z`;
}
function runs(s: string): { code: string; from: number; to: number }[] {
  const out: { code: string; from: number; to: number }[] = [];
  for (let i = 0; i < s.length; i++) {
    const last = out[out.length - 1];
    if (last && last.code === s[i]) last.to = i + 1;
    else out.push({ code: s[i], from: i, to: i + 1 });
  }
  return out;
}

/**
 * One day as a 24-hour dial. Outer band: last night's sleep, stage by stage.
 * Middle band: how much you moved, in 5-minute steps. Inner trace: heart rate.
 */
export function DayRing({
  sleep,
  activity,
  heart,
  nowMin,
  children,
}: {
  sleep?: { startMin: number; phases: string } | null;
  /** Oura's 5-minute activity classes, starting at 4 am. */
  activity?: string | null;
  heart?: [number, number, number][] | null;
  nowMin?: number | null;
  children?: ReactNode;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const dark = useDark();
  const [hoverMin, setHoverMin] = useState<number | null>(null);
  const size = Math.min(width, 420);
  const c = size / 2;
  const R = size / 2 - 22;
  const sleepBand: [number, number] = [R - 16, R];
  const actBand: [number, number] = [R - 30, R - 20];
  const hrOuter = R - 36, hrInner = R - 36 - Math.max(26, size * 0.11);
  const act = dark ? ACT.dark : ACT.light;

  const bpm = heart?.map((h) => h[1]) ?? [];
  const lo = bpm.length ? Math.min(...bpm) : 40;
  const hi = bpm.length ? Math.max(...bpm) : 120;
  const hrR = (b: number) => hrInner + ((b - lo) / (hi - lo || 1)) * (hrOuter - hrInner);
  // Break the trace wherever the ring went more than 20 minutes without a reading.
  const segs: string[] = [];
  let cur: string[] = [];
  heart?.forEach((h, i) => {
    if (i > 0 && h[0] - heart[i - 1][0] > 20) {
      if (cur.length > 1) segs.push(cur.join(" "));
      cur = [];
    }
    const a = angle(h[0]);
    cur.push(`${c + hrR(h[1]) * Math.cos(a)},${c + hrR(h[1]) * Math.sin(a)}`);
  });
  if (cur.length > 1) segs.push(cur.join(" "));

  const pick = (cx: number, cy: number, rect: DOMRect) => {
    const dx = cx - rect.left - c, dy = cy - rect.top - c;
    const d = Math.hypot(dx, dy);
    if (d < hrInner - 6 || d > R + 14) return setHoverMin(null);
    const a = (Math.atan2(dy, dx) + Math.PI / 2 + TAU) % TAU;
    setHoverMin(Math.floor(((a / TAU) * 1440) / 5) * 5);
  };

  let tip: Tip = null;
  if (hoverMin != null) {
    // The sleep band can hold minutes from the evening before, so test both alignments.
    let stage: string | undefined;
    if (sleep) {
      for (const cand of [hoverMin, hoverMin - 1440]) {
        const k = Math.floor((cand - sleep.startMin) / 5);
        if (k >= 0 && k < sleep.phases.length) stage = sleep.phases[k];
      }
    }
    const ai = activity ? Math.floor((((hoverMin - 240 + 1440) % 1440)) / 5) : -1;
    const actCode = activity && ai >= 0 && ai < activity.length ? activity[ai] : undefined;
    const beat = heart?.reduce<[number, number, number] | null>((best, h) => (Math.abs(h[0] - hoverMin) <= 7 && (!best || Math.abs(h[0] - hoverMin) < Math.abs(best[0] - hoverMin)) ? h : best), null);
    const a = angle(hoverMin + 2.5);
    tip = {
      x: c + (R + 4) * Math.cos(a) + (width - size) / 2,
      y: Math.max(0, c + (R + 4) * Math.sin(a) - 30),
      content: (
        <>
          <div className="mb-1 text-ink-2">{fmtClock(hoverMin)}</div>
          {stage && STAGE[stage] ? <TipRow color={STAGE[stage].color} label="" value={STAGE[stage].name} /> : null}
          {!stage && actCode && ACT_NAME[actCode] ? <TipRow color={act[actCode]} label="" value={ACT_NAME[actCode]} /> : null}
          {beat ? <TipRow color="var(--s8)" line label="heart rate" value={`${beat[1]} bpm`} /> : null}
          {!stage && !beat && !(actCode && ACT_NAME[actCode]) ? <span className="text-ink-2">No data</span> : null}
        </>
      ),
    };
  }

  const hours = [0, 3, 6, 9, 12, 15, 18, 21];
  const label = (h: number) => (h === 0 ? "12a" : h === 12 ? "12p" : h < 12 ? `${h}a` : `${h - 12}p`);

  return (
    <div ref={ref} className="relative mx-auto w-full" style={{ maxWidth: 420, height: size || 320 }}>
      {size > 0 && (
        <svg
          width={size}
          height={size}
          role="img"
          aria-label="24-hour dial of last night's sleep stages, today's movement and heart rate"
          style={{ display: "block", margin: "0 auto", touchAction: "pan-y" }}
          onPointerMove={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())}
          onPointerDown={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={() => setHoverMin(null)}
        >
          <circle cx={c} cy={c} r={(sleepBand[0] + sleepBand[1]) / 2} fill="none" stroke="var(--grid)" strokeWidth={sleepBand[1] - sleepBand[0]} />
          <circle cx={c} cy={c} r={(actBand[0] + actBand[1]) / 2} fill="none" stroke="var(--grid)" strokeWidth={actBand[1] - actBand[0]} opacity={0.6} />
          {hours.map((h) => {
            const a = angle(h * 60);
            const major = h % 6 === 0;
            return (
              <g key={h}>
                <line x1={c + (R + 3) * Math.cos(a)} y1={c + (R + 3) * Math.sin(a)} x2={c + (R + (major ? 8 : 6)) * Math.cos(a)} y2={c + (R + (major ? 8 : 6)) * Math.sin(a)} stroke="var(--axis)" strokeWidth={1} />
                {major && (
                  <text x={c + (R + 16) * Math.cos(a)} y={c + (R + 16) * Math.sin(a)} dy="0.32em" textAnchor="middle" fontSize={10.5} fill="var(--ink-2)">
                    {label(h)}
                  </text>
                )}
              </g>
            );
          })}
          {activity &&
            runs(activity).map((r, i) =>
              act[r.code] ? <path key={`a${i}`} d={arc(c, c, actBand[0], actBand[1], angle(240 + r.from * 5), angle(240 + r.from * 5) + ((r.to - r.from) * 5 * TAU) / 1440)} fill={act[r.code]} /> : null,
            )}
          {sleep &&
            runs(sleep.phases).map((r, i) => {
              const a0 = angle(sleep.startMin + r.from * 5);
              const span = ((r.to - r.from) * 5 * TAU) / 1440;
              // A hairline gap in the plane color keeps neighbouring stages distinct without outlines.
              const pad = span > 0.02 ? 0.004 : 0;
              return STAGE[r.code] ? <path key={`s${i}`} d={arc(c, c, sleepBand[0], sleepBand[1], a0 + pad, a0 + span - pad)} fill={STAGE[r.code].color} /> : null;
            })}
          {segs.map((pts, i) => (
            <polyline key={i} points={pts} fill="none" stroke="var(--s8)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />
          ))}
          {nowMin != null && (
            <line x1={c + (hrInner - 2) * Math.cos(angle(nowMin))} y1={c + (hrInner - 2) * Math.sin(angle(nowMin))} x2={c + (R + 6) * Math.cos(angle(nowMin))} y2={c + (R + 6) * Math.sin(angle(nowMin))} stroke="var(--ink)" strokeWidth={1.5} strokeLinecap="round" />
          )}
          {hoverMin != null && (
            <line x1={c + (hrInner - 2) * Math.cos(angle(hoverMin + 2.5))} y1={c + (hrInner - 2) * Math.sin(angle(hoverMin + 2.5))} x2={c + (R + 2) * Math.cos(angle(hoverMin + 2.5))} y2={c + (R + 2) * Math.sin(angle(hoverMin + 2.5))} stroke="var(--axis)" strokeWidth={1} pointerEvents="none" />
          )}
        </svg>
      )}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="text-center" style={{ maxWidth: Math.max(120, (hrInner - 8) * 1.7) }}>
          {children}
        </div>
      </div>
      <TipBox tip={tip} width={width} />
    </div>
  );
}

export function DayRingKey({ hasHeart }: { hasHeart: boolean }) {
  const dark = useDark();
  const act = dark ? ACT.dark : ACT.light;
  const sw = (color: string, shape: "rect" | "line" = "rect") => <span aria-hidden style={{ background: color, width: shape === "line" ? 12 : 9, height: shape === "line" ? 2 : 9, borderRadius: 2, display: "inline-block" }} />;
  return (
    <div className="mx-auto grid max-w-[420px] grid-cols-1 gap-y-1.5 text-xs text-ink-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-ink">Outer, sleep</span>
        {Object.entries(STAGE).map(([k, s]) => (
          <span key={k} className="flex items-center gap-1.5">
            {sw(s.color)} {s.name.replace(" sleep", "").replace(" in bed", "")}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-ink">Middle, movement</span>
        <span className="flex items-center gap-1.5">
          {sw(act["3"])}
          {sw(act["4"])}
          {sw(act["5"])} light to hard
        </span>
        {hasHeart ? (
          <span className="flex items-center gap-1.5">
            <span className="text-ink">Inner</span> {sw("var(--s8)", "line")} heart rate
          </span>
        ) : null}
      </div>
    </div>
  );
}

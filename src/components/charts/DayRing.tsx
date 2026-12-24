"use client";

import { useId, useState, type ReactNode } from "react";
import { fmtClock } from "@/lib/dates";
import { TipBox, TipRow, useDark, useWidth, type Tip } from "./base";

const STAGE: Record<string, { name: string; color: string }> = {
  "1": { name: "Deep sleep", color: "var(--deep)" },
  "2": { name: "Light sleep", color: "var(--light)" },
  "3": { name: "REM sleep", color: "var(--rem)" },
  "4": { name: "Awake in bed", color: "var(--awake)" },
};
const ACT_NAME: Record<string, string> = { "2": "Still", "3": "Light movement", "4": "Moderate movement", "5": "Hard effort" };
// Movement intensity is a magnitude, so one hue stepped by lightness (reversed on the dark surface).
const ACT = { light: { "3": "#f9c7a8", "4": "#f47230", "5": "#b84a12" }, dark: { "3": "#6e3a1d", "4": "#e76624", "5": "#ffc29c" } } as Record<string, Record<string, string>>;

const TAU = Math.PI * 2;
const angle = (min: number) => ((((min % 1440) + 1440) % 1440) / 1440) * TAU - Math.PI / 2; // midnight at the top
function arc(c: number, r0: number, r1: number, a0: number, a1: number): string {
  const p = (r: number, a: number) => `${c + r * Math.cos(a)},${c + r * Math.sin(a)}`;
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

/** Five-minute classes folded to 15-minute blocks (the busiest of each three), so the band reads as stretches, not static. */
function calm(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i += 3) out += [...s.slice(i, i + 3)].sort().pop();
  return out;
}

/**
 * One day as a 24-hour dial, midnight at the top.
 * Outer band: last night's sleep, stage by stage, over a soft glow.
 * Thin band inside it: how hard you moved, in 5-minute steps.
 * Centre: heart rate as a radial trace, so a workout bulges outward and the night sinks in.
 */
export function DayRing({
  sleep,
  activity,
  heart,
  nowMin,
  children,
}: {
  sleep?: { startMin: number; phases: string } | null;
  activity?: string | null;
  heart?: [number, number, number][] | null;
  nowMin?: number | null;
  children?: ReactNode;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const dark = useDark();
  const uid = useId().replace(/:/g, "");
  const [hoverMin, setHoverMin] = useState<number | null>(null);
  const size = Math.min(width, 400);
  const c = size / 2;
  const R = size / 2 - 20;
  const sleepBand: [number, number] = [R - 17, R];
  const actBand: [number, number] = [R - 27, R - 21];
  const hrOuter = R - 33;
  const hrInner = hrOuter - Math.max(24, size * 0.1);
  const act = dark ? ACT.dark : ACT.light;

  const bpm = heart?.map((h) => h[1]) ?? [];
  const lo = bpm.length ? Math.min(...bpm) : 40;
  const hi = bpm.length ? Math.max(...bpm) : 120;
  const hrR = (b: number) => hrInner + ((b - lo) / (hi - lo || 1)) * (hrOuter - hrInner);
  // Split the trace wherever the ring went more than 20 minutes without a reading.
  const segs: [number, number][][] = [];
  let cur: [number, number][] = [];
  heart?.forEach((h, i) => {
    if (i > 0 && h[0] - heart[i - 1][0] > 20) {
      if (cur.length > 1) segs.push(cur);
      cur = [];
    }
    cur.push([h[0], h[1]]);
  });
  if (cur.length > 1) segs.push(cur);
  const pt = (min: number, r: number) => `${c + r * Math.cos(angle(min))},${c + r * Math.sin(angle(min))}`;

  const pick = (cx: number, cy: number, rect: DOMRect) => {
    const dx = cx - rect.left - c, dy = cy - rect.top - c;
    const d = Math.hypot(dx, dy);
    if (d < hrInner - 8 || d > R + 16) return setHoverMin(null);
    const a = (Math.atan2(dy, dx) + Math.PI / 2 + TAU) % TAU;
    setHoverMin(Math.floor(((a / TAU) * 1440) / 5) * 5);
  };

  let tip: Tip = null;
  if (hoverMin != null) {
    let stage: string | undefined;
    if (sleep) {
      // The sleep band can hold minutes from the evening before, so test both alignments.
      for (const cand of [hoverMin, hoverMin - 1440]) {
        const k = Math.floor((cand - sleep.startMin) / 5);
        if (k >= 0 && k < sleep.phases.length) stage = sleep.phases[k];
      }
    }
    const ai = activity ? Math.floor(((hoverMin - 240 + 1440) % 1440) / 5) : -1;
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
          {!stage && actCode && ACT_NAME[actCode] ? <TipRow color={act[actCode] ?? "var(--muted)"} label="" value={ACT_NAME[actCode]} /> : null}
          {beat ? <TipRow color="var(--c-heart)" line label="heart rate" value={`${beat[1]} bpm`} /> : null}
          {!stage && !beat && !(actCode && ACT_NAME[actCode]) ? <span className="text-ink-2">No data</span> : null}
        </>
      ),
    };
  }

  const label = (h: number) => (h === 0 ? "12a" : h === 12 ? "12p" : h < 12 ? `${h}a` : `${h - 12}p`);
  const sleepSpan = sleep ? [angle(sleep.startMin), angle(sleep.startMin) + (sleep.phases.length * 5 * TAU) / 1440] : null;

  return (
    <div ref={ref} className="relative mx-auto w-full" style={{ maxWidth: 400, height: size || 340 }}>
      {size > 0 && (
        <svg
          width={size}
          height={size}
          role="img"
          aria-label="24-hour dial of last night's sleep stages, the day's movement and heart rate"
          style={{ display: "block", margin: "0 auto", touchAction: "pan-y", overflow: "visible" }}
          onPointerMove={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())}
          onPointerDown={(e) => pick(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={() => setHoverMin(null)}
        >
          <defs>
            <radialGradient id={`${uid}-hr`} cx="50%" cy="50%" r="50%">
              <stop offset={hrInner / (hrOuter + 4)} stopColor="var(--c-heart)" stopOpacity={0} />
              <stop offset="1" stopColor="var(--c-heart)" stopOpacity={0.42} />
            </radialGradient>
            <filter id={`${uid}-glow`} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
          </defs>

          {/* tracks */}
          <circle cx={c} cy={c} r={(sleepBand[0] + sleepBand[1]) / 2} fill="none" stroke="var(--wash)" strokeWidth={sleepBand[1] - sleepBand[0]} />
          <circle cx={c} cy={c} r={(actBand[0] + actBand[1]) / 2} fill="none" stroke="var(--wash)" strokeWidth={actBand[1] - actBand[0]} />

          {/* hour marks */}
          {Array.from({ length: 24 }, (_, h) => {
            const a = angle(h * 60);
            const major = h % 6 === 0;
            return (
              <g key={h}>
                <circle cx={c + (R + 8) * Math.cos(a)} cy={c + (R + 8) * Math.sin(a)} r={major ? 0 : 1} fill="var(--ink-3)" />
                {major && (
                  <text x={c + (R + 11) * Math.cos(a)} y={c + (R + 11) * Math.sin(a)} dy="0.34em" textAnchor="middle" fontSize={10.5} fontWeight={600} fill="var(--ink-3)">
                    {label(h)}
                  </text>
                )}
              </g>
            );
          })}

          {/* the night's glow, then the stages on top of it */}
          {sleepSpan && <path className="fade-in" d={arc(c, sleepBand[0] - 2, sleepBand[1] + 2, sleepSpan[0], sleepSpan[1])} fill="var(--c-sleep)" opacity={dark ? 0.55 : 0.3} filter={`url(#${uid}-glow)`} />}
          {activity && (
            <g className="fade-in" style={{ animationDelay: "0.25s" }}>
              {runs(calm(activity)).map((r, i) => (act[r.code] ? <path key={i} d={arc(c, actBand[0], actBand[1], angle(240 + r.from * 15), angle(240 + r.from * 15) + ((r.to - r.from) * 15 * TAU) / 1440 - 0.006)} fill={act[r.code]} /> : null))}
            </g>
          )}
          {sleep && (
            <g className="fade-in" style={{ animationDelay: "0.1s" }}>
              {runs(sleep.phases).map((r, i) => {
                const a0 = angle(sleep.startMin + r.from * 5);
                const span = ((r.to - r.from) * 5 * TAU) / 1440;
                const pad = span > 0.02 ? 0.0045 : 0; // a hairline of surface keeps neighbouring stages distinct
                return STAGE[r.code] ? <path key={i} d={arc(c, sleepBand[0], sleepBand[1], a0 + pad, a0 + span - pad)} fill={STAGE[r.code].color} /> : null;
              })}
            </g>
          )}

          {/* heart rate: filled toward the centre, so effort bulges outward */}
          <g className="fade-in" style={{ animationDelay: "0.4s" }}>
            {segs.map((seg, i) => (
              <g key={i}>
                <polygon points={[...seg.map(([m, b]) => pt(m, hrR(b))), ...seg.slice().reverse().map(([m]) => pt(m, hrInner - 2))].join(" ")} fill={`url(#${uid}-hr)`} />
                <polyline points={seg.map(([m, b]) => pt(m, hrR(b))).join(" ")} fill="none" stroke="var(--c-heart)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
              </g>
            ))}
          </g>

          {nowMin != null && (
            <g>
              <circle cx={c + (R + 1) * Math.cos(angle(nowMin))} cy={c + (R + 1) * Math.sin(angle(nowMin))} r={9} fill="var(--ink)" opacity={0.18} />
              <circle cx={c + (R + 1) * Math.cos(angle(nowMin))} cy={c + (R + 1) * Math.sin(angle(nowMin))} r={4.5} fill="var(--ink)" stroke="var(--plane)" strokeWidth={2} />
            </g>
          )}
          {hoverMin != null && <line x1={c + (hrInner - 4) * Math.cos(angle(hoverMin + 2.5))} y1={c + (hrInner - 4) * Math.sin(angle(hoverMin + 2.5))} x2={c + (R + 3) * Math.cos(angle(hoverMin + 2.5))} y2={c + (R + 3) * Math.sin(angle(hoverMin + 2.5))} stroke="var(--ink)" strokeWidth={1} opacity={0.6} pointerEvents="none" />}
        </svg>
      )}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="text-center" style={{ maxWidth: Math.max(120, (hrInner - 6) * 1.75) }}>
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
  const sw = (color: string, shape: "rect" | "line" = "rect") => <span aria-hidden style={{ background: color, width: shape === "line" ? 12 : 8, height: shape === "line" ? 2 : 8, borderRadius: 2, display: "inline-block" }} />;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 text-xs text-ink-2">
      {Object.entries(STAGE).map(([k, s]) => (
        <span key={k} className="flex items-center gap-1.5">
          {sw(s.color)} {s.name.replace(" sleep", "").replace(" in bed", "")}
        </span>
      ))}
      <span className="flex items-center gap-1">
        {sw(act["3"])}
        {sw(act["4"])}
        {sw(act["5"])} <span className="ml-0.5">Movement</span>
      </span>
      {hasHeart ? <span className="flex items-center gap-1.5">{sw("var(--c-heart)", "line")} Heart rate</span> : null}
    </div>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";
import { Sparkline } from "@/components/charts/LineChart";
import { signalAt, type Series } from "@/lib/analytics";
import { WEEKDAYS, fmtClock, weekday, type Day } from "@/lib/dates";
import { METRIC, fmtMetric, type MetricKey, type Units } from "@/lib/metrics";
import type { SleepTimeDoc } from "@/lib/oura/types";
import type { DayEvent } from "@/lib/view";
import { Mark } from "./ui";

/** A week of days to step through. Each shows its readiness as a small arc, so good and rough days read at a glance. */
export function DayStrip({ series, selected, base = "/" }: { series: Series; selected: Day; base?: string }) {
  const last = series.days.length - 1;
  const sel = series.index(selected);
  const end = Math.min(last, Math.max(sel + 3, 6));
  const idx = Array.from({ length: 7 }, (_, k) => end - 6 + k).filter((i) => i >= 0);
  const ready = series.col("readiness");
  const C = 2 * Math.PI * 15;
  const href = (i: number) => (i === last ? base : `${base}?d=${series.days[i]}`);
  return (
    <nav className="flex items-center gap-1" aria-label="Pick a day">
      {idx[0] > 0 ? (
        <Link href={href(Math.max(0, sel - 7))} aria-label="Earlier week" className="grid h-9 w-7 shrink-0 place-items-center rounded-full text-ink-3 no-underline hover:text-ink" scroll={false}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M10 3L5 8l5 5" /></svg>
        </Link>
      ) : null}
      <ol className="grid flex-1 grid-cols-7 gap-1">
        {idx.map((i) => {
          const day = series.days[i];
          const on = i === sel;
          const r = ready[i];
          return (
            <li key={day}>
              <Link href={href(i)} scroll={false} aria-current={on ? "date" : undefined} aria-label={`${day}${r != null ? `, readiness ${r}` : ""}`} className={`flex flex-col items-center gap-1 rounded-2xl py-1.5 no-underline transition-colors ${on ? "bg-wash" : "hover:bg-wash"}`}>
                <span className={`text-[0.6875rem] font-semibold ${on ? "text-ink" : "text-ink-3"}`}>{WEEKDAYS[weekday(day)]}</span>
                <span className="relative grid h-9 w-9 place-items-center">
                  <svg width="36" height="36" viewBox="0 0 36 36" className="absolute inset-0" aria-hidden>
                    <circle cx="18" cy="18" r="15" fill="none" stroke="var(--wash)" strokeWidth="3" />
                    {r != null ? <circle cx="18" cy="18" r="15" fill="none" stroke={on ? "var(--ink)" : "var(--ink-3)"} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(r / 100) * C} ${C}`} transform="rotate(-90 18 18)" /> : null}
                  </svg>
                  <span className={`num text-sm font-semibold ${on ? "text-ink" : "text-ink-2"}`}>{Number(day.slice(8))}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {end < last ? (
        <Link href={href(Math.min(last, sel + 7))} aria-label="Later week" className="grid h-9 w-7 shrink-0 place-items-center rounded-full text-ink-3 no-underline hover:text-ink" scroll={false}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 3l5 5-5 5" /></svg>
        </Link>
      ) : null}
    </nav>
  );
}

function DeltaChip({ verdict, children }: { verdict: -1 | 0 | 1; children: ReactNode }) {
  return (
    <span className={`chip ${verdict > 0 ? "chip-good" : verdict < 0 ? "chip-watch" : ""}`}>
      {verdict !== 0 ? <Mark tone={verdict > 0 ? "good" : "watch"} /> : null}
      {children}
    </span>
  );
}

/** One of Oura's three scores: the number, how it compares with your month, and a track with your normal marked on it. */
export function ScoreMeter({ series, index, metric, label, href, color }: { series: Series; index: number; metric: MetricKey; label: string; href: string; color: string }) {
  const raw = series.col(metric)[index];
  const v = raw ?? series.col(metric)[index - 1];
  const sig = signalAt(series, metric, raw != null ? index : index - 1);
  return (
    <Link href={href} className="tile pressable min-w-0 p-3.5">
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div className="figure mt-1.5 text-[2.6rem]">{v ?? "–"}</div>
      <div className="relative mt-3 h-1.5 rounded-full bg-wash">
        {v != null ? <div className="grow-x absolute inset-y-0 left-0 rounded-full" style={{ width: `${v}%`, background: color }} /> : null}
        {sig ? <div className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-[var(--ink)] opacity-70" style={{ left: `${Math.max(0, Math.min(100, sig.baseline))}%` }} title={`Your 30-day normal: ${Math.round(sig.baseline)}`} /> : null}
      </div>
      <div className="mt-2.5 text-xs text-ink-2">
        {raw == null && v != null ? "from yesterday" : sig ? <span className="num">{`${sig.delta >= 0 ? "+" : "−"}${Math.abs(Math.round(sig.delta))} vs your normal`}</span> : "building your normal"}
      </div>
    </Link>
  );
}

/** A single vital: value, where it sits against your normal, and two weeks of shape. */
export function VitalCard({ series, index, metric, label, href, color, units }: { series: Series; index: number; metric: MetricKey; label?: string; href: string; color: string; units: Units }) {
  const col = series.col(metric);
  const v = col[index];
  const sig = signalAt(series, metric, index);
  if (v == null) return null;
  const pct = sig?.pct != null && Math.abs(sig.pct) >= 0.005 && METRIC[metric].unit !== "degC" && METRIC[metric].unit !== "clock" ? `${sig.pct > 0 ? "+" : "−"}${Math.abs(Math.round(sig.pct * 100))}%` : sig ? fmtMetric(metric, sig.delta, units, { delta: true }) : null;
  return (
    <Link href={href} className="tile pressable flex min-w-0 flex-col p-3.5">
      <div className="text-xs font-medium text-ink-2">{label ?? METRIC[metric].label}</div>
      <div className="figure-sm mt-1.5 text-[1.45rem]">{fmtMetric(metric, v, units)}</div>
      <div className="mt-2 flex items-end justify-between gap-2">
        {metric === "tempDev" ? (
          <DeltaChip verdict={v >= 0.5 ? -1 : 0}>{v >= 0.5 ? "elevated" : v <= -0.5 ? "low" : "in range"}</DeltaChip>
        ) : sig && pct ? (
          <DeltaChip verdict={sig.verdict}>{pct}</DeltaChip>
        ) : (
          <span className="chip">new</span>
        )}
        <Sparkline values={col.slice(Math.max(0, index - 13), index + 1)} color={color} width={72} height={28} />
      </div>
    </Link>
  );
}

const KIND: Record<DayEvent["kind"], { color: string; icon: ReactNode }> = {
  sleep: { color: "var(--c-sleep)", icon: <path d="M11.500 9A5 5 0 0 1 6 3.500 5 5 0 1 0 11.500 9z" /> },
  wake: { color: "var(--c-together)", icon: <><circle cx="8" cy="8" r="2.6" /><path d="M8 2.500v1.200M8 12.300v1.200M2.500 8h1.200M12.300 8h1.200M4.100 4.100l.9.9M11 11l.9.9M11.900 4.100l-.9.9M5 11l-.9.9" /></> },
  nap: { color: "var(--c-sleep)", icon: <path d="M5 5h6l-6 6h6" /> },
  workout: { color: "var(--c-activity)", icon: <path d="M2 8h2.500l1.500-3.500 2.500 7 1.500-3.500H14" /> },
  moment: { color: "var(--c-recovery)", icon: <><circle cx="8" cy="8" r="5" /><circle cx="8" cy="8" r="1.500" /></> },
  tag: { color: "var(--ink-2)", icon: <path d="M3 8.500V3.500h5l5 5-5 5z" /> },
  rest: { color: "var(--c-stress)", icon: <path d="M6 4v8M10 4v8" /> },
};

/** The day in order: when you slept, moved, paused and what you noted. */
export function Timeline({ events }: { events: DayEvent[] }) {
  if (!events.length) return <p className="text-ink-2">Nothing logged for this day.</p>;
  return (
    <ol className="relative">
      <div className="absolute top-3 bottom-3 left-[4.15rem] w-px bg-[var(--rule)]" aria-hidden />
      {events.map((e, i) => (
        <li key={i} className="relative flex items-start gap-3 py-2">
          <span className="num w-12 shrink-0 pt-1 text-right text-xs font-medium text-ink-3">{e.kind === "rest" ? "" : fmtClock(e.min).replace(" ", "")}</span>
          <span className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${KIND[e.kind].color} 22%, var(--card))`, color: KIND[e.kind].color }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{KIND[e.kind].icon}</svg>
          </span>
          <span className="min-w-0 pt-0.5">
            <span className="block font-semibold leading-tight">{e.title}</span>
            {e.detail ? <span className="block text-sm text-ink-2">{e.detail}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

const ADVICE: Record<string, string> = {
  improve_efficiency: "Oura suggests tightening your time in bed to improve efficiency.",
  earlier_bedtime: "You have been running late; Oura suggests an earlier night.",
  later_bedtime: "Oura suggests turning in a little later than you have been.",
  earlier_wake_up_time: "Oura suggests getting up earlier to steady your rhythm.",
  later_wake_up_time: "Oura suggests a later wake-up when you can.",
  follow_optimal_bedtime: "You are on rhythm. Keep to this window.",
};
const WAITING: Record<string, string> = {
  not_enough_nights: "Oura needs more nights before it can suggest a bedtime.",
  not_enough_recent_nights: "Oura needs a few more recent nights to suggest a bedtime.",
  bad_sleep_quality: "Recent sleep has been too unsettled for Oura to suggest a bedtime.",
};

/** Oura's bedtime guidance for tonight, with how your own recent bedtimes compare. */
export function BedtimeCard({ doc, recentBed }: { doc: SleepTimeDoc; recentBed: number | null }) {
  const w = doc.optimal_bedtime;
  if (!w) return <p className="text-sm text-ink-2">{WAITING[doc.status ?? ""] ?? "No bedtime guidance today."}</p>;
  const from = w.start_offset / 60, to = w.end_offset / 60;
  const off = recentBed != null ? Math.round(recentBed - (from + to) / 2) : null;
  return (
    <div>
      <div className="figure text-[2.1rem]">
        {fmtClock(from).replace(" ", "")} <span className="text-ink-3">to</span> {fmtClock(to).replace(" ", "")}
      </div>
      <p className="mt-2 text-sm text-ink-2">
        {ADVICE[doc.recommendation ?? ""] ?? "Oura's ideal bedtime window for you."}
        {off != null && Math.abs(off) >= 15 ? ` This week you have averaged ${fmtClock(recentBed!)}, ${Math.abs(off)} minutes ${off > 0 ? "after" : "before"} the middle of it.` : ""}
      </p>
    </div>
  );
}

export function BatteryChip({ level, charging }: { level: number | null; charging: boolean }) {
  if (level == null) return null;
  const low = level <= 20 && !charging;
  return (
    <Link href="/ring" className={`chip no-underline ${low ? "chip-watch" : ""}`} aria-label={`Ring battery ${level}%${charging ? ", charging" : ""}`}>
      <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden>
        <rect x="0.5" y="0.5" width="15" height="9" rx="2.500" fill="none" stroke="currentColor" opacity="0.6" />
        <rect x="2" y="2" width={Math.max(1, (level / 100) * 12)} height="6" rx="1.200" fill="currentColor" />
        <rect x="16.500" y="3" width="1.500" height="4" rx="0.700" fill="currentColor" opacity="0.6" />
      </svg>
      <span className="num">{level}%</span>
      {charging ? <span>charging</span> : null}
    </Link>
  );
}


const TAU = Math.PI * 2;
/** SVG path for an arc that starts at twelve o'clock and runs clockwise through `frac` of the circle. */
function arcPath(r: number, frac: number): string {
  const f = Math.max(0.001, Math.min(0.9999, frac));
  const a = f * TAU - Math.PI / 2;
  const x = 50 + r * Math.cos(a), y = 50 + r * Math.sin(a);
  return `M50 ${50 - r}A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)}`;
}

/**
 * One score as a ring of light: the arc is the score, the small notch is your 30-day normal.
 * Used large for the day's lead score and small for the other two.
 */
export function ScoreOrb({ series, index, metric, label, href, color, size = "lg", tag = "" }: { series: Series; index: number; metric: MetricKey; label: string; href: string; color: string; size?: "lg" | "sm"; tag?: string }) {
  const raw = series.col(metric)[index];
  const at = raw != null ? index : index - 1;
  const v = raw ?? series.col(metric)[index - 1] ?? null;
  const sig = signalAt(series, metric, at);
  const big = size === "lg";
  const r = big ? 44 : 42;
  const w = big ? 5.5 : 8;
  const id = `orb-${metric}${tag}`;
  const notch = sig ? (Math.max(0, Math.min(100, sig.baseline)) / 100) * TAU - Math.PI / 2 : null;
  const delta = sig ? Math.round(sig.delta) : null;
  return (
    <Link href={href} className={`pressable block rounded-full no-underline ${big ? "mx-auto w-[min(72vw,17rem)]" : "w-full"}`} aria-label={`${label} ${v ?? "not available"}${delta != null ? `, ${delta >= 0 ? "up" : "down"} ${Math.abs(delta)} against your normal` : ""}`}>
      <div className="orb" style={{ ["--orb" as string]: color }}>
        {big ? <div className="orb-core" aria-hidden /> : null}
        <svg viewBox="0 0 100 100" aria-hidden>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={color} />
              <stop offset="1" stopColor={color} stopOpacity={0.55} />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--ink)" strokeOpacity={0.08} strokeWidth={w} />
          {v != null ? (
            <>
              {big ? <path className="orb-glow" d={arcPath(r, v / 100)} fill="none" stroke={color} strokeWidth={w + 3} strokeLinecap="round" /> : null}
              <path className="draw" pathLength={1} style={{ ["--len" as string]: 1 }} d={arcPath(r, v / 100)} fill="none" stroke={`url(#${id})`} strokeWidth={w} strokeLinecap="round" />
            </>
          ) : null}
          {notch != null ? <line x1={50 + (r - w / 2 - 1.5) * Math.cos(notch)} y1={50 + (r - w / 2 - 1.5) * Math.sin(notch)} x2={50 + (r + w / 2 + 1.5) * Math.cos(notch)} y2={50 + (r + w / 2 + 1.5) * Math.sin(notch)} stroke="var(--ink)" strokeWidth={big ? 1.1 : 1.8} strokeLinecap="round" opacity={0.85} /> : null}
        </svg>
        <div className="relative text-center">
          {big ? <div className="text-sm font-semibold text-ink-2">{label}</div> : null}
          <div className={`figure count-up ${big ? "text-[5.25rem] leading-[0.95]" : "text-[1.65rem]"}`}>{v ?? "–"}</div>
          {big ? <div className="num mt-1 text-sm text-ink-2">{raw == null && v != null ? "from yesterday" : delta != null ? (delta === 0 ? "right on your normal" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} vs your normal`) : "building your normal"}</div> : null}
        </div>
      </div>
      {big ? null : (
        <div className="mt-2 text-center">
          <div className="text-xs font-semibold text-ink">{label}</div>
          <div className="num text-[0.6875rem] text-ink-3">{delta != null ? (delta === 0 ? "on normal" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`) : " "}</div>
        </div>
      )}
    </Link>
  );
}

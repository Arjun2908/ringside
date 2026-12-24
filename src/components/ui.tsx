import Link from "next/link";
import type { ReactNode } from "react";
import { RANGES, type RangeId } from "@/lib/view";

export function PageHead({ title, dek, aside }: { title: string; dek?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-3xl lg:text-4xl">{title}</h1>
        {dek ? <p className="dek mt-2 text-lg leading-snug text-ink-2">{dek}</p> : null}
      </div>
      {aside}
    </header>
  );
}

/** A page section: a hairline, a heading, optional explanatory line. No boxes. */
export function Section({ title, hint, aside, children, id }: { title: string; hint?: ReactNode; aside?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="border-t border-rule py-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <h2>{title}</h2>
          {hint ? <p className="dek mt-0.5 text-sm text-ink-2">{hint}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function RangeTabs({ current, base, params = {}, options }: { current: RangeId; base: string; params?: Record<string, string | undefined>; options?: RangeId[] }) {
  const list = RANGES.filter((r) => !options || options.includes(r.id));
  const href = (id: string) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    q.set("range", id);
    return `${base}?${q.toString()}`;
  };
  return (
    <nav className="tabs" aria-label="Time range">
      {list.map((r) => (
        <Link key={r.id} href={href(r.id)} aria-current={r.id === current ? "true" : undefined} scroll={false} prefetch={false}>
          {r.label}
        </Link>
      ))}
    </nav>
  );
}

/** A headline figure with its label and a line of context. Sits in a hairline-divided row, not a card. */
export function Stat({ label, value, sub, tone, children }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "watch"; children?: ReactNode }) {
  return (
    <div className="min-w-0 py-1">
      <div className="text-sm text-ink-2">{label}</div>
      <div className="mt-0.5 flex items-baseline gap-2">
        <span className="text-2xl font-semibold leading-none tracking-tight">{value}</span>
        {children}
      </div>
      {sub ? (
        <div className="mt-1 flex items-center gap-1 text-sm text-ink-2">
          {tone ? <Mark tone={tone} /> : null}
          <span>{sub}</span>
        </div>
      ) : null}
    </div>
  );
}

/** Row of stats separated by hairlines; wraps to two columns on phones. */
export function StatRow({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  const cls = cols === 2 ? "grid-cols-2" : cols === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4";
  return <div className={`grid ${cls} gap-x-6 gap-y-5`}>{children}</div>;
}

/** Status never rides on color alone: an icon shape plus the words beside it. */
export function Mark({ tone }: { tone: "good" | "watch" | "note" }) {
  if (tone === "good")
    return (
      <svg width="14" height="14" viewBox="0 0 14 14" aria-label="Good" role="img" className="shrink-0">
        <circle cx="7" cy="7" r="7" fill="var(--good)" />
        <path d="M4 7.2l2 2 4-4.4" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (tone === "watch")
    return (
      <svg width="14" height="14" viewBox="0 0 14 14" aria-label="Worth a look" role="img" className="shrink-0">
        <path d="M7 1l6.5 12h-13z" fill="var(--warn)" />
        <path d="M7 5.4v3.4" stroke="#0b0b0b" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="7" cy="10.8" r="0.85" fill="#0b0b0b" />
      </svg>
    );
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-label="Note" role="img" className="shrink-0">
      <circle cx="7" cy="7" r="6.25" fill="none" stroke="var(--ink-2)" strokeWidth="1.5" />
      <circle cx="7" cy="7" r="2" fill="var(--ink-2)" />
    </svg>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border-t border-rule py-10">
      <p className="font-medium">{title}</p>
      {children ? <div className="dek mt-1 text-ink-2">{children}</div> : null}
    </div>
  );
}

/** Small bar showing where a value sits against your normal range (±2 SD shown, ±1 SD shaded). */
export function ZBar({ z, verdict }: { z: number | null; verdict: -1 | 0 | 1 }) {
  const pos = z == null ? 50 : 50 + Math.max(-2.4, Math.min(2.4, z)) * 20;
  const color = verdict > 0 ? "var(--good)" : verdict < 0 ? "var(--warn)" : "var(--ink-2)";
  return (
    <div className="relative h-4 w-full min-w-16" aria-hidden>
      <div className="absolute inset-x-0 top-1/2 h-px bg-[var(--axis)]" />
      <div className="absolute top-1 bottom-1 rounded-sm bg-[var(--muted)] opacity-40" style={{ left: "30%", right: "30%" }} />
      <div className="absolute top-0 bottom-0 w-px bg-[var(--axis)]" style={{ left: "50%" }} />
      <div className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--plane)]" style={{ left: `${pos}%`, background: color }} />
    </div>
  );
}

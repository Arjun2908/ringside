import Link from "next/link";
import type { ReactNode } from "react";
import { RANGES, type RangeId } from "@/lib/view";

export type Area = "today" | "sleep" | "recovery" | "stress" | "activity" | "heart" | "insight" | "together" | "you";

/**
 * Top of a page: the colored atmosphere behind it, an optional way back to the hub,
 * the title, and one sentence that states the finding before any chart does.
 */
export function PageHead({ title, dek, aside, area = "insight", back }: { title: string; dek?: ReactNode; aside?: ReactNode; area?: Area; back?: { href: string; label: string } }) {
  return (
    <>
      <div className="atmo" data-area={area} aria-hidden />
      <header className="relative pb-1">
        {back ? (
          <Link href={back.href} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-ink-2 no-underline hover:text-ink lg:hidden">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M10 3L5 8l5 5" />
            </svg>
            {back.label}
          </Link>
        ) : null}
        <h1 className="text-[2.15rem] lg:text-[2.6rem]">{title}</h1>
        {dek ? <p className="dek mt-2 text-[1.02rem] leading-snug text-ink-2">{dek}</p> : null}
        {aside ? <div className="mt-4">{aside}</div> : null}
      </header>
    </>
  );
}

/** A titled card. The unit every page is built from. The explanation stays folded until asked for. */
export function Section({ title, hint, aside, children, id, flush }: { title?: string; hint?: ReactNode; aside?: ReactNode; children: ReactNode; id?: string; flush?: boolean }) {
  return (
    <section id={id} className={`card min-w-0 ${flush ? "" : "card-pad"}`}>
      {title || aside ? (
        <div className={`${flush ? "card-pad mb-0 pb-1" : "mb-3.5"}`}>
          {hint ? (
            <details className="info">
              <summary>
                {title ? <h2>{title}</h2> : null}
                <span className="info-dot" aria-label="What this shows">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
                    <path d="M7 6.3v3.6M7 4.1v.1" />
                  </svg>
                </span>
                {aside ? <span className="ml-auto">{aside}</span> : null}
              </summary>
              <p className="dek mt-2 text-sm leading-snug text-ink-2">{hint}</p>
            </details>
          ) : (
            <div className="flex items-center justify-between gap-3">
              {title ? <h2>{title}</h2> : null}
              {aside}
            </div>
          )}
        </div>
      ) : null}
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
          {r.short}
        </Link>
      ))}
    </nav>
  );
}

/** A headline figure in its own small tile, with one line of context. */
export function Stat({ label, value, sub, tone, children }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "watch"; children?: ReactNode }) {
  return (
    <div className="tile min-w-0 p-3.5">
      <div className="text-xs font-medium leading-tight text-ink-2">{label}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="figure-sm text-[1.6rem]">{value}</span>
        {children}
      </div>
      {sub ? (
        <div className="mt-1.5 flex items-start gap-1 text-xs leading-snug text-ink-2">
          {tone ? (
            <span className="mt-px">
              <Mark tone={tone} />
            </span>
          ) : null}
          <span>{sub}</span>
        </div>
      ) : null}
    </div>
  );
}

export function StatRow({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  const cls = cols === 2 ? "grid-cols-2" : cols === 3 ? "grid-cols-3" : "grid-cols-2 lg:grid-cols-4";
  return <div className={`grid ${cls} gap-2.5`}>{children}</div>;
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
    <div className="card card-pad py-10 text-center">
      <p className="display text-lg">{title}</p>
      {children ? <div className="dek mx-auto mt-1.5 text-ink-2">{children}</div> : null}
    </div>
  );
}

/** Where a value sits in your normal range: the pill is ±1 SD, the dot is today. */
export function ZBar({ z, verdict }: { z: number | null; verdict: -1 | 0 | 1 }) {
  const pos = z == null ? 50 : 50 + Math.max(-2.4, Math.min(2.4, z)) * 20;
  const color = verdict > 0 ? "var(--good)" : verdict < 0 ? "var(--warn)" : "var(--ink-2)";
  return (
    <div className="relative h-4 w-full min-w-16" aria-hidden>
      <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-[var(--wash)]" />
      <div className="absolute top-1/2 h-[7px] -translate-y-1/2 rounded-full bg-[var(--muted)] opacity-60" style={{ left: "30%", right: "30%" }} />
      <div className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--plane)]" style={{ left: `calc(6px + (100% - 12px) * ${(pos / 100).toFixed(3)})`, background: color }} />
    </div>
  );
}

/** A row that leads somewhere: used in hubs and settings lists. */
export function RowLink({ href, title, detail, icon, trailing }: { href: string; title: string; detail?: ReactNode; icon?: ReactNode; trailing?: ReactNode }) {
  return (
    <Link href={href} className="pressable flex items-center gap-3 rounded-[var(--r-md)] px-3 py-3">
      {icon ? <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-wash text-ink">{icon}</span> : null}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight">{title}</span>
        {detail ? <span className="mt-0.5 block truncate text-sm text-ink-2">{detail}</span> : null}
      </span>
      {trailing}
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--ink-3)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
        <path d="M6 3l5 5-5 5" />
      </svg>
    </Link>
  );
}

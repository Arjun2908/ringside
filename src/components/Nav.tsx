"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BODY, INSIGHTS, TABS, YOU } from "@/lib/nav";

const ICONS: Record<string, React.ReactNode> = {
  "/": (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  "/body": <path d="M3 12h3.5l2-5 3.5 10 2.5-7 1.5 2H21" />,
  "/insights": (
    <>
      <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V17h5v-1.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" />
      <path d="M10 20.5h4" />
    </>
  ),
  "/together": (
    <>
      <circle cx="9" cy="12" r="5.5" />
      <circle cx="15" cy="12" r="5.5" />
    </>
  ),
  "/you": (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.200 1.900 7 5.500" />
    </>
  ),
};

export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <path d="M12 3.5a8.500 8.500 0 1 0 8.500 8.500" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="19.2" cy="6.2" r="2.1" fill="var(--c-activity)" />
      </svg>
      <span className="display text-xl font-medium">Ringside</span>
    </span>
  );
}

export function Nav({ name }: { name: string }) {
  const path = usePathname();
  const on = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
  const tabOn = (match: readonly string[]) => match.some(on);
  const side = (items: { href: string; label: string }[]) =>
    items.map((n) => (
      <Link key={n.href} href={n.href} aria-current={on(n.href) ? "page" : undefined} className={`rounded-lg px-3 py-1.5 no-underline transition-colors ${on(n.href) ? "bg-wash font-semibold text-ink" : "text-ink-2 hover:text-ink"}`}>
        {n.label}
      </Link>
    ));
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col overflow-y-auto border-r border-rule px-4 py-6 lg:flex">
        <Link href="/" className="px-3 no-underline">
          <Wordmark />
        </Link>
        <nav className="mt-7 flex flex-col gap-0.5" aria-label="Sections">
          {side([{ href: "/", label: "Today" }])}
          <p className="mt-5 mb-1 px-3 text-xs font-semibold text-ink-3">Body</p>
          {side(BODY)}
          <p className="mt-5 mb-1 px-3 text-xs font-semibold text-ink-3">Insights</p>
          {side(INSIGHTS)}
          <p className="mt-5 mb-1 px-3 text-xs font-semibold text-ink-3">Shared</p>
          {side([{ href: "/together", label: "Together" }])}
          <p className="mt-5 mb-1 px-3 text-xs font-semibold text-ink-3">You</p>
          {side(YOU)}
        </nav>
        <div className="mt-auto px-3 pt-6 text-sm text-ink-2">
          <div className="truncate">Signed in as {name}</div>
          <form action="/api/auth/logout" method="post">
            <button className="link mt-1 cursor-pointer bg-transparent p-0 text-sm text-ink-2">Sign out</button>
          </form>
        </div>
      </aside>

      <nav className="fixed inset-x-0 bottom-0 z-40 px-3 lg:hidden" style={{ paddingBottom: "max(0.6rem, env(safe-area-inset-bottom))" }} aria-label="Sections">
        <ul className="glass mx-auto grid max-w-md grid-cols-5 rounded-[26px] border border-rule p-1.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.55)]">
          {TABS.map((t) => {
            const active = tabOn(t.match);
            return (
              <li key={t.href}>
                <Link href={t.href} aria-current={active ? "page" : undefined} className={`flex flex-col items-center gap-0.5 rounded-[20px] py-1.5 text-[0.6875rem] font-semibold no-underline transition-colors ${active ? "bg-wash text-ink" : "text-ink-3"}`}>
                  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    {ICONS[t.href]}
                  </svg>
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

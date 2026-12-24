"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "@/lib/nav";

const ICONS: Record<string, React.ReactNode> = {
  "/": (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  "/sleep": <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" />,
  "/trends": <path d="M4 17l5-6 4 3 7-8" />,
  "/together": (
    <>
      <circle cx="9" cy="12" r="5.5" />
      <circle cx="15" cy="12" r="5.5" />
    </>
  ),
  "/more": (
    <>
      <path d="M5 7h14M5 12h14M5 17h14" />
    </>
  ),
};
const TABS = ["/", "/sleep", "/trends", "/together", "/more"];

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
        <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="19.2" cy="6.2" r="2.1" fill="var(--s2)" />
      </svg>
      <span className="display text-xl">Ringside</span>
    </span>
  );
}

export function Nav({ name }: { name: string }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
  const inTabs = TABS.slice(0, 4).some(active);
  return (
    <>
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col border-r border-rule px-5 py-6 lg:flex">
        <Link href="/" className="no-underline">
          <Wordmark />
        </Link>
        <nav className="mt-8 flex flex-col gap-0.5" aria-label="Sections">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined} className={`rounded-md px-2.5 py-1.5 no-underline ${active(n.href) ? "bg-wash font-semibold" : "text-ink-2 hover:bg-wash hover:text-ink"}`}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto text-sm text-ink-2">
          <div className="truncate">Signed in as {name}</div>
          <form action="/api/auth/logout" method="post">
            <button className="link mt-1 cursor-pointer bg-transparent p-0 text-sm text-ink-2">Sign out</button>
          </form>
        </div>
      </aside>

      <header className="flex items-center justify-between px-4 pt-4 lg:hidden">
        <Link href="/" className="no-underline">
          <Wordmark />
        </Link>
      </header>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-plane/95 backdrop-blur lg:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }} aria-label="Sections">
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {TABS.map((href) => {
            const on = href === "/more" ? !inTabs : active(href);
            const label = href === "/more" ? "More" : NAV.find((n) => n.href === href)!.label;
            return (
              <li key={href}>
                <Link href={href} aria-current={on ? "page" : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-xs no-underline ${on ? "font-semibold text-ink" : "text-ink-2"}`}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={on ? 2 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    {ICONS[href]}
                  </svg>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

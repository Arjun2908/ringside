import Link from "next/link";
import { PageHead } from "@/components/ui";
import { NAV } from "@/lib/nav";
import { requireUser } from "@/lib/session";

export const metadata = { title: "More" };

export default async function More() {
  const user = await requireUser();
  return (
    <>
      <PageHead title="Everything" />
      <ul className="border-t border-rule">
        {NAV.map((n) => (
          <li key={n.href} className="border-b border-rule">
            <Link href={n.href} className="block py-3 no-underline hover:bg-wash">
              <span className="font-medium">{n.label}</span>
              <span className="block text-sm text-ink-2">{n.blurb}</span>
            </Link>
          </li>
        ))}
      </ul>
      <form action="/api/auth/logout" method="post" className="mt-6 flex items-center gap-3 text-sm text-ink-2">
        <span>Signed in as {user.name}</span>
        <button className="btn btn-sm">Sign out</button>
      </form>
    </>
  );
}

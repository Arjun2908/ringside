import { cookies } from "next/headers";
import { setTheme } from "@/app/actions";
import { PageHead, RowLink, Section } from "@/components/ui";
import { getDb } from "@/lib/db";
import type { RingConfigDoc } from "@/lib/oura/types";
import { requireUser } from "@/lib/session";
import { loadRaw } from "@/lib/store";
import { getStatus } from "@/lib/sync";
import { loadBatteryStatus, loadView } from "@/lib/view";
import { ringName } from "@/lib/ring";

export const metadata = { title: "You" };

export default async function You() {
  const user = await requireUser();
  const view = await loadView(user);
  const db = await getDb();
  const [rings, battery, status] = await Promise.all([loadRaw<RingConfigDoc>(db, user.id, "ring_configuration"), loadBatteryStatus(user.id, view.today), getStatus(db, user.id)]);
  const ring = rings[rings.length - 1];
  const theme = (await cookies()).get("rs_theme")?.value ?? "dark";
  const p = user.profile ?? {};
  const facts = [p.age != null ? `${p.age} years` : null, p.height != null ? (view.units === "us" ? `${Math.floor((p.height * 39.37) / 12)}′${Math.round((p.height * 39.37) % 12)}″` : `${Math.round(p.height * 100)} cm`) : null, p.weight != null ? (view.units === "us" ? `${Math.round(p.weight * 2.2046)} lb` : `${Math.round(p.weight)} kg`) : null].filter(Boolean);
  return (
    <>
      <PageHead title={user.name || "You"} area="you" dek={facts.length ? `${facts.join(", ")}, as recorded in your Oura profile.` : undefined} />
      <Section flush>
        <div className="p-2">
          <RowLink href="/ring" title="Ring" detail={ring ? `${ringName(ring)}${battery.level != null ? `, battery ${battery.level}%${battery.charging ? ", charging" : ""}` : ""}` : battery.level != null ? `Battery ${battery.level}%` : "Battery, charging habits and hardware"} />
          <RowLink href="/settings" title="Settings" detail={user.isDemo ? "Sample account" : status.lastError ? "Sync needs attention" : status.backfillDone ? "Connected, history complete" : "Connected, importing history"} />
          <RowLink href="/together" title="Sharing" detail="Who can see what" />
        </div>
      </Section>
      <Section title="Appearance" hint="Dark by default. Auto follows your phone.">
        <form action={setTheme} className="tabs">
          {[["dark", "Dark"], ["light", "Light"], ["auto", "Auto"]].map(([v, label]) => (
            <button key={v} name="theme" value={v} aria-pressed={theme === v}>
              {label}
            </button>
          ))}
        </form>
      </Section>
      <form action="/api/auth/logout" method="post">
        <button className="btn w-full">Sign out</button>
      </form>
    </>
  );
}

import Link from "next/link";
import { deleteEverything, saveProfile } from "@/app/actions";
import { SyncNow } from "@/components/SyncNow";
import { PageHead, Section } from "@/components/ui";
import { fmtDay, fmtDuration } from "@/lib/dates";
import { dbKind, getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/session";
import { getStatus } from "@/lib/sync";
import { loadView } from "@/lib/view";

export const metadata = { title: "Settings" };

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const status = await getStatus(await getDb(), user.id);
  const kind = await dbKind();
  const target = user.settings?.sleepTargetMin;

  return (
    <>
      <PageHead title="Settings" area="you" back={{ href: "/you", label: "You" }} />

      <Section title="You">
        <form action={saveProfile} className="grid max-w-xl gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-ink-2">
            Name
            <input className="field text-ink" name="name" defaultValue={user.name} maxLength={40} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-ink-2">
            Units
            <select className="field text-ink" name="units" defaultValue={view.units}>
              <option value="us">Miles and °F</option>
              <option value="metric">Kilometres and °C</option>
            </select>
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="text-sm text-ink-2">Nightly sleep need</legend>
            <label className="mt-1.5 flex items-center gap-2">
              <input type="checkbox" name="sleepAuto" defaultChecked={!target} className="h-4 w-4 accent-[var(--ink)]" />
              Work it out from my data {view.need.basis !== "set" ? <span className="text-ink-2">(currently {fmtDuration(view.need.minutes)}{view.need.basis === "default" ? ", a default until there is more history" : ""})</span> : null}
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm text-ink-2">
              or set it to
              <input className="field num w-24 text-ink" type="number" name="sleepHours" step="0.25" min="5" max="11" defaultValue={target ? target / 60 : 8} />
              hours
            </label>
          </fieldset>
          <label className="flex flex-col gap-1 text-sm text-ink-2">
            Daily step goal
            <input className="field num text-ink" type="number" name="stepGoal" min="1000" max="50000" step="500" defaultValue={view.stepGoal} />
          </label>
          <div className="sm:col-span-2">
            <button className="btn btn-solid">Save</button>
          </div>
        </form>
      </Section>

      <Section title="Oura connection">
        {user.isDemo ? (
          <div className="grid gap-3">
            <p className="dek text-ink-2">This is the sample account, so there is no Oura connection. Sign out and choose &ldquo;Sign in with Oura&rdquo; to use your own ring.</p>
            <div className="flex flex-wrap gap-3">
              <form action="/api/auth/demo?as=a" method="post"><button className="btn btn-sm">View as Alex</button></form>
              <form action="/api/auth/demo?as=b" method="post"><button className="btn btn-sm">View as Sam</button></form>
            </div>
          </div>
        ) : (
          <div className="grid max-w-xl gap-3">
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
              <dt className="text-ink-2">Status</dt>
              <dd>{status.connected ? (status.lastError ? "Needs attention" : "Connected") : "Not connected"}</dd>
              <dt className="text-ink-2">Last synced</dt>
              <dd>{status.lastSyncAt ? new Date(status.lastSyncAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC" : "Never"}</dd>
              <dt className="text-ink-2">History</dt>
              <dd>{status.backfillDone ? `Complete, back to ${status.earliestDay ? fmtDay(status.earliestDay, { year: true }) : "the start"}` : status.reachedDay ? `Importing, reached ${fmtDay(status.reachedDay, { year: true })}` : "Not started"}</dd>
              {status.skipped.length ? (
                <>
                  <dt className="text-ink-2">Unavailable</dt>
                  <dd>{status.skipped.map((t) => t.replace(/_/g, " ")).join(", ")}. Oura refused these, usually because the scope was not granted at sign-in. Signing in again and allowing everything fixes it.</dd>
                </>
              ) : null}
            </dl>
            <div className="flex flex-wrap items-center gap-3">
              <SyncNow />
              <a className="btn" href="/api/auth/login">Sign in with Oura again</a>
            </div>
            <p className="text-sm text-ink-2">Sleep and readiness reach Oura&rsquo;s servers when you open the Oura app, so a morning sync here works best after that.</p>
          </div>
        )}
      </Section>

      <Section title="Sharing and appearance" hint="Who can see what is managed on the Together page. Theme lives under You.">
        <div className="flex flex-wrap gap-3">
          <Link className="btn" href="/together">Open Together</Link>
          <Link className="btn" href="/you">Appearance</Link>
        </div>
      </Section>

      <Section title="Your data" hint="Everything shown in this app is derived from documents fetched from Oura's API and stored in your own database.">
        <div className="flex flex-wrap gap-3">
          <a className="btn" href="/api/export?format=csv">Download daily metrics (CSV)</a>
          <a className="btn" href="/api/export?format=json">Download as JSON</a>
        </div>
        <p className="mt-3 text-sm text-ink-2">
          Storage: {kind === "postgres" ? "Postgres" : "embedded database on this machine (set DATABASE_URL for a real one)"}. Sign-in: {env.ouraConfigured ? "Oura OAuth" : "not configured"}.
        </p>
      </Section>

      <Section title="Delete everything" hint="Removes your account here, every stored document and metric, your experiments, and the Oura tokens. Your data in Oura itself is untouched. This cannot be undone.">
        {q.delete === "unconfirmed" ? <p className="mb-3 border-l-2 border-[var(--crit)] pl-3" role="alert">Nothing was deleted. Type the word delete to confirm.</p> : null}
        <form action={deleteEverything} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm text-ink-2">
            Type &ldquo;delete&rdquo; to confirm
            <input className="field text-ink" name="confirm" autoComplete="off" />
          </label>
          <button className="btn btn-danger">Delete my data</button>
        </form>
      </Section>

      <p className="dek px-1 text-sm text-ink-3">
        Ringside is a personal project and is not affiliated with, endorsed by or supported by Oura. It shows patterns in wearable data and is not medical advice.
      </p>
    </>
  );
}

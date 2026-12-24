import { acceptInvite, createInvite, leaveTogether, saveSharing } from "@/app/actions";
import { LineChart } from "@/components/charts/LineChart";
import { RangeChart } from "@/components/charts/RangeChart";
import { PageHead, RangeTabs, Section, Stat } from "@/components/ui";
import { makeSeries, rolling, together } from "@/lib/analytics";
import { bucket } from "@/lib/aggregate";
import { fmtDayLong, fmtDuration } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { households } from "@/lib/db/schema";
import { baseUrl } from "@/lib/env";
import { metricFmt } from "@/lib/fmt";
import { SHARING, getPartner, sharedBy } from "@/lib/household";
import { METRIC, fmtMetric, type MetricKey } from "@/lib/metrics";
import { requireUser } from "@/lib/session";
import { loadSharedRows, loadView, parseRange, shareKeyFor } from "@/lib/view";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";

export const metadata = { title: "Together" };

const SYNC_TEXT: Partial<Record<MetricKey, [string, string]>> = {
  sleepScore: ["Your good and bad nights tend to land together", "Your sleep quality runs independently"],
  totalSleep: ["You tend to get long and short nights together", "How long each of you sleeps is unrelated"],
  readiness: ["You tend to feel ready, or not, on the same days", "Your readiness runs independently"],
  hrv: ["Your HRV rises and falls together", "Your HRV moves independently"],
  stressMin: ["Stressful days tend to be shared", "Your stressful days are your own"],
  steps: ["You tend to be active on the same days", "Your active days do not line up"],
  bedStart: ["Late nights are usually late for both of you", "Your bedtimes move independently"],
};

function SharingForm({ mine, partnerName }: { mine: Record<string, boolean>; partnerName?: string }) {
  return (
    <form action={saveSharing} className="grid max-w-xl gap-1">
      {SHARING.map((sh) => (
        <label key={sh.key} className="flex cursor-pointer items-start gap-3 border-b border-rule py-2.5">
          <input type="checkbox" name={sh.key} defaultChecked={mine[sh.key]} className="mt-1 h-4 w-4 accent-[var(--ink)]" />
          <span>
            <span className="font-medium">{sh.label}</span>
            <span className="block text-sm text-ink-2">{sh.detail}</span>
          </span>
        </label>
      ))}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn btn-solid">Save what I share</button>
        <span className="text-sm text-ink-2">{partnerName ? `${partnerName} sees only what is ticked.` : "Applies once someone joins you."} Tags and score breakdowns are never shared.</span>
      </div>
    </form>
  );
}

export default async function Together({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const partner = await getPartner(db, user);
  const mine = sharedBy(user);

  if (!partner) {
    const [house] = user.householdId ? await db.select().from(households).where(eq(households.id, user.householdId)) : [];
    const h = await headers();
    const origin = baseUrl(new Request(`${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost"}/`, { headers: h }));
    return (
      <>
        <PageHead title="Together" area="together" dek="Link two accounts to see your days side by side: who slept, who is run down, whether your rough nights coincide. Each person chooses exactly what the other can see." />
        {q.invite === "invalid" ? <p className="mb-4 border-l-2 border-[var(--crit)] pl-3" role="alert">That invite code is not valid, or was already used. Ask for a fresh one.</p> : null}
        {q.invite === "full" ? <p className="mb-4 border-l-2 border-[var(--crit)] pl-3" role="alert">That pair already has two people.</p> : null}
        <Section title="Invite your partner" hint="They sign in with their own Oura account and their own membership. An invite works once.">
          {house ? (
            <div className="grid max-w-xl gap-2">
              <p>Send them this link:</p>
              <p className="num break-all rounded-md border border-rule bg-raised px-3 py-2 text-sm">{origin}/signin?invite={house.inviteCode}</p>
              <p className="text-sm text-ink-2">Or have them sign in and enter the code <strong className="num text-ink">{house.inviteCode}</strong> on this page.</p>
            </div>
          ) : (
            <form action={createInvite}>
              <button className="btn btn-solid">Create an invite link</button>
            </form>
          )}
        </Section>
        <Section title="Have a code?">
          <form action={acceptInvite} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm text-ink-2">
              Invite code
              <input className="field num text-ink" name="code" required autoComplete="off" />
            </label>
            <button className="btn">Join</button>
          </form>
        </Section>
        <Section title="What you will share" hint="Nothing is shared until you tick it.">
          <SharingForm mine={mine} />
        </Section>
      </>
    );
  }

  const theirs = sharedBy(partner);
  const view = await loadView(user);
  const range = parseRange(q.range, "30");
  const sharedRows = await loadSharedRows(partner, theirs);
  const to = view.series.days[view.series.days.length - 1];
  const start = view.series.days[0] > (sharedRows[0]?.day ?? to) ? view.series.days[0] : (sharedRows[0]?.day ?? view.series.days[0]);
  const a = makeSeries(view.series.rows.filter((r) => r != null), start, to);
  const b = makeSeries(sharedRows, start, to);
  const n = a.days.length;
  const from = range.days ? Math.max(0, n - range.days) : 0;
  const days = a.days.slice(from);
  const cut = <T,>(c: T[]) => c.slice(from);
  const aw = makeSeries(a.rows.slice(from).filter((r) => r != null), days[0], to);
  const bw = makeSeries(b.rows.slice(from).filter((r) => r != null), days[0], to);
  const t = together(aw, bw);
  const u = view.units;
  const me = "You";
  const them = partner.name || "Partner";
  const ia = a.last("totalSleep") >= 0 ? a.last("totalSleep") : n - 1;
  const hidden = SHARING.filter((sh) => !theirs[sh.key]);
  const bk = bucket(days, 62);

  const rowsToday: { key: MetricKey; label: string; index: number }[] = [
    { key: "readiness", label: "Readiness", index: ia },
    { key: "sleepScore", label: "Sleep score", index: ia },
    { key: "totalSleep", label: "Time asleep", index: ia },
    { key: "bedStart", label: "Went to bed", index: ia },
    { key: "hrv", label: "Overnight HRV", index: ia },
    { key: "lowHr", label: "Lowest heart rate", index: ia },
    { key: "steps", label: "Steps, day before", index: ia - 1 },
    { key: "stressMin", label: "Stressed time, day before", index: ia - 1 },
  ];
  const who = t.nights ? (t.first.a > t.first.b ? me : them) : null;
  const dek = t.nights && theirs.sleep
    ? `Over ${range.days ? `the last ${range.label}` : "your shared history"} you were in bed at the same time for ${fmtDuration(t.sharedBed ?? 0)} a night on average, and ${who === me ? "you are" : `${them} is`} usually first to bed.`
    : `${them} has not shared sleep with you yet, so the side-by-side is limited.`;

  return (
    <>
      <PageHead title="Together" area="together" dek={dek} aside={<RangeTabs current={range.id} base="/together" options={["30", "90", "365", "all"]} />} />

      <Section title="Latest morning" hint={`${fmtDayLong(a.days[ia])}.`}>
        <div className="overflow-x-auto">
          <table className="data" style={{ fontSize: "0.875rem" }}>
            <thead>
              <tr>
                <th></th>
                <th className="r"><span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--s1)]" />{me}</span></th>
                <th className="r"><span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--s2)]" />{them}</span></th>
              </tr>
            </thead>
            <tbody>
              {rowsToday.map((r) => (
                <tr key={r.key}>
                  <td className="wrap">{r.label}</td>
                  <td className="r font-semibold">{fmtMetric(r.key, a.col(r.key)[r.index], u)}</td>
                  <td className="r font-semibold">{theirs[shareKeyFor(r.key)] ? fmtMetric(r.key, b.col(r.key)[r.index], u) : <span className="font-normal text-ink-2">not shared</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {theirs.sleep ? (
        <Section title="Your nights, side by side" hint={bk.unit === "day" ? "Each bar runs from bed to wake. Where the two overlap, you were in bed together." : "Average bedtime to wake time for each of you, by week."}>
          <RangeChart
            days={bk.labels}
            series={[
              { name: me, color: "var(--s1)", start: bk.group(cut(a.col("bedStart"))), end: bk.group(cut(a.col("bedEnd"))) },
              { name: them, color: "var(--s2)", start: bk.group(cut(b.col("bedStart"))), end: bk.group(cut(b.col("bedEnd"))) },
            ]}
          />
          <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            <Stat label="In bed together" value={t.sharedBed != null ? fmtDuration(t.sharedBed) : "–"} sub={`per night, ${t.nights} nights`} />
            <Stat label="Bedtime gap" value={t.bedGap != null ? fmtDuration(Math.abs(t.bedGap)) : "–"} sub={t.bedGap != null ? (t.bedGap > 0 ? `${them} goes later` : "you go later") : undefined} />
            <Stat label="Wake gap" value={t.wakeGap != null ? fmtDuration(Math.abs(t.wakeGap)) : "–"} sub={t.wakeGap != null ? (t.wakeGap > 0 ? `${them} gets up later` : "you get up later") : undefined} />
            <Stat label="First to bed" value={t.nights ? `${who}, ${Math.round((Math.max(t.first.a, t.first.b) / t.nights) * 100)}%` : "–"} sub={t.nights ? `within 10 minutes of each other on ${Math.round((t.first.together / t.nights) * 100)}% of nights` : undefined} />
          </div>
        </Section>
      ) : null}

      {theirs.recovery ? (
        <Section title="Who is more recovered" hint="Readiness, 7-day average.">
          <LineChart
            days={days}
            fmt={metricFmt("readiness", u)}
            height={220}
            series={[
              { name: me, color: "var(--s1)", values: cut(rolling(a.col("readiness"), 7, 4)) },
              { name: them, color: "var(--s2)", values: cut(rolling(b.col("readiness"), 7, 4)) },
            ]}
          />
          <div className="mt-5 grid grid-cols-2 gap-x-6 sm:grid-cols-4">
            <Stat label="Days you both felt good" value={t.days ? `${Math.round((t.bothGood / t.days) * 100)}%` : "–"} sub={`${t.bothGood} of ${t.days}, both above their own median`} />
            <Stat label="Days you were both run down" value={t.days ? `${Math.round((t.bothRough / t.days) * 100)}%` : "–"} sub={`${t.bothRough} of ${t.days}, both in their own bottom quarter`} />
          </div>
        </Section>
      ) : null}

      {t.sync.length ? (
        <Section title="Do your days line up?" hint="Whether one person's number tends to be high when the other's is. 1 would be perfectly in step, 0 unrelated.">
          <div className="overflow-x-auto">
            <table className="data">
              <thead><tr><th>Metric</th><th className="r">In step</th><th>What it means</th></tr></thead>
              <tbody>
                {t.sync.map((x) => (
                  <tr key={x.key}>
                    <td>{METRIC[x.key].label}</td>
                    <td className="r font-semibold">{x.r.toFixed(2)}</td>
                    <td className="wrap text-ink-2">{x.p < 0.05 && x.r >= 0.2 ? SYNC_TEXT[x.key]?.[0] : SYNC_TEXT[x.key]?.[1]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}

      {theirs.activity ? (
        <Section title="Steps" hint="7-day average.">
          <LineChart days={days} fmt={metricFmt("steps", u)} height={200} series={[{ name: me, color: "var(--s1)", values: cut(rolling(a.col("steps"), 7, 4)) }, { name: them, color: "var(--s2)", values: cut(rolling(b.col("steps"), 7, 4)) }]} />
        </Section>
      ) : null}
      {theirs.stress ? (
        <Section title="Stressed time" hint="7-day average.">
          <LineChart days={days} fmt={{ kind: "duration" }} height={200} series={[{ name: me, color: "var(--s1)", values: cut(rolling(a.col("stressMin"), 7, 4)) }, { name: them, color: "var(--s2)", values: cut(rolling(b.col("stressMin"), 7, 4)) }]} />
        </Section>
      ) : null}

      <Section title={`What ${them} shares with you`}>
        <p className="dek">
          {SHARING.filter((sh) => theirs[sh.key]).map((sh) => sh.label).join(", ") || "Nothing yet"}.
          {hidden.length ? ` Not shared: ${hidden.map((sh) => sh.label.toLowerCase()).join(", ")}. That is ${them}'s choice to make in their own settings.` : ""}
        </p>
      </Section>
      <Section title={`What you share with ${them}`} hint="Change this any time. Unticking takes effect immediately.">
        <SharingForm mine={mine} partnerName={them} />
      </Section>
      <Section title="Unlink" hint="Stops all sharing in both directions. Neither person's own data is touched.">
        <form action={leaveTogether}>
          <button className="btn btn-danger">Unlink from {them}</button>
        </form>
      </Section>
    </>
  );
}

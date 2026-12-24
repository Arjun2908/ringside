import { eq } from "drizzle-orm";
import { addExperiment, removeExperiment } from "@/app/actions";
import { LineChart } from "@/components/charts/LineChart";
import { EffectTable } from "@/components/Effects";
import { PageHead, Section } from "@/components/ui";
import { experimentResult, rolling, tagImpacts, verdictFor } from "@/lib/analytics";
import { addDays, diffDays, fmtDay } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { experiments } from "@/lib/db/schema";
import { metricFmt } from "@/lib/fmt";
import { METRIC, lc } from "@/lib/metrics";
import { requireUser } from "@/lib/session";
import { loadView } from "@/lib/view";

export const metadata = { title: "Experiments" };

export default async function Experiments() {
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  const u = view.units;
  const db = await getDb();
  const list = (await db.select().from(experiments).where(eq(experiments.userId, user.id))).sort((a, b) => (a.startDay < b.startDay ? 1 : -1));
  const tags = tagImpacts(s);
  const last = s.days[s.days.length - 1];

  return (
    <>
      <PageHead title="Experiments" area="insight" back={{ href: "/insights", label: "Insights" }} dek="Change one thing, note the date, and see whether your numbers moved by more than they wobble on their own." />

      {list.map((ex) => {
        const res = experimentResult(s, ex.startDay, ex.endDay);
        const moved = res?.outcomes.filter((o) => verdictFor(o.key, o.cmp) !== "unclear") ?? [];
        const lead = (moved[0] ?? res?.outcomes[0])?.key ?? "hrv";
        const from = s.index(addDays(ex.startDay, -42)) >= 0 ? s.index(addDays(ex.startDay, -42)) : 0;
        const to = Math.min(s.days.length - 1, Math.max(from, s.index(ex.endDay && ex.endDay < last ? addDays(ex.endDay, 14) : last)));
        const days = s.days.slice(from, to + 1);
        const running = !ex.endDay || ex.endDay >= last;
        return (
          <Section
            key={ex.id}
            title={ex.name}
            hint={`${running ? "Running since" : "Ran from"} ${fmtDay(ex.startDay, { year: true })}${!running && ex.endDay ? ` to ${fmtDay(ex.endDay, { year: true })}` : `, ${diffDays(last, ex.startDay) + 1} days so far`}.${ex.note ? ` ${ex.note}` : ""}`}
            aside={
              <form action={removeExperiment}>
                <input type="hidden" name="id" value={ex.id} />
                <button className="btn btn-sm">Remove</button>
              </form>
            }
          >
            {res ? (
              <>
                <p className="dek mb-4">
                  {moved.length
                    ? `${moved.length} of ${res.outcomes.length} metrics moved by more than chance would explain: ${moved.slice(0, 4).map((o) => `${lc(o.key)} ${verdictFor(o.key, o.cmp) === "changed" ? "shifted" : verdictFor(o.key, o.cmp) === "better" ? "improved" : "got worse"}`).join(", ")}.`
                    : "Nothing has moved by more than its usual wobble yet."}
                </p>
                <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                  <EffectTable rows={res.outcomes} units={u} aLabel={`Before (${diffDays(res.before[1], res.before[0]) + 1}d)`} bLabel={`After (${diffDays(res.after[1], res.after[0]) + 1}d)`} />
                  <LineChart
                    title={METRIC[lead].label}
                    days={days}
                    fmt={metricFmt(lead, u)}
                    height={220}
                    series={[
                      { name: "Daily", color: "var(--s1)", kind: "dots", values: s.col(lead).slice(from, to + 1) },
                      { name: "7-day average", color: "var(--s1)", values: rolling(s.col(lead), 7).slice(from, to + 1) },
                    ]}
                    marks={[{ index: Math.max(0, s.index(ex.startDay) - from), label: "Started" }]}
                  />
                </div>
                <p className="dek mt-4 text-sm text-ink-2">
                  Compares up to eight weeks after the start with an equal stretch before it. &ldquo;Likely range&rdquo; is where the true change probably sits (90% of resamples). A before-and-after cannot rule out something else changing in the same weeks, like a season, a trip or a new job.
                </p>
              </>
            ) : (
              <p className="text-ink-2">This starts in the future. Results appear once there are a few days on both sides.</p>
            )}
          </Section>
        );
      })}

      <Section title="Start an experiment" hint="Name the change and the day it began. Works for things already under way: just give the real start date.">
        <form action={addExperiment} className="grid max-w-2xl gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-ink-2 sm:col-span-2">
            What changed
            <input className="field text-ink" name="name" required maxLength={80} placeholder="No caffeine after noon" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-ink-2">
            Started
            <input className="field text-ink" type="date" name="startDay" required defaultValue={view.today} max={addDays(view.today, 30)} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-ink-2">
            Ended (leave empty if ongoing)
            <input className="field text-ink" type="date" name="endDay" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-ink-2 sm:col-span-2">
            Note
            <input className="field text-ink" name="note" maxLength={300} />
          </label>
          <div>
            <button className="btn btn-solid">Add experiment</button>
          </div>
        </form>
      </Section>

      <Section title="What your tags do to the night after" hint="For each tag you log in the Oura app: the night after a tagged day against the night after every untagged day, over your whole history.">
        {tags.length ? (
          <div className="grid min-w-0 gap-8">
            {tags.slice(0, 8).map((t) => {
              const clear = t.outcomes.filter((o) => verdictFor(o.key, o.cmp) !== "unclear");
              return (
                <div key={t.tag} className="min-w-0">
                  <h3 className="mb-2 flex flex-wrap items-baseline gap-x-2 font-medium">
                    <span className="capitalize">{t.tag}</span>
                    <span className="text-sm font-normal text-ink-2">{t.days} days{clear.length ? "" : ", no clear effect on the night after"}</span>
                  </h3>
                  {clear.length ? <EffectTable rows={clear} units={u} aLabel="Without" bLabel="With" /> : null}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="dek text-ink-2">No tags with at least five days yet. Tags you add in the Oura app (alcohol, late meal, sauna, anything custom) show up here automatically, each with its measured effect.</p>
        )}
      </Section>
    </>
  );
}

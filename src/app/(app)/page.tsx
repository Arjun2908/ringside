import Link from "next/link";
import { DayRing, DayRingKey } from "@/components/charts/DayRing";
import { Hypnogram } from "@/components/charts/Hypnogram";
import { Sparkline } from "@/components/charts/LineChart";
import { SignalTable } from "@/components/Signals";
import { Empty, Mark, Section } from "@/components/ui";
import { insightFeed, signalAt, sleepDebt } from "@/lib/analytics";
import { fmtDayLong, fmtDuration, minuteOfDay } from "@/lib/dates";
import { fmtMetric, type MetricKey } from "@/lib/metrics";
import { requireUser } from "@/lib/session";
import { loadDayDetail, loadView } from "@/lib/view";

export const metadata = { title: "Today" };

export default async function Today() {
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  const i = s.last("totalSleep") >= 0 ? Math.max(s.last("totalSleep"), s.last("readiness")) : s.days.length - 1;
  if (i < 0 || !view.latest) {
    return (
      <>
        <h1 className="text-3xl">No data yet</h1>
        <Empty title="Your history is on its way">
          The first import starts as soon as you sign in and usually shows the latest days within a minute. If nothing appears, open the Oura app so the ring syncs, then come back.
        </Empty>
      </>
    );
  }
  const day = s.days[i];
  const isToday = day === view.today;
  const row = s.rows[i]!;
  const detail = await loadDayDetail(user.id, day);
  const units = view.units;
  const need = view.need.minutes;

  const total = row.totalSleep ?? null;
  const hrv = signalAt(s, "hrv", i);
  const bits: string[] = [];
  if (total != null) {
    const gap = total + (row.napMin ?? 0) - need;
    bits.push(`You slept ${fmtDuration(total)}, ${Math.abs(gap) < 15 ? "right at your need" : `${fmtDuration(Math.abs(gap))} ${gap < 0 ? "under" : "over"} your need`}.`);
  }
  if (hrv?.z != null && hrv.pct != null) {
    bits.push(Math.abs(hrv.z) < 1 ? "HRV is in your normal range." : `HRV is ${Math.abs(Math.round(hrv.pct * 100))}% ${hrv.z < 0 ? "below" : "above"} your normal.`);
  }
  const debt = sleepDebt(s, need)[i]?.debt ?? null;
  const feed = insightFeed(s, units, need, i).slice(0, 5);
  const nowMin = isToday ? minuteOfDay(view.tz) : null;

  const score = (key: MetricKey, label: string, href: string) => {
    const sig = signalAt(s, key, i);
    const v = s.col(key)[i] ?? s.col(key)[i - 1];
    const stale = s.col(key)[i] == null && v != null;
    return (
      <Link href={href} className="block min-w-0 no-underline">
        <div className="text-sm text-ink-2">{label}</div>
        <div className="mt-0.5 flex items-end justify-between gap-2">
          <span className="text-3xl font-semibold leading-none tracking-tight">{v ?? "–"}</span>
          <Sparkline values={s.col(key).slice(Math.max(0, i - 13), i + 1)} width={64} />
        </div>
        <div className="mt-1.5 flex items-center gap-1 text-sm text-ink-2">
          {sig && sig.verdict !== 0 ? <Mark tone={sig.verdict > 0 ? "good" : "watch"} /> : null}
          {stale ? "yesterday" : sig ? `${sig.delta >= 0 ? "+" : "−"}${Math.abs(Math.round(sig.delta))} vs 30-day` : "building baseline"}
        </div>
      </Link>
    );
  };

  return (
    <>
      <header className="mb-2">
        <p className="text-sm text-ink-2">{isToday ? "This morning" : "Latest day with data"}</p>
        <h1 className="text-3xl lg:text-4xl">{fmtDayLong(day)}</h1>
        {bits.length ? <p className="dek mt-2 text-lg leading-snug text-ink-2">{bits.join(" ")}</p> : null}
        {!isToday ? <p className="mt-2 text-sm text-ink-2">Last night has not synced yet. Opening the Oura app usually brings it over within a minute.</p> : null}
      </header>

      <div className="grid gap-x-10 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-center">
        <div className="py-4">
          <DayRing sleep={detail.night} activity={detail.activity} heart={detail.heart} nowMin={nowMin}>
            <div className="text-sm text-ink-2">Asleep</div>
            <div className="whitespace-nowrap text-[2rem] font-semibold leading-none tracking-tight sm:text-[2.75rem]">{total != null ? fmtDuration(total) : "–"}</div>
            <div className="mt-1.5 text-sm leading-tight text-ink-2">
              need {fmtDuration(need)}
              {debt != null && debt >= 30 ? <span className="block">{fmtDuration(debt)} owed</span> : null}
            </div>
          </DayRing>
          <div className="mt-3">
            <DayRingKey hasHeart={Boolean(detail.heart?.length)} />
          </div>
        </div>

        <div>
          <div className="grid grid-cols-3 gap-x-5 border-t border-rule py-5 lg:border-t-0">
            {score("readiness", "Readiness", "/recovery")}
            {score("sleepScore", "Sleep", "/sleep")}
            {score("activityScore", "Activity", "/activity")}
          </div>
          {feed.length ? (
            <ul className="border-t border-rule">
              {feed.map((f) => (
                <li key={f.id} className="border-b border-rule py-3 last:border-b-0">
                  <div className="flex items-start gap-2">
                    <span className="mt-1">
                      <Mark tone={f.tone} />
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium leading-snug">{f.href ? <Link href={f.href} className="no-underline hover:underline">{f.title}</Link> : f.title}</p>
                      <p className="text-sm text-ink-2">{f.body}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      {detail.night ? (
        <Section title="Last night" hint={`In bed ${fmtMetric("bedStart", row.bedStart, units)} to ${fmtMetric("bedEnd", row.bedEnd, units)}. Lowest heart rate came ${row.lowHrAt != null ? `${Math.round(row.lowHrAt * 100)}% of the way through` : "at an unknown point"}; earlier generally means you wound down sooner.`}>
          <Hypnogram phases={detail.night.phases} startMin={detail.night.startMin} hr={detail.night.hr} hrv={detail.night.hrv} />
        </Section>
      ) : null}

      <Section title="Against your normal" hint="Each value beside your own trailing 30-day average. The dot shows where it falls in your usual range; the shaded part is an ordinary day for you.">
        <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-2">
          <SignalTable series={s} index={i} units={units} caption="Last night" keys={["totalSleep", "efficiency", "latency", "deep", "rem", "bedStart", "hrv", "lowHr", "breath", "tempDev", "spo2"]} />
          <SignalTable series={s} index={s.col("steps")[i] != null && !isToday ? i : i - 1} units={units} caption={isToday ? "Yesterday" : "That day"} keys={["steps", "activeCal", "highMin", "sedentaryMin", "stressMin", "recoveryMin", "dayHr", "workoutMin"]} />
        </div>
      </Section>
    </>
  );
}

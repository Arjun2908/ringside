import Link from "next/link";
import { BarChart } from "@/components/charts/BarChart";
import { Hypnogram } from "@/components/charts/Hypnogram";
import { LineChart } from "@/components/charts/LineChart";
import { RangeChart } from "@/components/charts/RangeChart";
import { MeterList } from "@/components/Meters";
import { Empty, PageHead, RangeTabs, Section, Stat, StatRow } from "@/components/ui";
import { bucket, unitNote } from "@/lib/aggregate";
import { bedtimeBins, mean, regularity, rolling, sleepDebt, socialJetLag, weekdayProfile } from "@/lib/analytics";
import { WEEKDAYS, addDays, fmtClock, fmtDay, fmtDuration } from "@/lib/dates";
import { metricFmt } from "@/lib/fmt";
import { requireUser } from "@/lib/session";
import { loadNight, loadView, parseRange, sliceCol, windowFor, windowSeries } from "@/lib/view";

export const metadata = { title: "Sleep" };

const CONTRIB: Record<string, string> = { total_sleep: "Total sleep", efficiency: "Efficiency", restfulness: "Restfulness", rem_sleep: "REM sleep", deep_sleep: "Deep sleep", latency: "Latency", timing: "Timing" };

export default async function Sleep({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  if (s.last("totalSleep") < 0) return (<><PageHead title="Sleep" area="sleep" back={{ href: "/body", label: "Body" }} /><Empty title="No sleep data yet">Nights appear here once your ring has synced through the Oura app.</Empty></>);
  const range = parseRange(q.range);
  const w = windowFor(view, range);
  const u = view.units;
  const need = view.need.minutes;
  const col = (k: Parameters<typeof s.col>[0]) => sliceCol(s.col(k), w);

  const total = col("totalSleep");
  const avg = mean(total);
  const ledger = sleepDebt(s, need);
  const debtNow = ledger[s.last("totalSleep")]?.debt ?? null;
  const reg = regularity(s, w.to, Math.min(28, w.days.length));
  const sjl = socialJetLag(s, w.to);
  const b = bucket(w.days, 92);
  const bins = bedtimeBins(s);
  const best = bins.slice().sort((x, y) => (y.values.readiness ?? 0) - (x.values.readiness ?? 0))[0];
  const wd = weekdayProfile(windowSeries(view, w), "totalSleep");

  const lastNight = s.days[s.last("totalSleep")];
  const night = /^\d{4}-\d{2}-\d{2}$/.test(q.night ?? "") ? q.night! : lastNight;
  const detail = await loadNight(user.id, night);
  const nightRow = s.rows[s.index(night)];

  const contrib: Record<string, number[]> = {};
  for (let i = w.from; i <= w.to; i++) for (const [k, v] of Object.entries(s.rows[i]?.sc ?? {})) (contrib[k] ??= []).push(v);
  const contribItems = Object.entries(contrib)
    .map(([k, v]) => ({ label: CONTRIB[k] ?? k, value: mean(v) }))
    .sort((x, y) => (x.value ?? 0) - (y.value ?? 0));

  const gap = avg != null ? avg - need : null;
  const dek =
    avg != null
      ? `Averaging ${fmtDuration(avg)} a night over ${range.days ? `the last ${range.label}` : "your whole history"}, ${gap != null && Math.abs(gap) < 10 ? "right at" : `${fmtDuration(Math.abs(gap ?? 0))} ${(gap ?? 0) < 0 ? "under" : "over"}`} your need of ${fmtDuration(need)}.`
      : undefined;

  return (
    <>
      <PageHead title="Sleep" area="sleep" back={{ href: "/body", label: "Body" }} dek={dek} aside={<RangeTabs current={range.id} base="/sleep" />} />

      <StatRow>
        <Stat label="Average sleep" value={avg != null ? fmtDuration(avg) : "–"} sub={`need ${fmtDuration(need)}${view.need.basis === "data" ? ", from your data" : view.need.basis === "set" ? ", set by you" : ", default"}`} />
        <Stat label="Sleep debt now" value={debtNow != null ? (debtNow < 15 ? "None" : fmtDuration(debtNow)) : "–"} sub={debtNow != null && debtNow < 30 ? "nothing owed" : "recent nights weigh most"} tone={debtNow != null ? (debtNow < 30 ? "good" : debtNow >= 150 ? "watch" : undefined) : undefined} />
        <Stat label="Regularity" value={reg.sri ?? "–"} sub={reg.bedSd != null ? `bedtime varies ±${fmtDuration(reg.bedSd)}` : "of 100"} tone={reg.sri != null ? (reg.sri >= 85 ? "good" : reg.sri < 65 ? "watch" : undefined) : undefined} />
        <Stat label="Weekend shift" value={sjl ? fmtDuration(sjl.minutes, { signed: true }) : "–"} sub={sjl ? `${sjl.minutes > 0 ? "later" : "earlier"} on free days` : "needs a few weekends"} tone={sjl && Math.abs(sjl.minutes) >= 90 ? "watch" : undefined} />
      </StatRow>

      <Section title="What your nights are made of" hint={`Time in each stage. The dashed line is your need. ${unitNote(b.unit)}`}>
        <BarChart
          labels={b.labels}
          isDays
          fmt={{ kind: "duration" }}
          height={240}
          stacks={[
            { name: "Deep", color: "var(--deep)", values: b.group(col("deep")) },
            { name: "Light", color: "var(--light)", values: b.group(col("light")) },
            { name: "REM", color: "var(--rem)", values: b.group(col("rem")) },
            { name: "Awake", color: "var(--awake)", values: b.group(col("awake")) },
          ]}
          refs={[{ y: need, label: "Need" }]}
        />
      </Section>

      <Section title="Sleep ledger" hint={`Every night adds what you missed against ${fmtDuration(need)}; a long night pays back up to 90 minutes; old debt fades about 15% a day. A running balance, not a medical measure.`}>
        <LineChart days={w.days} fmt={{ kind: "duration" }} height={190} domain={[0, null]} series={[{ name: "Sleep debt", color: "var(--c-sleep)", kind: "area", values: sliceCol(ledger.map((p) => p.debt), w) }]} />
      </Section>

      <Section title="When you sleep" hint={b.unit === "day" ? "Each bar runs from getting into bed to getting up." : `Average bedtime to average wake time. ${unitNote(b.unit)}`}>
        <RangeChart days={b.labels} series={[{ name: "In bed", color: "var(--c-sleep)", start: b.group(col("bedStart")), end: b.group(col("bedEnd")) }]} />
        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Stat label="Typical bedtime" value={reg.bedMean != null ? fmtClock(reg.bedMean) : "–"} sub={reg.bedSd != null ? `±${fmtDuration(reg.bedSd)}` : undefined} />
          <Stat label="Typical wake" value={reg.wakeMean != null ? fmtClock(reg.wakeMean) : "–"} sub={reg.wakeSd != null ? `±${fmtDuration(reg.wakeSd)}` : undefined} />
          <Stat label="Work-night midpoint" value={sjl ? fmtClock(sjl.workMid) : "–"} sub={sjl ? `${sjl.workNights} nights` : undefined} />
          <Stat label="Free-night midpoint" value={sjl ? fmtClock(sjl.freeMid) : "–"} sub={sjl ? `${sjl.freeNights} nights` : undefined} />
        </div>
        <p className="dek mt-4 text-sm text-ink-2">
          Regularity is the chance you are in the same state, asleep or awake, at the same clock time on back-to-back days: 100 is clockwork. The weekend shift is sometimes called social jet lag; past about an hour it tends to cost Monday.
        </p>
      </Section>

      {bins.length >= 3 ? (
        <Section title="Your best bedtime" hint={`Next-morning readiness by when you got into bed, across every night on record. ${best ? `You do best going to bed between ${fmtClock(best.from)} and ${fmtClock(best.to)}.` : ""} Later nights also tend to be weekend or social nights, so read this as a pattern, not a prescription.`}>
          <LineChart
            days={bins.map((x) => String(x.from))}
            labels={bins.map((x) => fmtClock(x.from).replace(" ", ""))}
            fmt={metricFmt("readiness", u)}
            height={210}
            series={[
              { name: "Next-morning readiness", color: "var(--s1)", values: bins.map((x) => x.values.readiness ?? null) },
              { name: "Sleep score", color: "var(--s3)", values: bins.map((x) => x.values.sleepScore ?? null) },
            ]}
            footer={`Nights in each half-hour, earliest first: ${bins.map((x) => x.n).join(", ")}.`}
          />
        </Section>
      ) : null}

      <div className="grid gap-3.5 lg:grid-cols-2 lg:gap-4">
        <Section title="By day of the week" hint="Average sleep on the night ending each day.">
          <BarChart labels={WEEKDAYS} fmt={{ kind: "duration" }} height={190} stacks={[{ name: "Average sleep", color: "var(--c-sleep)", values: wd.map((x) => x.mean) }]} refs={[{ y: need, label: "Need" }]} />
        </Section>
        {contribItems.length ? (
          <Section title="What held your score back" hint="Oura's sleep-score contributors, averaged over this period, weakest first.">
            <MeterList items={contribItems} />
          </Section>
        ) : null}
      </div>

      {col("bdi").some((v) => v != null) ? (
        <Section title="Breathing through the night" hint="Oura's breathing disturbance index counts dips in blood oxygen while you sleep; lower is calmer. Shown beside average overnight oxygen.">
          <div className="grid gap-6 lg:grid-cols-2">
            <LineChart title="Breathing disturbance" days={w.days} fmt={metricFmt("bdi", u)} domain={[0, null]} height={170} series={[{ name: "Nightly", color: "var(--c-sleep)", kind: "dots", values: col("bdi") }, { name: "7-night average", color: "var(--c-sleep)", values: sliceCol(rolling(s.col("bdi"), 7), w) }]} />
            <LineChart title="Blood oxygen" days={w.days} fmt={metricFmt("spo2", u)} height={170} series={[{ name: "Nightly", color: "var(--c-insight)", kind: "dots", values: col("spo2") }, { name: "7-night average", color: "var(--c-insight)", values: sliceCol(rolling(s.col("spo2"), 7), w) }]} />
          </div>
        </Section>
      ) : null}

      <Section
        title={`Night of ${fmtDay(addDays(night, -1), { weekday: true })}`}
        hint={nightRow?.totalSleep != null ? `${fmtDuration(nightRow.totalSleep)} asleep, ${nightRow.efficiency ?? "–"}% efficiency, HRV ${nightRow.hrv ?? "–"} ms, lowest heart rate ${nightRow.lowHr ?? "–"} bpm.` : undefined}
        aside={
          <nav className="tabs" aria-label="Pick a night">
            <Link href={`/sleep?range=${range.id}&night=${addDays(night, -1)}#night`} scroll={false}>Earlier</Link>
            {night < lastNight ? <Link href={`/sleep?range=${range.id}&night=${addDays(night, 1)}#night`} scroll={false}>Later</Link> : null}
            {night !== lastNight ? <Link href={`/sleep?range=${range.id}#night`} scroll={false}>Latest</Link> : null}
          </nav>
        }
        id="night"
      >
        {detail ? <Hypnogram phases={detail.phases} startMin={detail.startMin} hr={detail.hr} hrv={detail.hrv} movement={detail.movement} /> : <p className="text-ink-2">No stage data for this night.</p>}
      </Section>
    </>
  );
}


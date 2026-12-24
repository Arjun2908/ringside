import { BarChart } from "@/components/charts/BarChart";
import { HeatCalendar } from "@/components/charts/Heat";
import { LineChart } from "@/components/charts/LineChart";
import { SegmentBar } from "@/components/Meters";
import { Empty, PageHead, RangeTabs, Section, Stat, StatRow } from "@/components/ui";
import { bucket, unitNote } from "@/lib/aggregate";
import { compare, mean, rolling, weekdayProfile } from "@/lib/analytics";
import { WEEKDAYS, WEEKDAYS_LONG, fmtDuration } from "@/lib/dates";
import { RESILIENCE_LEVELS } from "@/lib/metrics";
import { requireUser } from "@/lib/session";
import { loadView, parseRange, sliceCol, windowFor, windowSeries } from "@/lib/view";

export const metadata = { title: "Stress" };

export default async function Stress({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  if (s.last("stressMin") < 0) return (<><PageHead title="Stress" area="stress" back={{ href: "/body", label: "Body" }} /><Empty title="No daytime stress data yet">Oura&rsquo;s stressed and restored time needs a Gen3 or newer ring and usually appears a day after you start wearing it.</Empty></>);
  const range = parseRange(q.range);
  const w = windowFor(view, range);
  const ws = windowSeries(view, w);
  const stress = sliceCol(s.col("stressMin"), w), rest = sliceCol(s.col("recoveryMin"), w);
  const aS = mean(stress), aR = mean(rest);
  const b = bucket(w.days, 92);
  const counts = { restored: 0, normal: 0, stressful: 0 };
  for (let i = w.from; i <= w.to; i++) {
    const d = s.rows[i]?.stressDay;
    if (d) counts[d]++;
  }
  const balance = stress.map((v, i) => (v != null && rest[i] != null ? rest[i]! - v : null));
  const wdS = weekdayProfile(ws, "stressMin"), wdR = weekdayProfile(ws, "recoveryMin");
  const worst = wdS.slice().sort((a, c) => (c.mean ?? 0) - (a.mean ?? 0))[0];

  // Does a short night show up as a more stressed day? Same-day pairing: the night that ended this morning.
  const need = view.need.minutes;
  const shortDays: number[] = [], okDays: number[] = [];
  s.col("totalSleep").forEach((t, i) => {
    const v = s.col("stressMin")[i];
    if (t == null || v == null) return;
    (t < need - 45 ? shortDays : okDays).push(v);
  });
  const afterShort = compare(okDays, shortDays, { seed: 99 });
  const resCol = sliceCol(s.col("resilience"), w);
  const momentDays = s.col("momentMin").filter((v): v is number => v != null && v > 0);
  const withMoment = compare(s.col("recoveryMin").filter((_, i) => !(s.col("momentMin")[i]! > 0)), s.col("recoveryMin").filter((_, i) => s.col("momentMin")[i]! > 0), { seed: 5 });

  const dek = aS != null && aR != null ? `A typical day here has ${fmtDuration(aS)} of stressed time and ${fmtDuration(aR)} of restored time${worst?.mean != null ? `; ${WEEKDAYS_LONG[worst.weekday]}s run hottest` : ""}.` : undefined;

  return (
    <>
      <PageHead title="Stress" area="stress" back={{ href: "/body", label: "Body" }} dek={dek} aside={<RangeTabs current={range.id} base="/stress" />} />
      <StatRow>
        <Stat label="Stressed, daily average" value={aS != null ? fmtDuration(aS) : "–"} />
        <Stat label="Restored, daily average" value={aR != null ? fmtDuration(aR) : "–"} />
        <Stat label="Restored per stressed hour" value={aS && aR != null ? `${Math.round((aR / aS) * 60)}m` : "–"} sub="60m would be an even trade" tone={aS && aR != null ? (aR >= aS ? "good" : aR < aS * 0.6 ? "watch" : undefined) : undefined} />
        <Stat label="Resilience" value={s.col("resilience")[s.last("resilience")] != null ? <span className="capitalize">{RESILIENCE_LEVELS[s.col("resilience")[s.last("resilience")]! - 1]}</span> : "–"} sub="Oura's two-week read" />
      </StatRow>

      <Section title="Stressed against restored" hint={`Restored time rises from the line, stressed time hangs below it. ${unitNote(b.unit)}`}>
        <BarChart
          labels={b.labels}
          isDays
          abs
          fmt={{ kind: "duration" }}
          height={250}
          stacks={[
            { name: "Restored", color: "var(--s1)", values: b.group(rest) },
            { name: "Stressed", color: "var(--s2)", values: b.group(stress).map((v) => (v == null ? null : -v)) },
          ]}
        />
      </Section>

      <div className="grid gap-3.5 lg:grid-cols-2 lg:gap-4">
        <Section title="How the days were labelled" hint="Oura's summary for each day in this period.">
          <SegmentBar
            parts={[
              { name: "Restored", value: counts.restored, color: "var(--s1)" },
              { name: "Normal", value: counts.normal, color: "var(--muted)", dark: true },
              { name: "Stressful", value: counts.stressful, color: "var(--s2)" },
            ]}
          />
        </Section>
        <Section title="After a short night" hint={`Stressed time on days after sleeping at least 45 minutes under your need, against all other days. Whole history.`}>
          {afterShort ? (
            <div className="grid grid-cols-2 gap-x-6">
              <Stat label={`After short nights (${afterShort.b.n})`} value={fmtDuration(afterShort.b.mean)} />
              <Stat label={`Other days (${afterShort.a.n})`} value={fmtDuration(afterShort.a.mean)} sub={afterShort.p < 0.05 ? `a ${fmtDuration(Math.abs(afterShort.diff))} gap, unlikely to be chance` : "no clear difference"} />
            </div>
          ) : (
            <p className="text-ink-2">Not enough short nights yet to compare.</p>
          )}
        </Section>
      </div>

      <Section title="By day of the week" hint="Average restored (up) and stressed (down) time.">
        <BarChart labels={WEEKDAYS} abs fmt={{ kind: "duration" }} height={210} stacks={[{ name: "Restored", color: "var(--s1)", values: wdR.map((x) => x.mean) }, { name: "Stressed", color: "var(--s2)", values: wdS.map((x) => (x.mean == null ? null : -x.mean)) }]} />
      </Section>

      {w.days.length >= 60 ? (
        <Section title="Balance, day by day" hint="Restored minus stressed minutes. Blue days gave back more than they took.">
          <HeatCalendar days={w.days} values={balance} fmt={{ kind: "duration" }} center={0} />
        </Section>
      ) : (
        <Section title="Balance over time" hint="Restored minus stressed minutes, 7-day average.">
          <LineChart days={w.days} fmt={{ kind: "duration" }} height={190} refs={[{ y: 0, label: "Even" }]} series={[{ name: "Daily", color: "var(--s1)", kind: "dots", values: balance }, { name: "7-day average", color: "var(--s1)", values: sliceCol(rolling(s.col("stressMin").map((v, i) => (v != null && s.col("recoveryMin")[i] != null ? s.col("recoveryMin")[i]! - v : null)), 7), w) }]} />
        </Section>
      )}

      <Section title="Moments" hint="Meditation, breathing and rest sessions recorded in the Oura app, and whether days with one end up more restored.">
        {momentDays.length ? (
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Stat label="Days with a moment" value={momentDays.length} sub={`${fmtDuration(mean(momentDays)!)} on average`} />
            {withMoment ? <Stat label="Restored, with a moment" value={fmtDuration(withMoment.b.mean)} /> : null}
            {withMoment ? <Stat label="Restored, without" value={fmtDuration(withMoment.a.mean)} sub={withMoment.p < 0.1 ? `a ${fmtDuration(Math.abs(withMoment.diff))} gap, unlikely to be chance` : "no clear difference yet"} tone={withMoment.p < 0.1 && withMoment.diff > 0 ? "good" : undefined} /> : null}
          </div>
        ) : (
          <p className="text-ink-2">No moments recorded yet. Sessions you start in the Oura app show up here, with their effect.</p>
        )}
      </Section>

      {resCol.some((v) => v != null) ? (
        <Section title="Resilience" hint="Oura's level from limited (1) to exceptional (5), built from two weeks of sleep, daytime recovery and stress.">
          <LineChart days={w.days} fmt={{ kind: "number", digits: 0 }} height={160} domain={[1, 5]} series={[{ name: "Level", color: "var(--s3)", values: resCol, step: true }]} />
        </Section>
      ) : null}
    </>
  );
}

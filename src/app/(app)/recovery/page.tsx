import { BarChart } from "@/components/charts/BarChart";
import { LineChart } from "@/components/charts/LineChart";
import { MeterList } from "@/components/Meters";
import { Empty, PageHead, RangeTabs, Section, Stat, StatRow } from "@/components/ui";
import { changePoints, hrvCv, mean, normalBand, rolling, signalAt, trend } from "@/lib/analytics";
import { bucket, unitNote } from "@/lib/aggregate";
import { fmtDay } from "@/lib/dates";
import { metricFmt } from "@/lib/fmt";
import { RESILIENCE_LEVELS, fmtMetric } from "@/lib/metrics";
import { requireUser } from "@/lib/session";
import { loadView, parseRange, sliceCol, windowFor } from "@/lib/view";

export const metadata = { title: "Recovery" };

const CONTRIB: Record<string, string> = {
  hrv_balance: "HRV balance", resting_heart_rate: "Resting heart rate", previous_night: "Previous night", sleep_balance: "Sleep balance", recovery_index: "Recovery index",
  body_temperature: "Body temperature", activity_balance: "Activity balance", previous_day_activity: "Previous day activity", sleep_regularity: "Sleep regularity",
};

export default async function Recovery({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  const last = s.last("hrv");
  if (last < 0) return (<><PageHead title="Recovery" area="recovery" back={{ href: "/body", label: "Body" }} /><Empty title="No recovery data yet">HRV, resting heart rate and temperature appear after your first synced night.</Empty></>);
  const range = parseRange(q.range, "90");
  const w = windowFor(view, range);
  const u = view.units;
  const smooth = w.days.length > 120 ? 14 : 7;

  const hrv = s.col("hrv"), rhr = s.col("lowHr");
  const hrvBand = normalBand(hrv), rhrBand = normalBand(rhr);
  const hrv7 = mean(hrv.slice(Math.max(0, last - 6), last + 1));
  const rhr7 = mean(rhr.slice(Math.max(0, last - 6), last + 1));
  const sigH = signalAt(s, "hrv", last), sigR = signalAt(s, "lowHr", last);
  const cv = hrvCv(s);
  const tr = trend(sliceCol(hrv, w));
  const cps = changePoints(sliceCol(hrv, w), { minSegment: 14, minZ: 4.5, maxPoints: 2 });
  const b = bucket(w.days, 92);
  const temp = sliceCol(s.col("tempDev"), w);
  const res = s.col("resilience")[s.last("resilience")];
  const resc = s.last("resilience") >= 0 ? s.rows[s.last("resilience")]?.resc : undefined;

  // Nights where HRV fell and resting heart rate rose together, with whatever was tagged the day before.
  const strain: { day: string; hrv: number; rhr: number; temp: number | null; tags: string[] }[] = [];
  for (let i = w.from; i <= w.to; i++) {
    const a = signalAt(s, "hrv", i), c = signalAt(s, "lowHr", i);
    if (a?.z != null && c?.z != null && a.z <= -1.3 && c.z >= 1.3) strain.push({ day: s.days[i], hrv: a.value, rhr: c.value, temp: s.col("tempDev")[i], tags: s.rows[i - 1]?.tags ?? [] });
  }

  const contrib: Record<string, number[]> = {};
  for (let i = w.from; i <= w.to; i++) for (const [k, v] of Object.entries(s.rows[i]?.rc ?? {})) (contrib[k] ??= []).push(v);
  const contribItems = Object.entries(contrib).map(([k, v]) => ({ label: CONTRIB[k] ?? k, value: mean(v) })).sort((x, y) => (x.value ?? 0) - (y.value ?? 0));

  const perMonth = tr ? tr.perStep * 30 : null;
  const dek = sigH
    ? `Overnight HRV is ${fmtMetric("hrv", sigH.value, u)}, ${Math.abs(sigH.z ?? 0) < 1 ? "inside" : (sigH.z ?? 0) < 0 ? "below" : "above"} your normal range.${tr && tr.p < 0.05 && perMonth != null && Math.abs(perMonth) >= 0.5 ? ` Over this period it has been ${perMonth > 0 ? "rising" : "falling"} about ${Math.abs(perMonth).toFixed(1)} ms a month.` : ""}`
    : undefined;

  return (
    <>
      <PageHead title="Recovery" area="recovery" back={{ href: "/body", label: "Body" }} dek={dek} aside={<RangeTabs current={range.id} base="/recovery" options={["30", "90", "180", "365", "all"]} />} />
      <StatRow>
        <Stat label="HRV, 7-night average" value={hrv7 != null ? `${Math.round(hrv7)} ms` : "–"} sub={sigH ? `30-day normal ${Math.round(sigH.baseline)} ms` : undefined} tone={sigH?.verdict === 1 ? "good" : sigH?.verdict === -1 ? "watch" : undefined} />
        <Stat label="Lowest HR, 7-night average" value={rhr7 != null ? `${rhr7.toFixed(1)} bpm` : "–"} sub={sigR ? `30-day normal ${sigR.baseline.toFixed(1)} bpm` : undefined} tone={sigR?.verdict === 1 ? "good" : sigR?.verdict === -1 ? "watch" : undefined} />
        <Stat label="HRV steadiness" value={cv[last] != null ? `${cv[last]!.toFixed(1)}%` : "–"} sub="night-to-night variation, lower is steadier" />
        <Stat label="Resilience" value={res != null ? <span className="capitalize">{RESILIENCE_LEVELS[res - 1]}</span> : "–"} sub="Oura's two-week read" />
      </StatRow>

      <Section title="Overnight HRV" hint={`Dots are single nights; the line is the ${smooth}-night average; the band is your normal range (30-day mean ± 1 SD).${cps.length ? " Dashed markers show where the level shifted and stayed shifted." : ""}`}>
        <LineChart
          days={w.days}
          fmt={metricFmt("hrv", u)}
          height={250}
          band={{ lo: sliceCol(hrvBand.lo, w), hi: sliceCol(hrvBand.hi, w), label: "Normal range" }}
          series={[
            { name: "Nightly", color: "var(--c-recovery)", kind: "dots", values: sliceCol(hrv, w) },
            { name: `${smooth}-night average`, color: "var(--c-recovery)", values: sliceCol(rolling(hrv, smooth), w) },
          ]}
          marks={cps.map((c) => ({ index: c.index, label: `${c.shift > 0 ? "+" : "−"}${Math.abs(Math.round(c.shift))} ms from ${fmtDay(w.days[c.index])}` }))}
        />
      </Section>

      <Section title="Lowest overnight heart rate" hint="Lower is generally better recovered. A jump of several beats above your band is one of the earliest signs of strain or illness.">
        <LineChart
          days={w.days}
          fmt={metricFmt("lowHr", u)}
          height={220}
          band={{ lo: sliceCol(rhrBand.lo, w), hi: sliceCol(rhrBand.hi, w), label: "Normal range" }}
          series={[
            { name: "Nightly", color: "var(--s8)", kind: "dots", values: sliceCol(rhr, w) },
            { name: `${smooth}-night average`, color: "var(--s8)", values: sliceCol(rolling(rhr, smooth), w) },
          ]}
        />
      </Section>

      <div className="grid gap-3.5 lg:grid-cols-2 lg:gap-4">
        <Section title="Skin temperature" hint={`Deviation from your own baseline. ${unitNote(b.unit)}`}>
          <BarChart
            labels={b.labels}
            isDays
            fmt={metricFmt("tempDev", u)}
            height={200}
            stacks={[
              { name: "Above baseline", color: "var(--s2)", values: b.group(temp).map((v) => (v != null && v > 0 ? v : null)) },
              { name: "Below baseline", color: "var(--s1)", values: b.group(temp).map((v) => (v != null && v <= 0 ? v : null)) },
            ]}
          />
        </Section>
        <Section title="When your heart rate bottoms out" hint="How far through the night the lowest point came. Late dips often follow late meals, alcohol or hard evening exercise.">
          <LineChart days={w.days} fmt={metricFmt("lowHrAt", u)} height={200} domain={[0, 1]} series={[{ name: "Nightly", color: "var(--s7)", kind: "dots", values: sliceCol(s.col("lowHrAt"), w) }, { name: `${smooth}-night average`, color: "var(--s7)", values: sliceCol(rolling(s.col("lowHrAt"), smooth), w) }]} />
        </Section>
      </div>

      <Section title="Nights that looked like strain" hint="HRV well below and heart rate well above your normal on the same night, with anything you tagged the day before.">
        {strain.length ? (
          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr><th>Night ending</th><th className="r">HRV</th><th className="r">Lowest HR</th><th className="r hidden sm:table-cell">Temperature</th><th className="r">Tagged before</th></tr>
              </thead>
              <tbody>
                {strain.slice(-12).reverse().map((r) => (
                  <tr key={r.day}>
                    <td className="wrap">{fmtDay(r.day, { year: true })}</td>
                    <td className="r">{fmtMetric("hrv", r.hrv, u)}</td>
                    <td className="r">{fmtMetric("lowHr", r.rhr, u)}</td>
                    <td className="r hidden sm:table-cell">{fmtMetric("tempDev", r.temp, u)}</td>
                    <td className="r wrap">{r.tags.length ? r.tags.join(", ") : <span className="text-ink-2">nothing</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {strain.length > 12 ? <p className="mt-2 text-sm text-ink-2">Showing the latest 12 of {strain.length}.</p> : null}
          </div>
        ) : (
          <p className="text-ink-2">None in this period.</p>
        )}
      </Section>

      <div className="grid gap-3.5 lg:grid-cols-2 lg:gap-4">
        <Section title="Readiness score" hint="Oura's daily score, for reference beside the raw signals above.">
          <LineChart days={w.days} fmt={metricFmt("readiness", u)} height={200} series={[{ name: "Daily", color: "var(--s1)", kind: "dots", values: sliceCol(s.col("readiness"), w) }, { name: `${smooth}-day average`, color: "var(--s1)", values: sliceCol(rolling(s.col("readiness"), smooth), w) }]} />
        </Section>
        {contribItems.length ? (
          <Section title="What held readiness back" hint="Oura's readiness contributors, averaged over this period, weakest first.">
            <MeterList items={contribItems} />
          </Section>
        ) : null}
      </div>

      {resc ? (
        <Section title="What your resilience is made of" hint="Oura builds its resilience level from three things over about two weeks. Each is scored out of 100.">
          <MeterList items={[{ label: "Sleep recovery", value: resc.sleep_recovery ?? null }, { label: "Daytime recovery", value: resc.daytime_recovery ?? null }, { label: "Stress load", value: resc.stress ?? null }]} />
        </Section>
      ) : null}

      <div className="grid gap-3.5 lg:grid-cols-2 lg:gap-4">
        <Section title="Breathing rate" hint="Very stable for most people; a sustained rise is worth noticing.">
          <LineChart days={w.days} fmt={metricFmt("breath", u)} height={180} series={[{ name: "Nightly", color: "var(--s3)", kind: "dots", values: sliceCol(s.col("breath"), w) }, { name: `${smooth}-night average`, color: "var(--s3)", values: sliceCol(rolling(s.col("breath"), smooth), w) }]} />
        </Section>
        <Section title="Blood oxygen" hint="Average overnight SpO2.">
          <LineChart days={w.days} fmt={metricFmt("spo2", u)} height={180} series={[{ name: "Nightly", color: "var(--s3)", kind: "dots", values: sliceCol(s.col("spo2"), w) }, { name: `${smooth}-night average`, color: "var(--s3)", values: sliceCol(rolling(s.col("spo2"), smooth), w) }]} />
        </Section>
      </div>
      <p className="dek px-1 text-sm text-ink-3">These are patterns in wearable data, not a diagnosis. If something here worries you, a clinician is the right person to ask.</p>
    </>
  );
}

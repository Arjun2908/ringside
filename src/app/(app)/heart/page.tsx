import { HeatGrid } from "@/components/charts/Heat";
import { LineChart } from "@/components/charts/LineChart";
import { Empty, PageHead, RangeTabs, Section, Stat, StatRow } from "@/components/ui";
import { mean, rolling, trend } from "@/lib/analytics";
import { fmtDay } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { metricFmt } from "@/lib/fmt";
import { requireUser } from "@/lib/session";
import { loadHeartHourly } from "@/lib/store";
import { loadView, parseRange, sliceCol, windowFor } from "@/lib/view";

export const metadata = { title: "Heart" };

const HOURS = Array.from({ length: 24 }, (_, h) => (h === 0 ? "12 am" : h === 12 ? "12 pm" : h < 12 ? `${h} am` : `${h - 12} pm`));

export default async function Heart({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  if (!s.days.length) return (<><PageHead title="Heart" /><Empty title="No data yet" /></>);
  const range = parseRange(q.range, "30");
  const w = windowFor(view, range);
  const u = view.units;
  const hourly = await loadHeartHourly(await getDb(), user.id, w.days[0], w.days[w.days.length - 1]);
  const gridDays = hourly.slice(-60);
  const byHour = Array.from({ length: 24 }, (_, h) => mean(hourly.map((d) => d.hourly[h])));
  const typical = byHour.filter((v): v is number => v != null);
  const peak = byHour.indexOf(Math.max(...typical));
  const trough = byHour.indexOf(Math.min(...typical));
  const vo2 = s.col("vo2"), age = s.col("vascAge");
  const vo2Now = vo2[s.last("vo2")], ageNow = age[s.last("vascAge")];
  const realAge = user.profile?.age ?? null;
  const vt = trend(vo2.filter((v) => v != null));
  const dayHr = sliceCol(s.col("dayHr"), w);

  const dek = typical.length
    ? `Across a typical day your heart rate bottoms out around ${HOURS[trough]} at ${Math.round(byHour[trough]!)} bpm and peaks around ${HOURS[peak]} at ${Math.round(byHour[peak]!)} bpm.`
    : "Heart-rate detail appears once the ring has synced a few days of readings.";

  return (
    <>
      <PageHead title="Heart" dek={dek} aside={<RangeTabs current={range.id} base="/heart" options={["14", "30", "90", "180", "365", "all"]} />} />
      <StatRow>
        <Stat label="Daytime heart rate" value={mean(dayHr) != null ? `${Math.round(mean(dayHr)!)} bpm` : "–"} sub="awake average" />
        <Stat label="Lowest overnight" value={mean(sliceCol(s.col("lowHr"), w)) != null ? `${mean(sliceCol(s.col("lowHr"), w))!.toFixed(1)} bpm` : "–"} sub="average of nightly lows" />
        <Stat label="VO2 max" value={vo2Now ?? "–"} sub={vt && vt.n >= 8 && Math.abs(vt.perStep * vt.n) >= 1 ? `${vt.perStep > 0 ? "up" : "down"} ${Math.abs(vt.perStep * vt.n).toFixed(1)} over your history` : "Oura's estimate, ml/kg/min"} />
        <Stat label="Cardiovascular age" value={ageNow ?? "–"} sub={ageNow != null && realAge != null ? (ageNow === realAge ? "same as your age" : `${Math.abs(realAge - ageNow)} yr ${ageNow < realAge ? "younger" : "older"} than you`) : "Oura's estimate"} tone={ageNow != null && realAge != null && ageNow < realAge ? "good" : undefined} />
      </StatRow>

      <div className="mt-6" />
      {gridDays.length >= 3 ? (
        <>
          <Section title="Around the clock" hint={`Average heart rate for each hour, one column per day${hourly.length > 60 ? " (latest 60 days)" : ""}. Night runs across the top; workouts stand out as the strongest blocks.`}>
            <HeatGrid
              rows={HOURS}
              cols={gridDays.map((d) => fmtDay(d.day))}
              cells={HOURS.map((_, h) => gridDays.map((d) => d.hourly[h]))}
              fmt={{ kind: "number", suffix: " bpm" }}
              rowLabelWidth={44}
              maxCell={22}
              colEvery={Math.max(1, Math.ceil(gridDays.length / 5))}
              colNames={gridDays.map((d) => fmtDay(d.day, { weekday: true }))}
              joiner=", "
            />
          </Section>
          <Section title="Your typical day" hint="Average heart rate by hour over this period.">
            <LineChart days={HOURS} labels={HOURS.map((h) => h.replace(" ", ""))} fmt={{ kind: "number", suffix: " bpm" }} height={200} series={[{ name: "Average", color: "var(--s8)", values: byHour }]} />
          </Section>
        </>
      ) : (
        <Section title="Around the clock">
          <p className="text-ink-2">Hour-by-hour heart rate shows up here after a few synced days.</p>
        </Section>
      )}

      <Section title="Daytime heart rate" hint="Average while awake. It tends to creep up with stress, poor sleep, heat and illness.">
        <LineChart days={w.days} fmt={metricFmt("dayHr", u)} height={200} series={[{ name: "Daily", color: "var(--s8)", kind: "dots", values: dayHr }, { name: "7-day average", color: "var(--s8)", values: sliceCol(rolling(s.col("dayHr"), 7, 4), w) }]} />
      </Section>

      <div className="grid gap-x-10 lg:grid-cols-2">
        <Section title="VO2 max" hint="Whole history. Oura updates this estimate every few days.">
          {s.last("vo2") >= 0 ? <LineChart days={s.days} fmt={metricFmt("vo2", u)} height={190} series={[{ name: "VO2 max", color: "var(--s1)", values: vo2, connect: true, step: true }]} /> : <p className="text-ink-2">No estimate yet. Oura needs a few tracked walks or runs.</p>}
        </Section>
        <Section title="Cardiovascular age" hint="Whole history. Based on how stiff your arteries appear from the pulse wave.">
          {s.last("vascAge") >= 0 ? <LineChart days={s.days} fmt={metricFmt("vascAge", u)} height={190} refs={realAge != null ? [{ y: realAge, label: "Your age" }] : []} series={[{ name: "Cardiovascular age", color: "var(--s1)", values: age, connect: true, step: true }]} /> : <p className="text-ink-2">No estimate yet.</p>}
        </Section>
      </div>
    </>
  );
}

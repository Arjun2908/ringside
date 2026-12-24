import { BarChart } from "@/components/charts/BarChart";
import { HeatCalendar } from "@/components/charts/Heat";
import { LineChart } from "@/components/charts/LineChart";
import { Empty, PageHead, RangeTabs, Section, Stat, StatRow } from "@/components/ui";
import { bucket, unitNote } from "@/lib/aggregate";
import { loadRatio, mean, present, rolling, weekdayProfile } from "@/lib/analytics";
import { WEEKDAYS, fmtDay, fmtDuration } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { metricFmt } from "@/lib/fmt";
import { fmtMetric } from "@/lib/metrics";
import type { WorkoutDoc } from "@/lib/oura/types";
import { requireUser } from "@/lib/session";
import { loadDocs } from "@/lib/store";
import type { DailyActivityDoc } from "@/lib/oura/types";
import { MeterList } from "@/components/Meters";
import { loadView, parseRange, sliceCol, windowFor, windowSeries } from "@/lib/view";

export const metadata = { title: "Activity" };

export default async function Activity({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  if (s.last("steps") < 0) return (<><PageHead title="Activity" area="activity" back={{ href: "/body", label: "Body" }} /><Empty title="No activity data yet">Steps and calories appear after your first synced day.</Empty></>);
  const range = parseRange(q.range);
  const w = windowFor(view, range);
  const u = view.units;
  const goal = view.stepGoal;
  const steps = sliceCol(s.col("steps"), w);
  const have = present(steps);
  const hit = have.filter((v) => v >= goal).length;
  const b = bucket(w.days, 92);
  const lr = loadRatio(s);
  const lrNow = lr[s.last("activeCal")];
  const wd = weekdayProfile(windowSeries(view, w), "steps");
  const workouts = (await loadDocs<WorkoutDoc>(await getDb(), user.id, "workout", w.days[0], w.days[w.days.length - 1])).reverse();
  const avgSteps = mean(steps);
  const lastDay = s.days[s.last("steps")];
  const [actDoc] = await loadDocs<DailyActivityDoc>(await getDb(), user.id, "daily_activity", lastDay, lastDay);
  const met = actDoc?.met_5min ?? [];
  const hourLabel = (k: number) => { const h = (4 + Math.floor((k * 5) / 60)) % 24; return h === 0 ? "12am" : h === 12 ? "12pm" : h < 12 ? `${h}am` : `${h - 12}pm`; };
  const contrib = Object.entries(s.rows[s.last("steps")]?.ac ?? {}).map(([k, v]) => ({ label: k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()), value: v })).sort((a, b) => a.value - b.value);
  const calTarget = actDoc?.target_calories ?? null;

  const dek = avgSteps != null ? `${Math.round(avgSteps).toLocaleString("en-US")} steps a day on average, hitting ${goal.toLocaleString("en-US")} on ${hit} of ${have.length} days.${lrNow != null ? ` This week's load is ${lrNow.toFixed(2)}× your four-week norm.` : ""}` : undefined;

  return (
    <>
      <PageHead title="Activity" area="activity" back={{ href: "/body", label: "Body" }} dek={dek} aside={<RangeTabs current={range.id} base="/activity" />} />
      <StatRow>
        <Stat label="Steps, daily average" value={avgSteps != null ? Math.round(avgSteps).toLocaleString("en-US") : "–"} sub={`goal ${goal.toLocaleString("en-US")}`} />
        <Stat label="Goal days" value={have.length ? `${Math.round((hit / have.length) * 100)}%` : "–"} sub={`${hit} of ${have.length}`} />
        <Stat label="Active calories" value={fmtMetric("activeCal", mean(sliceCol(s.col("activeCal"), w)), u)} sub="daily average" />
        <Stat label="Load, week vs month" value={lrNow != null ? `${lrNow.toFixed(2)}×` : "–"} sub={lrNow == null ? undefined : lrNow > 1.5 ? "a spike; recovery may lag" : lrNow < 0.8 ? "easing off" : "steady"} tone={lrNow != null && lrNow > 1.5 ? "watch" : undefined} />
      </StatRow>

      <Section title="Steps" hint={`Bars are ${b.unit === "day" ? "days" : b.unit === "week" ? "weekly averages" : "monthly averages"}; the line is the 7-day average.`}>
        <BarChart labels={b.labels} isDays fmt={metricFmt("steps", u)} height={230} stacks={[{ name: "Steps", color: "var(--c-activity)", values: b.group(steps) }]} refs={[{ y: goal, label: "Goal" }]} overlay={b.unit === "day" ? { name: "7-day average", values: sliceCol(rolling(s.col("steps"), 7), w) } : undefined} />
      </Section>

      {met.length > 12 ? (
        <Section title="Effort through the day" hint={`${fmtDay(lastDay, { weekday: true })}, from 4 am. METs measure intensity: 1 is sitting still, 3 a brisk walk, 8 and up a hard run.${calTarget ? ` Active calories: ${Math.round(actDoc!.active_calories)} of a ${Math.round(calTarget)} kcal target.` : ""}`}>
          <LineChart days={met.map((_, k) => String(k))} labels={met.map((_, k) => hourLabel(k))} fmt={{ kind: "number", digits: 1, suffix: " MET" }} domain={[0, null]} height={200} series={[{ name: "Intensity", color: "var(--c-activity)", values: met, kind: "area" }]} hideTable />
        </Section>
      ) : null}

      <Section title="How hard you moved" hint={`Minutes at each intensity. ${unitNote(b.unit)}`}>
        <BarChart
          labels={b.labels}
          isDays
          fmt={{ kind: "duration" }}
          height={220}
          stacks={[
            { name: "Low", color: "var(--o1)", values: b.group(sliceCol(s.col("lowMin"), w)) },
            { name: "Medium", color: "var(--o2)", values: b.group(sliceCol(s.col("medMin"), w)) },
            { name: "High", color: "var(--o3)", values: b.group(sliceCol(s.col("highMin"), w)) },
          ]}
        />
      </Section>

      <div className="grid gap-3.5 lg:grid-cols-2 lg:gap-4">
        <Section title="Training load" hint="This week's active calories against your four-week average. Between the dashed lines is steady; well above is a jump your body has not adapted to yet.">
          <LineChart days={w.days} fmt={{ kind: "number", digits: 2, suffix: "×" }} height={200} refs={[{ y: 1.3, label: "Upper" }, { y: 0.8, label: "Lower" }]} series={[{ name: "Load ratio", color: "var(--s1)", values: sliceCol(lr, w) }]} />
        </Section>
        <Section title="By day of the week" hint="Average steps.">
          <BarChart labels={WEEKDAYS} fmt={metricFmt("steps", u)} height={200} stacks={[{ name: "Average steps", color: "var(--c-activity)", values: wd.map((x) => x.mean) }]} refs={[{ y: goal, label: "Goal" }]} />
        </Section>
      </div>

      {w.days.length >= 60 ? (
        <Section title="Every day at a glance" hint="Darker means more steps.">
          <HeatCalendar days={w.days} values={steps} fmt={metricFmt("steps", u)} />
        </Section>
      ) : null}

      {contrib.length ? (
        <Section title="What shaped your activity score" hint={`Oura's activity contributors for ${fmtDay(lastDay, { weekday: true })}, weakest first.`}>
          <MeterList items={contrib} />
        </Section>
      ) : null}

      <Section title="Sitting still" hint="Sedentary time, with inactivity alerts as a rough count of long unbroken stretches.">
        <LineChart days={w.days} fmt={{ kind: "duration" }} height={190} series={[{ name: "Daily", color: "var(--s7)", kind: "dots", values: sliceCol(s.col("sedentaryMin"), w) }, { name: "7-day average", color: "var(--s7)", values: sliceCol(rolling(s.col("sedentaryMin"), 7), w) }]} />
      </Section>

      <Section title="Workouts" hint={`${workouts.length} in this period.`}>
        {workouts.length ? (
          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr><th>Day</th><th>Activity</th><th className="r">Time</th><th className="r hidden sm:table-cell">Effort</th><th className="r hidden sm:table-cell">Calories</th><th className="r">Distance</th></tr>
              </thead>
              <tbody>
                {workouts.slice(0, 20).map((wk) => (
                  <tr key={wk.id}>
                    <td>{fmtDay(wk.day, { weekday: true })}</td>
                    <td className="capitalize">{wk.label || wk.activity.replace(/_/g, " ")}</td>
                    <td className="r">{fmtDuration((Date.parse(wk.end_datetime) - Date.parse(wk.start_datetime)) / 60000)}</td>
                    <td className="r hidden capitalize sm:table-cell">{wk.intensity}</td>
                    <td className="r hidden sm:table-cell">{wk.calories != null ? `${Math.round(wk.calories)} kcal` : "–"}</td>
                    <td className="r">{wk.distance != null ? fmtMetric("walkEqKm", wk.distance / 1000, u) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {workouts.length > 20 ? <p className="mt-2 text-sm text-ink-2">Showing the latest 20.</p> : null}
          </div>
        ) : (
          <p className="text-ink-2">No workouts recorded in this period.</p>
        )}
      </Section>
    </>
  );
}

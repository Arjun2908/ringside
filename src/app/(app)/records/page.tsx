import { Empty, PageHead, Section, Stat, StatRow } from "@/components/ui";
import { periodMean, present, records, streaks, sum } from "@/lib/analytics";
import { MONTHS, addDays, fmtDay, fmtDuration } from "@/lib/dates";
import { METRIC, fmtMetric, lc, type MetricKey } from "@/lib/metrics";
import { requireUser } from "@/lib/session";
import { loadView } from "@/lib/view";

export const metadata = { title: "Records" };

const RECORD_KEYS: MetricKey[] = ["totalSleep", "sleepScore", "deep", "rem", "efficiency", "hrv", "lowHr", "readiness", "steps", "activeCal", "recoveryMin", "stressMin", "workoutMin"];
const MONTH_HEAD: Partial<Record<MetricKey, string>> = { totalSleep: "Sleep", hrv: "HRV", lowHr: "Low HR", readiness: "Readiness", steps: "Steps", stressMin: "Stressed" };
const YEAR_KEYS: MetricKey[] = ["totalSleep", "sleepScore", "hrv", "lowHr", "readiness", "steps", "activeCal", "stressMin", "recoveryMin"];

export default async function Records() {
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  if (s.days.length < 7) return (<><PageHead title="Records" area="insight" back={{ href: "/insights", label: "Insights" }} /><Empty title="Records need at least a week of data" /></>);
  const u = view.units;
  const need = view.need.minutes, goal = view.stepGoal;
  const total = s.col("totalSleep"), steps = s.col("steps"), ready = s.col("readiness"), bed = s.col("bedStart");
  const recs = records(s, RECORD_KEYS);
  const typicalBed = present(bed).sort((a, b) => a - b)[Math.floor(present(bed).length / 2)];
  const st = [
    { label: `Slept at least ${fmtDuration(need - 30)}`, ...streaks(s, (i) => (total[i] == null ? null : total[i]! >= need - 30)) },
    { label: `${goal.toLocaleString("en-US")} steps or more`, ...streaks(s, (i) => (steps[i] == null ? null : steps[i]! >= goal)) },
    { label: "Readiness 80 or higher", ...streaks(s, (i) => (ready[i] == null ? null : ready[i]! >= 80)) },
    { label: "In bed within 30 minutes of your usual time", ...streaks(s, (i) => (bed[i] == null ? null : Math.abs(bed[i]! - typicalBed) <= 30)) },
  ];
  const thisYear = view.today.slice(0, 4);
  const y0 = `${thisYear}-01-01`;
  const sameSpanLast: [string, string] = [addDays(y0, -365), addDays(view.today, -365)];
  const hoursSlept = sum(total) / 60;
  const walked = sum(s.col("walkEqKm"));

  // Last twelve calendar months as rows of averages.
  const months: string[] = [];
  for (let k = 11; k >= 0; k--) {
    const d = new Date(Date.UTC(Number(view.today.slice(0, 4)), Number(view.today.slice(5, 7)) - 1 - k, 1));
    months.push(d.toISOString().slice(0, 7));
  }
  const monthKeys: MetricKey[] = ["totalSleep", "hrv", "lowHr", "readiness", "steps", "stressMin"];

  return (
    <>
      <PageHead title="Records" area="insight" back={{ href: "/insights", label: "Insights" }} dek={`${present(total).length.toLocaleString("en-US")} nights on record since ${fmtDay(s.days[0], { year: true })}.`} />
      <StatRow>
        <Stat label="Time asleep, all told" value={`${Math.round(hoursSlept).toLocaleString("en-US")} h`} sub={`about ${Math.round(hoursSlept / 24)} full days`} />
        <Stat label="Steps, all told" value={`${(sum(steps) / 1e6).toFixed(2)}M`} />
        <Stat label="Distance on foot" value={fmtMetric("walkEqKm", walked, u)} sub="walking equivalent" />
        <Stat label="Workouts logged" value={sum(s.col("workoutCount")).toLocaleString("en-US")} sub={fmtDuration(sum(s.col("workoutMin")))} />
      </StatRow>

      <Section title="Streaks" hint="Consecutive days. A day with no data ends a run.">
        <div className="overflow-x-auto">
          <table className="data">
            <thead><tr><th>Streak</th><th className="r">Now</th><th className="r">Longest</th><th className="r hidden sm:table-cell">When</th></tr></thead>
            <tbody>
              {st.map((x) => (
                <tr key={x.label}>
                  <td className="wrap">{x.label}</td>
                  <td className="r font-semibold">{x.current ? `${x.current.length} d` : "0 d"}</td>
                  <td className="r">{x.best ? `${x.best.length} d` : "–"}</td>
                  <td className="r hidden text-ink-2 sm:table-cell">{x.best ? `${fmtDay(x.best.start, { year: true })} to ${fmtDay(x.best.end)}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Personal records" hint="Single-day extremes across your whole history.">
        <div className="overflow-x-auto">
          <table className="data">
            <thead><tr><th>Record</th><th className="r">Value</th><th className="r">On</th></tr></thead>
            <tbody>
              {recs.map((r) => (
                <tr key={`${r.key}-${r.kind}`}>
                  <td className="wrap">{r.kind === "high" ? "Highest" : "Lowest"} {lc(r.key).replace(/^(lowest|highest) /, "")}</td>
                  <td className="r font-semibold">{fmtMetric(r.key, r.value, u)}</td>
                  <td className="r text-ink-2">{fmtDay(r.day, { year: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title={`${thisYear} so far`} hint="Averages since January 1, against the same stretch of last year where there is data.">
        <div className="overflow-x-auto">
          <table className="data">
            <thead><tr><th>Metric</th><th className="r">{thisYear}</th><th className="r hidden sm:table-cell">{Number(thisYear) - 1}, same dates</th><th className="r">Change</th></tr></thead>
            <tbody>
              {YEAR_KEYS.map((k) => {
                const a = periodMean(s, k, y0, view.today);
                const b = periodMean(s, k, sameSpanLast[0], sameSpanLast[1]);
                return (
                  <tr key={k}>
                    <td>{METRIC[k].label}</td>
                    <td className="r font-semibold">{fmtMetric(k, a.mean, u)}</td>
                    <td className="r hidden text-ink-2 sm:table-cell">{b.n >= 10 ? fmtMetric(k, b.mean, u) : "–"}</td>
                    <td className="r">{a.mean != null && b.mean != null && b.n >= 10 ? fmtMetric(k, a.mean - b.mean, u, { delta: true }) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Month by month" hint="Averages for the last twelve months.">
        <div className="overflow-x-auto">
          <table className="data">
            <thead><tr><th>Month</th>{monthKeys.map((k, i) => <th key={k} className={`r ${i === 2 || i === 5 ? "hidden sm:table-cell" : ""}`}>{MONTH_HEAD[k] ?? METRIC[k].label}</th>)}</tr></thead>
            <tbody>
              {months.map((m) => {
                const end = addDays(new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1)).toISOString().slice(0, 10), -1);
                const cells = monthKeys.map((k) => periodMean(s, k, `${m}-01`, end));
                if (!cells.some((c) => c.n > 0)) return null;
                return (
                  <tr key={m}>
                    <td>{MONTHS[Number(m.slice(5, 7)) - 1]} ’{m.slice(2, 4)}</td>
                    {cells.map((c, i) => <td key={i} className={`r ${i === 2 || i === 5 ? "hidden sm:table-cell" : ""}`}>{c.n >= 3 ? fmtMetric(monthKeys[i], c.mean, u) : "–"}</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}

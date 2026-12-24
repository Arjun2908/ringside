import Link from "next/link";
import { Suspense } from "react";
import { HeatGrid } from "@/components/charts/Heat";
import { ScatterChart } from "@/components/charts/ScatterChart";
import { MetricPicker, OptionPicker } from "@/components/MetricPicker";
import { Empty, Mark, PageHead, Section, Stat } from "@/components/ui";
import { correlate, correlationMatrix, detrend, drivers, lagged, mean, quantile, spearman } from "@/lib/analytics";
import { metricFmt } from "@/lib/fmt";
import { METRIC, fmtMetric, isMetricKey, type MetricKey, lc } from "@/lib/metrics";
import { requireUser } from "@/lib/session";
import { loadView } from "@/lib/view";

export const metadata = { title: "Lab" };

const MATRIX: MetricKey[] = ["totalSleep", "efficiency", "deep", "rem", "bedStart", "hrv", "lowHr", "readiness", "stressMin", "recoveryMin", "steps", "activeCal", "sedentaryMin", "tempDev"];
const SHORT: Partial<Record<MetricKey, string>> = { totalSleep: "Sleep", efficiency: "Effic.", deep: "Deep", rem: "REM", bedStart: "Bedtime", hrv: "HRV", lowHr: "Low HR", readiness: "Ready", stressMin: "Stress", recoveryMin: "Restore", steps: "Steps", activeCal: "Act. cal", sedentaryMin: "Sitting", tempDev: "Temp" };
const EVIDENCE = { strong: "Strong", moderate: "Moderate", weak: "Weak" } as const;

export default async function Lab({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  if (s.days.length < 45) return (<><PageHead title="Lab" area="insight" back={{ href: "/insights", label: "Insights" }} /><Empty title="The lab needs about six weeks of data">Relationships between metrics only mean something with enough days behind them. Come back once more history has synced.</Empty></>);
  const u = view.units;
  const y: MetricKey = q.y && isMetricKey(q.y) ? q.y : "hrv";
  const all = drivers(s, y);
  const real = all.filter((d) => !d.definitional);
  const top = real.filter((d) => d.evidence !== "weak").slice(0, 12);
  const first = top[0] ?? real[0];
  const x: MetricKey | null = q.x && isMetricKey(q.x) && q.x !== y ? q.x : (first?.x ?? null);
  const lag = q.lag === "1" ? 1 : q.lag === "0" ? 0 : (q.x ? 0 : (first?.lag ?? 0));

  let pair = null;
  if (x) {
    const xs = lag ? lagged(s.col(x), lag) : s.col(x);
    const ys = s.col(y);
    const raw = correlate(xs, ys);
    const adj = spearman(lag ? lagged(detrend(s.col(x)), lag) : detrend(s.col(x)), detrend(ys));
    const points = s.days.map((day, i) => (xs[i] != null && ys[i] != null ? { x: xs[i]!, y: ys[i]!, day } : null)).filter((p): p is { x: number; y: number; day: string } => p != null);
    const q1 = quantile(xs, 0.25), q3 = quantile(xs, 0.75);
    const lowY = mean(ys.filter((_, i) => xs[i] != null && q1 != null && xs[i]! <= q1));
    const highY = mean(ys.filter((_, i) => xs[i] != null && q3 != null && xs[i]! >= q3));
    pair = { raw, adj, points, lowY, highY, n: points.length };
  }
  const matrix = correlationMatrix(s, MATRIX);
  const when = (l: number) => (l ? "the day before" : "the same day");
  const tests = all.length;

  return (
    <>
      <PageHead title="Lab" area="insight" back={{ href: "/insights", label: "Insights" }} dek="Pick an outcome and see what tends to move with it, across every day on record. Rank correlations, slow trends removed, corrected for the number of things tested." />
      <div className="relative flex flex-wrap items-end gap-x-4 gap-y-3">
        <Suspense>
          <MetricPicker param="y" value={y} label="Outcome" />
          <MetricPicker param="x" value={x ?? ""} label="Compared with" />
          <OptionPicker param="lag" value={String(lag)} label="Timing" options={[{ value: "0", label: "Same day" }, { value: "1", label: "The day before" }]} />
        </Suspense>
      </div>

      {x && pair ? (
        <Section
          title={`${METRIC[y].label} against ${lc(x)} ${when(lag)}`}
          hint={
            pair.adj
              ? `After removing slow trends the two ${Math.abs(pair.adj.r) < 0.1 ? "barely move together" : pair.adj.r > 0 ? "rise and fall together" : "move in opposite directions"} (rank correlation ${pair.adj.r.toFixed(2)} over ${pair.adj.n} days${pair.raw ? `; ${pair.raw.r.toFixed(2)} on the raw values plotted here` : ""}).`
              : "Not enough overlapping days to say anything yet."
          }
        >
          <div className="grid gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
            <ScatterChart points={pair.points} xFmt={metricFmt(x, u)} yFmt={metricFmt(y, u)} xLabel={`${METRIC[x].label}${lag ? ", day before" : ""}`} yLabel={METRIC[y].label} fit={pair.raw ?? undefined} />
            <div className="grid content-start gap-4">
              <Stat label={`${METRIC[y].label} when ${lc(x)} is in your top quarter`} value={fmtMetric(y, pair.highY, u)} />
              <Stat label="When it is in your bottom quarter" value={fmtMetric(y, pair.lowY, u)} sub={pair.highY != null && pair.lowY != null ? `a gap of ${fmtMetric(y, pair.highY - pair.lowY, u, { delta: true })}` : undefined} />
              <p className="text-sm text-ink-2">A correlation shows two things travel together. It cannot say which causes which, or whether a third thing drives both. To test a hunch, change one thing on purpose and log it under <Link className="link" href="/experiments">Experiments</Link>.</p>
            </div>
          </div>
        </Section>
      ) : null}

      <Section title={`What moves with ${lc(y)}`} hint={`Ranked by strength. Pairs that are related by definition (a score and its own ingredients) are left out. ${tests} pairs were tested, so each needs to clear a higher bar to count as more than luck.`}>
        {top.length ? (
          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr><th>Metric</th><th>When</th><th className="r hidden sm:table-cell">Direction</th><th className="r">Corr.</th><th className="r hidden sm:table-cell">Typical effect</th><th className="r">Evidence</th></tr>
              </thead>
              <tbody>
                {top.map((d) => (
                  <tr key={`${d.x}-${d.lag}`}>
                    <td className="wrap"><Link className="link" href={`/lab?y=${y}&x=${d.x}&lag=${d.lag}`} scroll={false}>{METRIC[d.x].label}</Link></td>
                    <td>{d.lag ? "Day before" : "Same day"}</td>
                    <td className="r hidden sm:table-cell">{d.r > 0 ? "Together" : "Opposite"}</td>
                    <td className="r">{d.r.toFixed(2)}</td>
                    <td className="r hidden sm:table-cell">{fmtMetric(y, d.effect, u, { delta: true })}</td>
                    <td className="r"><span className="inline-flex items-center gap-1">{d.evidence === "strong" ? <Mark tone="good" /> : <Mark tone="note" />}{EVIDENCE[d.evidence]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="dek mt-3 text-sm text-ink-2">&ldquo;Typical effect&rdquo; is the change in {lc(y)} that goes with an ordinary-sized swing (one standard deviation) in the other metric.</p>
          </div>
        ) : (
          <p className="text-ink-2">Nothing clears the bar yet. That is a real answer too: with this much data, no other metric reliably moves with {lc(y)}.</p>
        )}
      </Section>

      <Section title="Everything against everything" hint="Blue cells move together, red cells move opposite, pale cells are unrelated. Same-day, slow trends removed. Columns run in the same order as the rows. Tap a cell to open that pair above.">
        <HeatGrid
          rows={MATRIX.map((k) => METRIC[k].label)}
          cols={MATRIX.map((k) => SHORT[k] ?? k)}
          cells={matrix.cells.map((r, i) => r.map((c, j) => (i === j ? null : (c?.r ?? null))))}
          mode="div"
          domain={[-1, 1]}
          fmt={{ kind: "number", digits: 2 }}
          showValues
          rowLabelWidth={150}
          maxCell={52}
          colNames={MATRIX.map((k) => METRIC[k].label)}
          joiner=" × "
          hrefs={MATRIX.map((a) => MATRIX.map((b) => (a === b ? null : `/lab?y=${a}&x=${b}&lag=0`)))}
        />
      </Section>
    </>
  );
}

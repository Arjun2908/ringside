import { Suspense } from "react";
import { BarChart } from "@/components/charts/BarChart";
import { HeatCalendar } from "@/components/charts/Heat";
import { LineChart } from "@/components/charts/LineChart";
import { MetricPicker } from "@/components/MetricPicker";
import { Empty, PageHead, RangeTabs, Section, Stat, StatRow } from "@/components/ui";
import { changePoints, histogram, mean, monthProfile, monthlyMeans, normalBand, periodMean, rolling, sd, trend, weekdayProfile } from "@/lib/analytics";
import { MONTHS, WEEKDAYS, addDays, fmtDay } from "@/lib/dates";
import { fmtValue, metricFmt } from "@/lib/fmt";
import { METRIC, fmtMetric, isMetricKey, type MetricKey, lc } from "@/lib/metrics";
import { requireUser } from "@/lib/session";
import { loadView, parseRange, sliceCol, windowFor, windowSeries } from "@/lib/view";

export const metadata = { title: "Trends" };

const YEAR_COLORS = ["var(--muted)", "var(--s2)", "var(--s1)"];

export default async function Trends({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  if (!s.days.length) return (<><PageHead title="Trends" area="insight" back={{ href: "/insights", label: "Insights" }} /><Empty title="No data yet" /></>);
  const key: MetricKey = q.m && isMetricKey(q.m) ? q.m : "hrv";
  const def = METRIC[key];
  const range = parseRange(q.range, "180");
  const w = windowFor(view, range);
  const u = view.units;
  const fmt = metricFmt(key, u);
  const col = s.col(key);
  const vals = sliceCol(col, w);
  const ws = windowSeries(view, w);
  const smooth = w.days.length <= 45 ? 7 : w.days.length <= 200 ? 14 : 28;
  const band = normalBand(col, 30);

  const from = w.days[0], to = w.days[w.days.length - 1];
  const cur = periodMean(s, key, from, to);
  const prev = periodMean(s, key, addDays(from, -w.days.length), addDays(from, -1));
  const lastYear = periodMean(s, key, addDays(from, -365), addDays(to, -365));
  const tr = trend(vals);
  const cps = changePoints(vals, { minSegment: Math.max(10, Math.round(w.days.length / 12)), minZ: 4.5, maxPoints: 3 });
  const perMonth = tr ? tr.perStep * 30 : null;
  const spread = sd(vals);
  const wd = weekdayProfile(ws, key);
  const mp = monthProfile(s, key);
  const haveSeasons = mp.filter((x) => x.n >= 8).length >= 10;
  const delta = (a: number | null, b: number | null) => (a != null && b != null ? fmtMetric(key, a - b, u, { delta: true }) : null);
  const verdict = (a: number | null, b: number | null): "good" | "watch" | undefined => {
    if (a == null || b == null || def.better === "none" || spread == null || Math.abs(a - b) < spread * 0.2) return undefined;
    return a > b === (def.better === "up") ? "good" : "watch";
  };

  // Year over year: one line per calendar year, month by month.
  const mm = monthlyMeans(s, key);
  const years = [...new Set(mm.map((x) => x.month.slice(0, 4)))].slice(-3);
  const yoy = years.map((y, i) => ({ name: y, color: YEAR_COLORS[YEAR_COLORS.length - years.length + i], values: MONTHS.map((_, m) => mm.find((x) => x.month === `${y}-${String(m + 1).padStart(2, "0")}` && x.n >= 5)?.mean ?? null) }));
  const hist = histogram(vals, 12);

  const dek =
    cur.mean != null
      ? `${def.label} averaged ${fmtMetric(key, cur.mean, u)} over ${range.days ? `the last ${range.label}` : "your whole history"}${tr && tr.p < 0.05 && perMonth != null && spread && Math.abs(perMonth) > spread * 0.03 ? `, ${perMonth > 0 ? "rising" : "falling"} about ${fmtMetric(key, Math.abs(perMonth), u, { delta: true }).replace(/^[+−]/, "")} a month` : ", with no clear direction"}.`
      : `No ${lc(key)} values in this period.`;

  return (
    <>
      <PageHead title="Trends" area="insight" back={{ href: "/insights", label: "Insights" }} dek={dek} />
      <div className="relative flex flex-wrap items-end gap-x-4 gap-y-3">
        <Suspense>
          <MetricPicker param="m" value={key} label="Metric" />
        </Suspense>
        <RangeTabs current={range.id} base="/trends" params={{ m: key }} />
      </div>

      <StatRow>
        <Stat label="Average" value={fmtMetric(key, cur.mean, u)} sub={`${cur.n} days with data`} />
        <Stat label="Against the period before" value={delta(cur.mean, prev.mean) ?? "–"} sub={prev.mean != null ? `was ${fmtMetric(key, prev.mean, u)}` : "no earlier data"} tone={verdict(cur.mean, prev.mean)} />
        <Stat label="Against a year earlier" value={delta(cur.mean, lastYear.n >= 5 ? lastYear.mean : null) ?? "–"} sub={lastYear.n >= 5 ? `was ${fmtMetric(key, lastYear.mean, u)}` : "not enough history"} tone={verdict(cur.mean, lastYear.n >= 5 ? lastYear.mean : null)} />
        <Stat label="Day-to-day spread" value={spread != null ? fmtMetric(key, spread, u, { delta: true }).replace(/^[+−]/, "±") : "–"} sub="one standard deviation" />
      </StatRow>

      <Section title={def.label} hint={`Dots are single days; the line is the ${smooth}-day average; the band is your normal range at the time.${cps.length ? " Dashed markers show sustained shifts in level." : ""}`}>
        <LineChart
          days={w.days}
          fmt={fmt}
          height={270}
          band={{ lo: sliceCol(band.lo, w), hi: sliceCol(band.hi, w), label: "Normal range" }}
          series={[
            { name: "Daily", color: "var(--s1)", kind: "dots", values: vals },
            { name: `${smooth}-day average`, color: "var(--s1)", values: sliceCol(rolling(col, smooth), w) },
          ]}
          marks={cps.map((c) => ({ index: c.index, label: `${fmtMetric(key, c.shift, u, { delta: true })} from ${fmtDay(w.days[c.index])}` }))}
        />
      </Section>

      {w.days.length >= 60 ? (
        <Section title="Every day at a glance" hint={def.better === "down" ? "Darker means higher, which for this metric is the less welcome direction." : "Darker means higher."}>
          <HeatCalendar days={w.days} values={vals} fmt={fmt} />
        </Section>
      ) : null}

      <div className="grid gap-3.5 lg:grid-cols-2 lg:gap-4">
        <Section title="By day of the week" hint="Average for each weekday in this period.">
          <LineChart days={WEEKDAYS} labels={WEEKDAYS} fmt={fmt} height={190} series={[{ name: "Average", color: "var(--s1)", values: wd.map((x) => x.mean) }]} />
        </Section>
        <Section title="How the days are spread" hint="How many days landed in each range.">
          <BarChart labels={hist.map((h) => fmtValue(fmt, (h.x0 + h.x1) / 2))} fmt={{ kind: "number", suffix: " days" }} height={190} stacks={[{ name: "Days", color: "var(--s1)", values: hist.map((h) => h.n) }]} />
        </Section>
      </div>

      {years.length >= 2 ? (
        <Section title="Year over year" hint="Monthly averages, one line per year, whole history.">
          <LineChart days={MONTHS} labels={MONTHS} fmt={fmt} height={220} series={yoy} />
        </Section>
      ) : null}

      {haveSeasons ? (
        <Section title="Through the seasons" hint={`Average for each calendar month across all ${years.length} years on record${mean(mp.map((x) => x.mean)) != null ? "" : ""}.`}>
          <LineChart days={MONTHS} labels={MONTHS} fmt={fmt} height={190} series={[{ name: "Average", color: "var(--s1)", values: mp.map((x) => (x.n >= 8 ? x.mean : null)) }]} />
        </Section>
      ) : null}
    </>
  );
}

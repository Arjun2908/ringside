import Link from "next/link";
import { Sparkline } from "@/components/charts/LineChart";
import { PageHead } from "@/components/ui";
import { mean, signalAt } from "@/lib/analytics";
import { fmtDuration } from "@/lib/dates";
import { fmtMetric, type MetricKey } from "@/lib/metrics";
import { BODY } from "@/lib/nav";
import { requireUser } from "@/lib/session";
import { loadView } from "@/lib/view";

export const metadata = { title: "Body" };

export default async function Body() {
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  const u = view.units;
  const at = (k: MetricKey) => s.last(k);
  const val = (k: MetricKey) => (at(k) >= 0 ? s.col(k)[at(k)] : null);
  const week = (k: MetricKey) => mean(s.col(k).slice(-7));
  const word = (k: MetricKey) => {
    const sig = at(k) >= 0 ? signalAt(s, k, at(k)) : null;
    return !sig || sig.z == null ? "building your normal" : Math.abs(sig.z) < 1 ? "in your normal range" : `${sig.z > 0 ? "above" : "below"} your normal`;
  };
  const cards: Record<string, { figure: string; unit: string; line: string; metric: MetricKey; color: string }> = {
    "/sleep": { figure: val("totalSleep") != null ? fmtDuration(val("totalSleep")!) : "–", unit: "last night", line: `${week("totalSleep") != null ? fmtDuration(week("totalSleep")!) : "–"} a night this week, need ${fmtDuration(view.need.minutes)}`, metric: "totalSleep", color: "var(--c-sleep)" },
    "/recovery": { figure: val("hrv") != null ? `${Math.round(val("hrv")!)}` : "–", unit: "ms HRV", line: `HRV ${word("hrv")}; lowest heart rate ${fmtMetric("lowHr", val("lowHr"), u)}`, metric: "hrv", color: "var(--c-recovery)" },
    "/stress": { figure: val("stressMin") != null ? fmtDuration(val("stressMin")!) : "–", unit: "stressed", line: `${val("recoveryMin") != null ? fmtDuration(val("recoveryMin")!) : "–"} restored on the same day`, metric: "stressMin", color: "var(--c-stress)" },
    "/activity": { figure: val("steps") != null ? Math.round(val("steps")!).toLocaleString("en-US") : "–", unit: "steps", line: `${week("steps") != null ? Math.round(week("steps")!).toLocaleString("en-US") : "–"} a day this week, goal ${view.stepGoal.toLocaleString("en-US")}`, metric: "steps", color: "var(--c-activity)" },
    "/heart": { figure: val("dayHr") != null ? `${Math.round(val("dayHr")!)}` : "–", unit: "bpm by day", line: `VO2 max ${val("vo2") ?? "–"}, cardiovascular age ${val("vascAge") ?? "–"}`, metric: "dayHr", color: "var(--c-heart)" },
  };
  return (
    <>
      <PageHead title="Body" area="recovery" dek="Five views of the same person. Each opens into its own history." />
      <div className="grid gap-3.5 sm:grid-cols-2 lg:gap-4">
        {BODY.map((n) => {
          const c = cards[n.href];
          return (
            <Link key={n.href} href={n.href} className="card card-pad overflow-hidden">
              <div className="pointer-events-none absolute -top-16 -right-10 h-40 w-40 rounded-full opacity-25 blur-3xl" style={{ background: c.color }} aria-hidden />
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <span className="h-2 w-2 rounded-full" style={{ background: c.color }} aria-hidden />
                    {n.label}
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="figure text-[2.6rem]">{c.figure}</span>
                    <span className="text-sm text-ink-2">{c.unit}</span>
                  </div>
                </div>
                <Sparkline values={s.col(c.metric).slice(-21)} color={c.color} width={110} height={52} />
              </div>
              <p className="relative mt-3 text-sm text-ink-2">{c.line}</p>
            </Link>
          );
        })}
      </div>
    </>
  );
}

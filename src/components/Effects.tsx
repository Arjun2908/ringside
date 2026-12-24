import { verdictFor, type Comparison } from "@/lib/analytics";
import { METRIC, fmtMetric, type MetricKey, type Units } from "@/lib/metrics";
import { Mark } from "./ui";

const WORD = { better: "Better", worse: "Worse", unclear: "No clear change", changed: "Changed" } as const;
const SHORT = { better: "Better", worse: "Worse", unclear: "Unclear", changed: "Changed" } as const;

/** Before/after (or without/with) table: the two averages, the gap with its plausible range, and a plain verdict. */
export function EffectTable({ rows, units, aLabel, bLabel }: { rows: { key: MetricKey; cmp: Comparison }[]; units: Units; aLabel: string; bLabel: string }) {
  if (!rows.length) return <p className="text-ink-2">Not enough days on both sides to compare yet.</p>;
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="data">
        <thead>
          <tr>
            <th>Metric</th>
            <th className="r hidden sm:table-cell">{aLabel}</th>
            <th className="r">{bLabel}</th>
            <th className="r">Change</th>
            <th className="r hidden sm:table-cell">Likely range</th>
            <th className="r">Verdict</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, cmp }) => {
            const v = verdictFor(key, cmp);
            return (
              <tr key={key}>
                <td className="wrap">{METRIC[key].label}</td>
                <td className="r hidden text-ink-2 sm:table-cell">{fmtMetric(key, cmp.a.mean, units)}</td>
                <td className="r">{fmtMetric(key, cmp.b.mean, units)}</td>
                <td className="r font-semibold">{fmtMetric(key, cmp.diff, units, { delta: true })}</td>
                <td className="r hidden text-ink-2 sm:table-cell">
                  {fmtMetric(key, cmp.ci[0], units, { delta: true })} to {fmtMetric(key, cmp.ci[1], units, { delta: true })}
                </td>
                <td className="r">
                  <span className="inline-flex items-center gap-1">
                    {v === "better" ? <Mark tone="good" /> : v === "worse" ? <Mark tone="watch" /> : <Mark tone="note" />}
                    <span className="sm:hidden">{SHORT[v]}</span>
                    <span className="hidden sm:inline">{WORD[v]}</span>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

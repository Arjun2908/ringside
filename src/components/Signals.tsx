import { signalAt, type Series } from "@/lib/analytics";
import { METRIC, fmtMetric, type MetricKey, type Units } from "@/lib/metrics";
import { Mark, ZBar } from "./ui";

/** Each metric as a row: today's value, your 30-day normal, and where today sits in your usual range. */
export function SignalTable({ series, index, keys, units, caption }: { series: Series; index: number; keys: MetricKey[]; units: Units; caption: string }) {
  const rows = keys.map((k) => ({ key: k, s: signalAt(series, k, index), raw: series.col(k)[index] })).filter((r) => r.raw != null);
  if (!rows.length) return null;
  return (
    <table className="data" style={{ fontSize: "0.875rem" }}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th>{caption}</th>
          <th className="r">Value</th>
          <th className="r hidden sm:table-cell">Your normal</th>
          <th className="r" style={{ width: "30%" }}>
            Low to high
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, s, raw }) => (
          <tr key={key}>
            <td>
              <span className="flex items-center gap-1.5 whitespace-normal sm:whitespace-nowrap">
                {s && s.verdict !== 0 ? <Mark tone={s.verdict > 0 ? "good" : "watch"} /> : <span className="inline-block w-3.5 shrink-0" />}
                {METRIC[key].label}
              </span>
            </td>
            <td className="r font-semibold">{fmtMetric(key, raw, units)}</td>
            <td className="r hidden text-ink-2 sm:table-cell">{s ? fmtMetric(key, s.baseline, units) : "–"}</td>
            <td className="r">{s ? <ZBar z={s.z} verdict={s.verdict} /> : <span className="text-ink-2">building baseline</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

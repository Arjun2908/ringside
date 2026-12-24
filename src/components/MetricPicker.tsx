"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { METRICS, type MetricKey } from "@/lib/metrics";

const GROUPS = ["Sleep", "Recovery", "Stress", "Activity", "Heart"] as const;

/** A select that writes its choice to the URL, so every view is a shareable, bookmarkable link. */
export function MetricPicker({ param, value, label, allowNone, only }: { param: string; value: string; label: string; allowNone?: string; only?: MetricKey[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const list = only ? METRICS.filter((m) => only.includes(m.key)) : METRICS;
  return (
    <label className="flex flex-col gap-1 text-sm text-ink-2">
      {label}
      <select
        className="field min-w-44 text-ink"
        value={value}
        onChange={(e) => {
          const q = new URLSearchParams(sp.toString());
          if (e.target.value) q.set(param, e.target.value);
          else q.delete(param);
          router.push(`${path}?${q.toString()}`, { scroll: false });
        }}
      >
        {allowNone ? <option value="">{allowNone}</option> : null}
        {GROUPS.map((g) => (
          <optgroup key={g} label={g}>
            {list.filter((m) => m.group === g).map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

export function OptionPicker({ param, value, label, options }: { param: string; value: string; label: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <label className="flex flex-col gap-1 text-sm text-ink-2">
      {label}
      <select
        className="field text-ink"
        value={value}
        onChange={(e) => {
          const q = new URLSearchParams(sp.toString());
          q.set(param, e.target.value);
          router.push(`${path}?${q.toString()}`, { scroll: false });
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

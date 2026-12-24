/** Several 0–100 ratios, one per row, bars aligned. The track is a lighter step of the fill. */
export function MeterList({ items, max = 100 }: { items: { label: string; value: number | null; note?: string }[]; max?: number }) {
  return (
    <ul className="grid gap-2.5">
      {items.map((it) => (
        <li key={it.label} className="grid grid-cols-[minmax(7rem,11rem)_1fr_2.5rem] items-center gap-3 text-sm">
          <span className="truncate">{it.label}</span>
          <span className="relative h-2.5 overflow-hidden rounded-full" style={{ background: "color-mix(in srgb, var(--area, var(--s1)) 18%, var(--plane))" }} role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={it.value ?? undefined} aria-label={it.label}>
            <span className="grow-x absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(0, Math.min(100, ((it.value ?? 0) / max) * 100))}%`, background: "var(--area, var(--s1))" }} />
          </span>
          <span className="num text-right font-semibold">{it.value != null ? Math.round(it.value) : "–"}</span>
        </li>
      ))}
    </ul>
  );
}

/** One whole split into a few named parts, each printed with its share. */
export function SegmentBar({ parts }: { parts: { name: string; value: number; color: string; dark?: boolean }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <div>
      <div className="flex h-8 gap-0.5" role="img" aria-label={parts.map((p) => `${p.name} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => {
            const share = p.value / total;
            return (
              <div key={p.name} className="flex min-w-0 items-center rounded-md px-2 text-xs font-semibold" style={{ width: `${share * 100}%`, background: p.color, color: p.dark ? "#0b0b0b" : "#fff" }} title={`${p.name}: ${p.value} (${Math.round(share * 100)}%)`}>
                {share >= 0.09 ? `${Math.round(share * 100)}%` : ""}
              </div>
            );
          })}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            {p.name} <span className="num">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

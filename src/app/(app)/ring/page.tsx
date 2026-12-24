import { LineChart } from "@/components/charts/LineChart";
import { BarChart } from "@/components/charts/BarChart";
import { RingScene } from "@/components/ring/RingScene";
import { Empty, PageHead, Section, Stat, StatRow } from "@/components/ui";
import { mean } from "@/lib/analytics";
import { fmtClock, fmtDay, fmtDuration } from "@/lib/dates";
import { getDb } from "@/lib/db";
import type { RingConfigDoc } from "@/lib/oura/types";
import { ringFinish, ringModel } from "@/lib/ring";
import { requireUser } from "@/lib/session";
import { loadRaw } from "@/lib/store";
import { loadBatteryStatus, loadView, sliceCol } from "@/lib/view";

export const metadata = { title: "Ring" };

export default async function Ring() {
  const user = await requireUser();
  const view = await loadView(user);
  const [rings, battery] = await Promise.all([loadRaw<RingConfigDoc>(await getDb(), user.id, "ring_configuration"), loadBatteryStatus(user.id, view.today)]);
  const days = battery.days;
  const current = rings.length ? rings[rings.length - 1] : null;

  // Walk the readings once: split into discharge runs and charging sessions.
  type Pt = { t: number; level: number; on: boolean; day: string; min: number };
  const pts: Pt[] = days.flatMap((d, di) => d.samples.map((s) => ({ t: di * 1440 + s[0], level: s[1], on: s[2] === 1, day: d.day, min: s[0] })));
  const charges: { day: string; min: number; minutes: number; from: number; to: number }[] = [];
  const drains: number[] = []; // percent per hour while off the charger
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dt = b.t - a.t;
    if (dt <= 0 || dt > 120) continue;
    if (!a.on && !b.on && b.level <= a.level) drains.push(((a.level - b.level) / dt) * 60);
    if (b.on && !a.on) charges.push({ day: b.day, min: b.min, minutes: 0, from: a.level, to: b.level });
    if (b.on && charges.length) {
      charges[charges.length - 1].minutes += dt;
      charges[charges.length - 1].to = b.level;
    }
  }
  const perHour = mean(drains);
  const perDay = perHour != null ? perHour * 24 : null;
  const fullLife = perDay ? 100 / perDay : null;
  const left = perHour && battery.level != null && !battery.charging ? battery.level / perHour / 24 : null;
  const gaps = charges.slice(1).map((c, i) => (new Date(c.day).getTime() - new Date(charges[i].day).getTime()) / 86400000).filter((g) => g > 0);
  const week = days.slice(-7);
  const weekPts = week.flatMap((d) => d.samples.map((s) => ({ label: `${fmtDay(d.day)}, ${fmtClock(s[0])}`, tick: fmtDay(d.day), level: s[1], on: s[2] })));
  const thin = weekPts.filter((_, i) => i % 2 === 0);
  const onCharger = days.slice(-30).map((d) => d.samples.filter((s) => s[2] === 1).length * 15);
  const nonWear = sliceCol(view.series.col("nonWearMin"), { from: Math.max(0, view.series.days.length - 30), to: view.series.days.length - 1 });

  return (
    <>
      <PageHead title="Ring" area="you" back={{ href: "/you", label: "You" }} />
      <section className="relative">
        <div className="ring-stage">
          <RingScene finish={current ? `${current.design ?? ""} ${current.color ?? ""}` : null} level={battery.level} charging={battery.charging} className="absolute inset-0" />
          <div className="ring-readout">
            {battery.level != null ? (
              <div className="count-up">
                <div className="figure text-[3.4rem] leading-none">
                  {battery.level}
                  <span className="text-[1.6rem] text-ink-2">%</span>
                </div>
                <div className="mt-1 text-xs font-medium text-ink-2">{battery.charging ? "charging" : left != null ? `${left >= 1 ? `${left.toFixed(1)} days` : fmtDuration(left * 1440)} left` : "battery"}</div>
              </div>
            ) : null}
          </div>
        </div>
        <div className="relative text-center">
          <div className="font-display text-xl font-medium">{current ? ringModel(current) : "Your ring"}</div>
          {current ? <div className="mt-0.5 text-sm text-ink-2">{[ringFinish(current), current.size != null ? `size ${current.size}` : null].filter(Boolean).join(", ")}</div> : null}
        </div>
      </section>
      {pts.length ? (
        <>
          <StatRow cols={3}>
            <Stat label="Drain a day" value={perDay != null ? `${perDay.toFixed(1)}%` : "–"} />
            <Stat label="Full charge" value={fullLife != null ? `${fullLife.toFixed(1)} d` : "–"} />
            <Stat label="Charged every" value={gaps.length ? `${mean(gaps)!.toFixed(1)} d` : "–"} sub={charges.length ? `around ${fmtClock(mean(charges.map((c) => c.min))!)}` : undefined} />
          </StatRow>
          <Section title="Last seven days" hint="Battery level. The climbs are charging sessions.">
            <LineChart days={thin.map((_, i) => String(i))} labels={thin.map((p) => p.label)} xTicks={thin.map((p) => p.tick)} fmt={{ kind: "number", suffix: "%" }} domain={[0, 100]} height={220} series={[{ name: "Battery", color: "var(--c-recovery)", values: thin.map((p) => p.level), kind: "area" }]} hideTable />
          </Section>
          <div className="grid gap-3.5 lg:grid-cols-2 lg:gap-4">
            <Section title="Time on the charger" hint="Minutes per day, last 30 days. Time charging is time the ring is not measuring you.">
              <BarChart labels={days.slice(-30).map((d) => d.day)} isDays fmt={{ kind: "duration" }} height={180} stacks={[{ name: "Charging", color: "var(--c-recovery)", values: onCharger }]} />
            </Section>
            <Section title="Time off your finger" hint="Oura's non-wear time per day, last 30 days.">
              <BarChart labels={view.series.days.slice(-30)} isDays fmt={{ kind: "duration" }} height={180} stacks={[{ name: "Not worn", color: "var(--c-insight)", values: nonWear }]} />
            </Section>
          </div>
          <Section title="Recent charges">
            <div className="overflow-x-auto">
              <table className="data">
                <thead><tr><th>Day</th><th className="r">Started</th><th className="r">For</th><th className="r">Level</th></tr></thead>
                <tbody>
                  {charges.slice(-8).reverse().map((c, i) => (
                    <tr key={i}><td>{fmtDay(c.day, { weekday: true })}</td><td className="r">{fmtClock(c.min)}</td><td className="r">{fmtDuration(c.minutes)}</td><td className="r">{c.from}% to {c.to}%</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      ) : (
        <Empty title="No battery readings yet">They arrive with the next sync if your Oura API app has access to ring battery data.</Empty>
      )}
      <Section title={rings.length > 1 ? "Your rings" : "Hardware"} hint="As registered with Oura.">
        {rings.length ? (
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {rings.slice().reverse().map((r, i) => (
              <li key={r.id} className="tile flex items-center gap-3.5 p-3.5">
                <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden className="shrink-0">
                  <circle cx="23" cy="23" r="15" fill="none" stroke={i === 0 ? "var(--ink)" : "var(--ink-3)"} strokeWidth="6" />
                  <circle cx="23" cy="23" r="15" fill="none" stroke="var(--card)" strokeWidth="1" />
                </svg>
                <div className="min-w-0">
                  <div className="font-semibold">{ringModel(r)}{i === 0 && rings.length > 1 ? <span className="chip ml-2">current</span> : null}</div>
                  <div className="text-sm text-ink-2">{[ringFinish(r), r.size != null ? `size ${r.size}` : null].filter(Boolean).join(", ")}</div>
                  <div className="text-xs text-ink-3">{[r.set_up_at ? `Set up ${fmtDay(r.set_up_at.slice(0, 10), { year: true })}` : null, r.firmware_version ? `firmware ${r.firmware_version}` : null].filter(Boolean).join(", ")}</div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-2">Oura has not shared hardware details for this account.</p>
        )}
      </Section>
    </>
  );
}

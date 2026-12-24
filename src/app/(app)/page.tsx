import Link from "next/link";
import { Hypnogram } from "@/components/charts/Hypnogram";
import { SignalTable } from "@/components/Signals";
import { BatteryChip, BedtimeCard, DayStrip, ScoreOrb, Timeline, VitalCard } from "@/components/today";
import { Empty, Mark, Section } from "@/components/ui";
import { circularStats, insightFeed, signalAt, sleepDebt } from "@/lib/analytics";
import { fmtDayLong, fmtDuration, minuteOfDay } from "@/lib/dates";
import { fmtMetric } from "@/lib/metrics";
import { requireUser } from "@/lib/session";
import { loadBatteryStatus, loadDayDetail, loadView } from "@/lib/view";

export const metadata = { title: "Today" };

export default async function Today({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  const latest = s.last("totalSleep") >= 0 ? Math.max(s.last("totalSleep"), s.last("readiness")) : s.days.length - 1;
  if (latest < 0 || !view.latest) {
    return (
      <>
        <div className="atmo" data-area="today" aria-hidden />
        <h1 className="relative text-3xl">Welcome</h1>
        <Empty title="Your history is on its way">The first import starts as soon as you sign in and usually shows the latest days within a minute. If nothing appears, open the Oura app so the ring syncs, then come back.</Empty>
      </>
    );
  }
  const picked = q.d ? s.index(q.d) : -1;
  const i = picked >= 0 ? picked : latest;
  const day = s.days[i];
  const isLatest = i === latest;
  const isToday = day === view.today;
  const row = s.rows[i];
  const [detail, battery] = await Promise.all([loadDayDetail(user.id, day), loadBatteryStatus(user.id, view.today)]);
  const units = view.units;
  const need = view.need.minutes;

  const total = row?.totalSleep ?? null;
  const hrv = signalAt(s, "hrv", i);
  const bits: string[] = [];
  if (total != null) {
    const gap = total + (row?.napMin ?? 0) - need;
    bits.push(`You slept ${fmtDuration(total)}, ${Math.abs(gap) < 15 ? "right at your need" : `${fmtDuration(Math.abs(gap))} ${gap < 0 ? "under" : "over"} your need`}.`);
  }
  if (hrv?.z != null && hrv.pct != null) bits.push(Math.abs(hrv.z) < 1 ? "HRV is in your normal range." : `HRV is ${Math.abs(Math.round(hrv.pct * 100))}% ${hrv.z < 0 ? "below" : "above"} your normal.`);
  const debt = sleepDebt(s, need)[i]?.debt ?? null;
  const feed = insightFeed(s, units, need, i).slice(0, 3);
  const hour = Math.floor(minuteOfDay(view.tz) / 60);
  const hello = hour < 5 ? "Still up" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const recentBed = circularStats(s.col("bedStart").slice(Math.max(0, i - 6), i + 1));
  const recentBedMin = recentBed ? (recentBed.mean > 720 ? recentBed.mean - 1440 : recentBed.mean) : null;
  const yi = s.col("steps")[i] != null && !isToday ? i : i - 1; // activity and stress for "today" are still in progress
  const dq = isLatest ? "" : `&night=${day}`;

  return (
    <>
      <div className="atmo" data-area="today" aria-hidden />
      <header className="relative">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-ink-2">{isLatest ? `${hello}, ${user.name || "there"}` : "Looking back"}</p>
          <BatteryChip level={battery.level} charging={battery.charging} />
        </div>
        <h1 className="mt-1 text-[1.9rem] lg:text-4xl">{fmtDayLong(day)}</h1>
      </header>

      <DayStrip series={s} selected={day} />

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-4">
        <section className="relative px-1 pt-3 pb-1">
          <ScoreOrb series={s} index={i} metric="readiness" label="Readiness" href="/recovery" color="var(--c-recovery)" />
          <div className="mx-auto -mt-3 grid max-w-[19rem] grid-cols-[1fr_auto_1fr] items-start gap-3">
            <div className="mx-auto w-[4.9rem]">
              <ScoreOrb series={s} index={i} metric="sleepScore" label="Sleep" href={`/sleep?range=30${dq}`} color="var(--c-sleep)" size="sm" />
            </div>
            <div className="w-[5.5rem]" aria-hidden />
            <div className="mx-auto w-[4.9rem]">
              <ScoreOrb series={s} index={i} metric="activityScore" label="Activity" href="/activity" color="var(--c-activity)" size="sm" />
            </div>
          </div>
          {bits.length ? <p className="dek mx-auto mt-5 max-w-[24rem] text-center text-[1.02rem] leading-snug">{bits.join(" ")}</p> : null}
          {!isToday && isLatest ? <p className="mt-2 text-center text-xs text-ink-3">Last night has not synced yet. Opening the Oura app usually brings it over.</p> : null}
          <dl className="card mt-5 grid grid-cols-3 divide-x divide-[var(--rule)] py-3.5 text-center">
            <div>
              <dt className="text-xs font-medium text-ink-2">Asleep</dt>
              <dd className="figure-sm mt-1 text-[1.3rem]">{total != null ? fmtDuration(total) : "–"}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-ink-2">Your need</dt>
              <dd className="figure-sm mt-1 text-[1.3rem]">{fmtDuration(need)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-ink-2">Sleep debt</dt>
              <dd className="figure-sm mt-1 text-[1.3rem]">{debt != null && debt >= 15 ? fmtDuration(debt) : "none"}</dd>
            </div>
          </dl>
        </section>

        <div className="flex min-w-0 flex-col gap-3.5 lg:gap-4">
          {feed.length ? (
            <Section title="Worth knowing" flush>
              <ul className="px-2 pb-2">
                {feed.map((f) => {
                  const body = (
                    <span className="flex items-start gap-2.5 rounded-[var(--r-md)] px-2.5 py-2.5">
                      <span className="mt-1"><Mark tone={f.tone} /></span>
                      <span className="min-w-0">
                        <span className="block font-semibold leading-snug">{f.title}</span>
                        <span className="mt-0.5 line-clamp-2 block text-sm text-ink-2">{f.body}</span>
                      </span>
                    </span>
                  );
                  return <li key={f.id}>{f.href ? <Link href={f.href} className="pressable">{body}</Link> : body}</li>;
                })}
              </ul>
            </Section>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <VitalCard series={s} index={i} metric="hrv" label="Overnight HRV" href="/recovery" color="var(--c-recovery)" units={units} />
        <VitalCard series={s} index={i} metric="lowHr" label="Lowest heart rate" href="/recovery" color="var(--c-heart)" units={units} />
        <VitalCard series={s} index={i} metric="tempDev" label="Skin temperature" href="/recovery" color="var(--c-activity)" units={units} />
        <VitalCard series={s} index={i} metric="breath" href="/recovery" color="var(--c-insight)" units={units} />
        <VitalCard series={s} index={i} metric="spo2" href="/recovery" color="var(--c-insight)" units={units} />
        <VitalCard series={s} index={yi} metric="steps" label={isToday ? "Steps yesterday" : "Steps"} href="/activity" color="var(--c-activity)" units={units} />
        <VitalCard series={s} index={yi} metric="stressMin" label={isToday ? "Stressed yesterday" : "Stressed time"} href="/stress" color="var(--c-stress)" units={units} />
        <VitalCard series={s} index={yi} metric="recoveryMin" label={isToday ? "Restored yesterday" : "Restored time"} href="/stress" color="var(--c-recovery)" units={units} />
      </div>

      <div className="grid items-start gap-3.5 lg:grid-cols-2 lg:gap-4">
        <div className="flex min-w-0 flex-col gap-3.5 lg:gap-4">
          <Section title={isLatest ? "Your day so far" : "That day"} hint="Sleep, movement, moments and anything you tagged, in order.">
            <Timeline events={detail.events} />
          </Section>
          {detail.sleepTime && isLatest ? (
            <Section title="Tonight" hint="Oura's ideal bedtime window.">
              <BedtimeCard doc={detail.sleepTime} recentBed={recentBedMin} />
            </Section>
          ) : null}
        </div>
        {detail.night ? (
          <Section title={isLatest ? "Last night" : "The night before"} hint={`In bed ${fmtMetric("bedStart", row?.bedStart, units)} to ${fmtMetric("bedEnd", row?.bedEnd, units)}.`}>
            <Hypnogram phases={detail.night.phases} startMin={detail.night.startMin} hr={detail.night.hr} hrv={detail.night.hrv} movement={detail.night.movement} compact />
          </Section>
        ) : null}
      </div>

      <Section title="Everything against your normal" hint="Each value beside your own trailing 30-day average. The dot is this day; the pill is an ordinary day for you.">
        <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-2">
          <SignalTable series={s} index={i} units={units} caption="Night" keys={["totalSleep", "efficiency", "latency", "deep", "rem", "bedStart", "hrv", "lowHr", "breath", "tempDev", "spo2"]} />
          <SignalTable series={s} index={yi} units={units} caption={isToday ? "Yesterday" : "Day"} keys={["steps", "activeCal", "highMin", "sedentaryMin", "stressMin", "recoveryMin", "dayHr", "workoutMin", "momentMin"]} />
        </div>
      </Section>
    </>
  );
}

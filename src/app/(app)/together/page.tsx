import { acceptInvite, createInvite, leaveTogether, saveSharing } from "@/app/actions";
import { LineChart } from "@/components/charts/LineChart";
import { RangeChart } from "@/components/charts/RangeChart";
import { ScoreOrb } from "@/components/today";
import { Mark, PageHead, RangeTabs, Section, Stat } from "@/components/ui";
import { estimateSleepNeed, makeSeries, rolling, together } from "@/lib/analytics";
import { bedPlan, crossEffects, headToHead, pairCalendar, pairRead, pairRecords, pairStreaks, personState, sharedWorkouts, type CrossEffect } from "@/lib/analytics/pair";
import { bucket } from "@/lib/aggregate";
import { fmtClock, fmtDay, fmtDayLong, fmtDuration } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { households } from "@/lib/db/schema";
import { baseUrl } from "@/lib/env";
import { metricFmt } from "@/lib/fmt";
import { SHARING, getPartner, sharedBy } from "@/lib/household";
import { METRIC, fmtMetric, lc, type MetricKey } from "@/lib/metrics";
import type { WorkoutDoc } from "@/lib/oura/types";
import { loadDocs } from "@/lib/store";
import { requireUser } from "@/lib/session";
import { loadSharedRows, loadSharedWorkouts, loadView, parseRange, shareKeyFor } from "@/lib/view";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";

export const metadata = { title: "Together" };

const SYNC_TEXT: Partial<Record<MetricKey, [string, string]>> = {
  sleepScore: ["Your good and bad nights tend to land together", "Your sleep quality runs independently"],
  totalSleep: ["You tend to get long and short nights together", "How long each of you sleeps is unrelated"],
  readiness: ["You tend to feel ready, or not, on the same days", "Your readiness runs independently"],
  hrv: ["Your HRV rises and falls together", "Your HRV moves independently"],
  stressMin: ["Stressful days tend to be shared", "Your stressful days are your own"],
  steps: ["You tend to be active on the same days", "Your active days do not line up"],
  bedStart: ["Late nights are usually late for both of you", "Your bedtimes move independently"],
};

function SharingForm({ mine, partnerName }: { mine: Record<string, boolean>; partnerName?: string }) {
  return (
    <form action={saveSharing} className="grid max-w-xl gap-1">
      {SHARING.map((sh) => (
        <label key={sh.key} className="flex cursor-pointer items-start gap-3 border-b border-rule py-2.5">
          <input type="checkbox" name={sh.key} defaultChecked={mine[sh.key]} className="mt-1 h-4 w-4 accent-[var(--ink)]" />
          <span>
            <span className="font-medium">{sh.label}</span>
            <span className="block text-sm text-ink-2">{sh.detail}</span>
          </span>
        </label>
      ))}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn btn-solid">Save what I share</button>
        <span className="text-sm text-ink-2">{partnerName ? `${partnerName} sees only what is ticked.` : "Applies once someone joins you."} Tags and score breakdowns are never shared.</span>
      </div>
    </form>
  );
}

export default async function Together({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const partner = await getPartner(db, user);
  const mine = sharedBy(user);

  if (!partner) {
    const [house] = user.householdId ? await db.select().from(households).where(eq(households.id, user.householdId)) : [];
    const h = await headers();
    const origin = baseUrl(new Request(`${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost"}/`, { headers: h }));
    return (
      <>
        <PageHead title="Together" area="together" dek="Link two accounts to see your days side by side: who slept, who is run down, whether your rough nights coincide. Each person chooses exactly what the other can see." />
        {q.invite === "invalid" ? <p className="mb-4 border-l-2 border-[var(--crit)] pl-3" role="alert">That invite code is not valid, or was already used. Ask for a fresh one.</p> : null}
        {q.invite === "full" ? <p className="mb-4 border-l-2 border-[var(--crit)] pl-3" role="alert">That pair already has two people.</p> : null}
        <Section title="Invite your partner" hint="They sign in with their own Oura account and their own membership. An invite works once.">
          {house ? (
            <div className="grid max-w-xl gap-2">
              <p>Send them this link:</p>
              <p className="num break-all rounded-md border border-rule bg-raised px-3 py-2 text-sm">{origin}/signin?invite={house.inviteCode}</p>
              <p className="text-sm text-ink-2">Or have them sign in and enter the code <strong className="num text-ink">{house.inviteCode}</strong> on this page.</p>
            </div>
          ) : (
            <form action={createInvite}>
              <button className="btn btn-solid">Create an invite link</button>
            </form>
          )}
        </Section>
        <Section title="Have a code?">
          <form action={acceptInvite} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm text-ink-2">
              Invite code
              <input className="field num text-ink" name="code" required autoComplete="off" />
            </label>
            <button className="btn">Join</button>
          </form>
        </Section>
        <Section title="What you will share" hint="Nothing is shared until you tick it.">
          <SharingForm mine={mine} />
        </Section>
      </>
    );
  }

  const theirs = sharedBy(partner);
  const view = await loadView(user);
  const range = parseRange(q.range, "30");
  const sharedRows = await loadSharedRows(partner, theirs);
  const to = view.series.days[view.series.days.length - 1];
  const start = view.series.days[0] > (sharedRows[0]?.day ?? to) ? view.series.days[0] : (sharedRows[0]?.day ?? view.series.days[0]);
  const a = makeSeries(view.series.rows.filter((r) => r != null), start, to);
  const b = makeSeries(sharedRows, start, to);
  const n = a.days.length;
  const from = range.days ? Math.max(0, n - range.days) : 0;
  const days = a.days.slice(from);
  const cut = <T,>(c: T[]) => c.slice(from);
  const aw = makeSeries(a.rows.slice(from).filter((r) => r != null), days[0], to);
  const bw = makeSeries(b.rows.slice(from).filter((r) => r != null), days[0], to);
  const t = together(aw, bw);
  const u = view.units;
  const me = "You";
  const them = partner.name || "Partner";
  const ia = a.last("totalSleep") >= 0 ? a.last("totalSleep") : n - 1;
  const hidden = SHARING.filter((sh) => !theirs[sh.key]);
  const bk = bucket(days, 62);

  const rowsToday: { key: MetricKey; label: string; index: number }[] = [
    { key: "readiness", label: "Readiness", index: ia },
    { key: "sleepScore", label: "Sleep score", index: ia },
    { key: "totalSleep", label: "Time asleep", index: ia },
    { key: "bedStart", label: "Went to bed", index: ia },
    { key: "hrv", label: "Overnight HRV", index: ia },
    { key: "lowHr", label: "Lowest heart rate", index: ia },
    { key: "steps", label: "Steps, day before", index: ia - 1 },
    { key: "stressMin", label: "Stressed time, day before", index: ia - 1 },
  ];
  const who = t.nights ? (t.first.a > t.first.b ? me : them) : null;
  const dek = t.nights && theirs.sleep ? `${fmtDuration(t.sharedBed ?? 0)} a night in bed together, and ${who === me ? "you are" : `${them} is`} usually first to bed.` : `${them} has not shared sleep with you yet, so some of this is one-sided.`;

  const needMe = view.need.minutes;
  const needThem = theirs.sleep ? estimateSleepNeed(b).minutes : 450;
  const stMe = personState(a, ia, needMe);
  const rawThem = theirs.recovery ? personState(b, ia, needThem) : null;
  const stThem = rawThem ? { ...rawThem, shortNight: theirs.sleep && rawThem.shortNight, debt: theirs.sleep ? rawThem.debt : null } : null;
  const read = pairRead(stMe, stThem, them);
  const shares = (key: MetricKey) => theirs[shareKeyFor(key)];
  const effects = crossEffects(a, b, { allow: (w, key) => w === "a" || shares(key) }).slice(0, 6);
  const planMe = bedPlan(a, needMe, ia);
  const planThem = theirs.sleep ? bedPlan(b, needThem, ia) : null;
  const streakList = pairStreaks(a, b, view.stepGoal).filter((x) => (x.id === "nights" ? theirs.sleep : x.id === "steps" ? theirs.activity : theirs.recovery));
  const recs = pairRecords(a, b).filter((x) => (x.id === "steps" ? theirs.activity : x.id === "ready" ? theirs.recovery : theirs.sleep));
  const h2h = headToHead(a, b, (["steps", "totalSleep", "readiness"] as MetricKey[]).filter(shares), from);
  const cal = theirs.recovery ? pairCalendar(a, b, 35) : [];
  const [myW, theirW] = theirs.activity ? await Promise.all([loadDocs<WorkoutDoc>(db, user.id, "workout", days[0], to), loadSharedWorkouts(partner, theirs, days[0], to)]) : [[], []];
  const moved = sharedWorkouts(myW, theirW);
  const clock = (k: MetricKey) => METRIC[k].unit === "clock";
  const effectText = (e: CrossEffect) => {
    const owner = e.from === "a" ? "your" : `${them}'s`;
    const other = e.from === "a" ? `${them}'s` : "your";
    const up = e.diff != null ? e.diff > 0 : e.r > 0;
    const size = e.diff != null ? ` by about ${clock(e.effect) ? fmtDuration(Math.abs(e.diff)) : fmtMetric(e.effect, Math.abs(e.diff), u)}` : "";
    return `${e.lag ? "The night after" : "When"} ${owner} ${lc(e.cause)} ${e.lag ? "runs" : "is"} ${clock(e.cause) ? "later" : "higher"} than usual, ${other} ${lc(e.effect)} tends to be ${clock(e.effect) ? (up ? "later" : "earlier") : up ? "higher" : "lower"}${size}.`;
  };
  const recordValue = (r: { id: string; value: number }) => (r.id === "night" || r.id === "sleep" ? fmtDuration(r.value) : Math.round(r.value).toLocaleString("en-US"));

  return (
    <>
      <PageHead title="Together" area="together" dek={dek} aside={<RangeTabs current={range.id} base="/together" options={["30", "90", "365", "all"]} />} />

      <section className="card card-pad">
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
          <div className="mx-auto w-[6.5rem]">
            <ScoreOrb series={a} index={ia} metric="readiness" label={me} href="/recovery" color="var(--s1)" size="sm" tag="me" />
          </div>
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="var(--ink-3)" strokeWidth="1.6" strokeLinecap="round" className="mt-9" aria-hidden>
            <circle cx="10.5" cy="14" r="6.5" />
            <circle cx="17.5" cy="14" r="6.5" />
          </svg>
          <div className="mx-auto w-[6.5rem]">
            {theirs.recovery ? (
              <ScoreOrb series={b} index={ia} metric="readiness" label={them} href="#morning" color="var(--s2)" size="sm" tag="them" />
            ) : (
              <div className="pt-8 text-center text-xs text-ink-3">{them} keeps recovery private</div>
            )}
          </div>
        </div>
        <p className="mt-5 flex items-start gap-2.5 text-[1.06rem] font-medium leading-snug">
          <span className="mt-1"><Mark tone={read.tone} /></span>
          <span>{read.plan}</span>
        </p>
        {read.notes.length ? <p className="mt-1.5 pl-[1.6rem] text-sm text-ink-2">{read.notes.join(" ")}</p> : null}
      </section>

      <Section title="This morning" id="morning" hint={`${fmtDayLong(a.days[ia])}. Steps and stress are from the day before.`}>
        <div className="mb-1 grid grid-cols-[1fr_8.5rem_1fr] items-center gap-2 text-xs font-semibold text-ink-2">
          <span className="flex items-center justify-end gap-1.5"><span aria-hidden className="inline-block h-2 w-2 rounded-full bg-[var(--s1)]" />{me}</span>
          <span />
          <span className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-2 w-2 rounded-full bg-[var(--s2)]" />{them}</span>
        </div>
        <ul>
          {rowsToday.map((r) => (
            <li key={r.key} className="grid grid-cols-[1fr_8.5rem_1fr] items-center gap-2 border-t border-rule py-2.5">
              <span className="num text-right text-[1.02rem] font-semibold">{fmtMetric(r.key, a.col(r.key)[r.index], u)}</span>
              <span className="text-center text-xs leading-tight text-ink-2">{r.label}</span>
              <span className="num text-[1.02rem] font-semibold">{shares(r.key) ? fmtMetric(r.key, b.col(r.key)[r.index], u) : <span className="text-xs font-normal text-ink-3">private</span>}</span>
            </li>
          ))}
        </ul>
      </Section>

      {planMe && planThem ? (
        <Section title="Tonight" hint="Lights-out time that gives each of you a full night before your usual wake time, from the last two weeks of nights and each person's own sleep need.">
          <div className="figure text-[2.6rem] leading-none">{fmtClock(Math.min(planMe.lightsOut, planThem.lightsOut))}</div>
          <p className="mt-1.5 text-sm text-ink-2">Lights out by then and you both get a full night.</p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {([[me, planMe], [them, planThem]] as const).map(([name, pl]) => (
              <div key={name} className="tile p-3.5">
                <div className="text-xs font-medium text-ink-2">{name}</div>
                <div className="figure-sm mt-1 text-[1.3rem]">{fmtClock(pl.lightsOut)}</div>
                <div className="mt-1 text-xs text-ink-3">{pl.usual != null ? `usually ${fmtClock(pl.usual)}, up ${fmtClock(pl.wake)}` : `up ${fmtClock(pl.wake)}`}</div>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {effects.length ? (
        <Section title="How you affect each other" hint="Where one person's day or night tends to go with the other's, across your whole shared history. Slow drifts are removed first and the bar is raised for the number of pairs tested. A pattern, not proof that one causes the other.">
          <ul className="grid gap-2.5">
            {effects.map((e) => (
              <li key={`${e.from}-${e.cause}-${e.effect}`} className="tile p-3.5">
                <p className="leading-snug">{effectText(e)}</p>
                <p className="mt-1.5 flex items-center gap-2 text-xs text-ink-3">
                  <span className="chip">{Math.abs(e.r) >= 0.35 ? "strong" : Math.abs(e.r) >= 0.25 ? "clear" : "slight"}</span>
                  <span className="num">{e.n} shared days</span>
                </p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {theirs.sleep ? (
        <Section title="Your nights, side by side" hint={bk.unit === "day" ? "Each bar runs from bed to wake. Where the two overlap, you were in bed together." : "Average bedtime to wake time for each of you, by week."}>
          <RangeChart
            days={bk.labels}
            series={[
              { name: me, color: "var(--s1)", start: bk.group(cut(a.col("bedStart"))), end: bk.group(cut(a.col("bedEnd"))) },
              { name: them, color: "var(--s2)", start: bk.group(cut(b.col("bedStart"))), end: bk.group(cut(b.col("bedEnd"))) },
            ]}
          />
          <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            <Stat label="In bed together" value={t.sharedBed != null ? fmtDuration(t.sharedBed) : "–"} sub={`per night, ${t.nights} nights`} />
            <Stat label="Bedtime gap" value={t.bedGap != null ? fmtDuration(Math.abs(t.bedGap)) : "–"} sub={t.bedGap != null ? (t.bedGap > 0 ? `${them} goes later` : "you go later") : undefined} />
            <Stat label="Wake gap" value={t.wakeGap != null ? fmtDuration(Math.abs(t.wakeGap)) : "–"} sub={t.wakeGap != null ? (t.wakeGap > 0 ? `${them} gets up later` : "you get up later") : undefined} />
            <Stat label="First to bed" value={t.nights ? `${who}, ${Math.round((Math.max(t.first.a, t.first.b) / t.nights) * 100)}%` : "–"} sub={t.nights ? `within 10 minutes of each other on ${Math.round((t.first.together / t.nights) * 100)}% of nights` : undefined} />
          </div>
        </Section>
      ) : null}

      {theirs.recovery ? (
        <Section title="Who is more recovered" hint="Readiness, 7-day average.">
          <LineChart
            days={days}
            fmt={metricFmt("readiness", u)}
            height={220}
            series={[
              { name: me, color: "var(--s1)", values: cut(rolling(a.col("readiness"), 7, 4)) },
              { name: them, color: "var(--s2)", values: cut(rolling(b.col("readiness"), 7, 4)) },
            ]}
          />
          <div className="mt-5 grid grid-cols-2 gap-x-6 sm:grid-cols-4">
            <Stat label="Days you both felt good" value={t.days ? `${Math.round((t.bothGood / t.days) * 100)}%` : "–"} sub={`${t.bothGood} of ${t.days}, both above their own median`} />
            <Stat label="Days you were both run down" value={t.days ? `${Math.round((t.bothRough / t.days) * 100)}%` : "–"} sub={`${t.bothRough} of ${t.days}, both in their own bottom quarter`} />
          </div>
        </Section>
      ) : null}

      {t.sync.length ? (
        <Section title="Do your days line up?" hint="Whether one person's number tends to be high when the other's is. 1 would be perfectly in step, 0 unrelated.">
          <div className="overflow-x-auto">
            <table className="data">
              <thead><tr><th>Metric</th><th className="r">In step</th><th>What it means</th></tr></thead>
              <tbody>
                {t.sync.map((x) => (
                  <tr key={x.key}>
                    <td>{METRIC[x.key].label}</td>
                    <td className="r font-semibold">{x.r.toFixed(2)}</td>
                    <td className="wrap text-ink-2">{x.p < 0.05 && x.r >= 0.2 ? SYNC_TEXT[x.key]?.[0] : SYNC_TEXT[x.key]?.[1]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}

      {theirs.activity ? (
        <Section title="Steps" hint="7-day average.">
          <LineChart days={days} fmt={metricFmt("steps", u)} height={200} series={[{ name: me, color: "var(--s1)", values: cut(rolling(a.col("steps"), 7, 4)) }, { name: them, color: "var(--s2)", values: cut(rolling(b.col("steps"), 7, 4)) }]} />
        </Section>
      ) : null}
      {theirs.stress ? (
        <Section title="Stressed time" hint="7-day average.">
          <LineChart days={days} fmt={{ kind: "duration" }} height={200} series={[{ name: me, color: "var(--s1)", values: cut(rolling(a.col("stressMin"), 7, 4)) }, { name: them, color: "var(--s2)", values: cut(rolling(b.col("stressMin"), 7, 4)) }]} />
        </Section>
      ) : null}


      {streakList.length || recs.length ? (
        <div className="grid gap-3.5 lg:grid-cols-2 lg:gap-4">
          {streakList.length ? (
            <Section title="Streaks">
              <ul>
                {streakList.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 border-t border-rule py-2.5 first:border-t-0 first:pt-0">
                    <span className="text-sm leading-snug">{x.label}</span>
                    <span className="shrink-0 text-right">
                      <span className="figure-sm block text-[1.3rem]">{x.current}</span>
                      <span className="num block text-xs text-ink-3">best {x.best}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {recs.length ? (
            <Section title="Records">
              <ul>
                {recs.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 border-t border-rule py-2.5 first:border-t-0 first:pt-0">
                    <span className="text-sm leading-snug">{x.label}</span>
                    <span className="shrink-0 text-right">
                      <span className="figure-sm block text-[1.3rem]">{recordValue(x)}</span>
                      <span className="block text-xs text-ink-3">{fmtDay(x.day, { year: true })}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
      ) : null}

      {h2h.length ? (
        <Section title="Head to head" hint="Day by day over this period: who had the better number. Days within a hair of each other count as even.">
          <ul className="grid gap-4">
            {h2h.map((h) => {
              const total = h.a + h.b + h.even;
              return (
                <li key={h.key}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="num font-semibold">{h.a}</span>
                    <span className="text-xs text-ink-2">{METRIC[h.key].label}</span>
                    <span className="num font-semibold">{h.b}</span>
                  </div>
                  <div className="mt-1.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${me} ${h.a}, ${them} ${h.b}, even ${h.even}`}>
                    <span className="grow-x rounded-full bg-[var(--s1)]" style={{ width: `${(h.a / total) * 100}%` }} />
                    <span className="rounded-full bg-wash" style={{ width: `${(h.even / total) * 100}%` }} />
                    <span className="rounded-full bg-[var(--s2)]" style={{ width: `${(h.b / total) * 100}%` }} />
                  </div>
                  <div className="num mt-1 flex justify-between text-xs text-ink-3">
                    <span>avg {clock(h.key) ? fmtClock(h.meanA ?? 0) : fmtMetric(h.key, h.meanA, u)}</span>
                    <span>avg {clock(h.key) ? fmtClock(h.meanB ?? 0) : fmtMetric(h.key, h.meanB, u)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {cal.length ? (
        <Section title="Good days together" hint="The last five weeks. Bright: you both woke at or above your own normal. Amber: you were both in your own bottom quarter. Dim: mixed.">
          <div className="grid grid-cols-7 gap-1.5" role="img" aria-label={`${cal.filter((d) => d.state === 2).length} days you were both rested, ${cal.filter((d) => d.state === 0).length} days you were both run down, in the last ${cal.length} days`}>
            {cal.map((d) => (
              <span key={d.day} title={fmtDay(d.day)} className="aspect-square rounded-[9px]" style={{ background: d.state === 2 ? "var(--c-recovery)" : d.state === 0 ? "var(--warn)" : d.state === 1 ? "color-mix(in srgb, var(--ink) 10%, transparent)" : "transparent", boxShadow: d.state == null ? "inset 0 0 0 1px var(--rule)" : undefined, opacity: d.state === 0 ? 0.85 : 1 }} />
            ))}
          </div>
          <p className="num mt-3 text-sm text-ink-2">
            {cal.filter((d) => d.state === 2).length} both rested, {cal.filter((d) => d.state === 0).length} both run down
          </p>
        </Section>
      ) : null}

      {theirs.activity ? (
        <Section title="Moving together" hint="Workouts that started within twenty minutes of each other and overlapped.">
          {moved.length ? (
            <>
              <div className="figure text-[2.2rem] leading-none">{moved.length}</div>
              <p className="mt-1 text-sm text-ink-2">{moved.length === 1 ? "workout" : "workouts"} at the same time in this period</p>
              <ul className="mt-3">
                {moved.slice(-5).reverse().map((w, k) => (
                  <li key={k} className="flex items-center justify-between gap-3 border-t border-rule py-2.5 text-sm">
                    <span className="capitalize">{w.activity.replace(/_/g, " ")}</span>
                    <span className="num text-ink-2">{fmtDay(w.day, { weekday: true })}, {fmtDuration(w.minutes)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-ink-2">None in this period.</p>
          )}
        </Section>
      ) : null}

      <Section title={`What ${them} shares with you`}>
        <p className="dek">
          {SHARING.filter((sh) => theirs[sh.key]).map((sh) => sh.label).join(", ") || "Nothing yet"}.
          {hidden.length ? ` Not shared: ${hidden.map((sh) => sh.label.toLowerCase()).join(", ")}. That is ${them}'s choice to make in their own settings.` : ""}
        </p>
      </Section>
      <Section title={`What you share with ${them}`} hint="Change this any time. Unticking takes effect immediately.">
        <SharingForm mine={mine} partnerName={them} />
      </Section>
      <Section title="Unlink" hint="Stops all sharing in both directions. Neither person's own data is touched.">
        <form action={leaveTogether}>
          <button className="btn btn-danger">Unlink from {them}</button>
        </form>
      </Section>
    </>
  );
}

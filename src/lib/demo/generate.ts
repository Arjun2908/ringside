/**
 * Synthetic two-person dataset in the exact shape the Oura API returns.
 * It goes through the same ingest pipeline as real data, so the demo exercises real code.
 * The numbers are invented from simple rules (weekend lie-ins, alcohol hurting HRV, a cold
 * every so often); they are not an attempt to model Oura's algorithms.
 */
import { addDays, dayToDate, weekday, type Day } from "../dates";
import { rng } from "../analytics/stats";
import type { BatteryRow, HeartRateRow, RingConfigDoc } from "../oura/types";

type Doc = Record<string, unknown>;
export type DemoData = { docs: Record<string, Doc[]>; heart: HeartRateRow[]; battery: BatteryRow[]; rings: RingConfigDoc[] };

export type Persona = {
  key: "a" | "b";
  name: string;
  seed: number;
  hrv: number;
  rhr: number;
  needMin: number;
  bedtime: number; // minutes relative to midnight, negative = before
  alarm: number;
  steps: number;
  bmr: number;
  age: number;
  workoutDays: number[];
  workout: string;
  vo2: number;
};

export const PERSONAS: Persona[] = [
  { key: "a", name: "Alex", seed: 11, hrv: 61, rhr: 51, needMin: 455, bedtime: -22, alarm: 425, steps: 9300, bmr: 1780, age: 29, workoutDays: [1, 3, 5], workout: "running", vo2: 46 },
  { key: "b", name: "Sam", seed: 29, hrv: 47, rhr: 57, needMin: 485, bedtime: -68, alarm: 400, steps: 7600, bmr: 1460, age: 28, workoutDays: [0, 2, 6], workout: "yoga", vo2: 40 },
];

const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** US-style daylight saving, close enough for a demo. */
function offsetFor(day: Day, travel: number): number {
  const md = day.slice(5);
  return (md >= "03-10" && md < "11-03" ? -240 : -300) + travel;
}
function isoLocal(day: Day, minute: number, offsetMin: number): string {
  const d = addDays(day, Math.floor(minute / 1440));
  const m = ((minute % 1440) + 1440) % 1440;
  const sign = offsetMin < 0 ? "-" : "+";
  return `${d}T${pad(m / 60)}:${pad(m % 60)}:${pad((m * 60) % 60)}${sign}${pad(Math.abs(offsetMin) / 60)}:${pad(Math.abs(offsetMin) % 60)}`;
}
function utcIso(day: Day, minute: number, offsetMin: number): string {
  return new Date(dayToDate(day).getTime() + (minute - offsetMin) * 60000).toISOString();
}

/** Events the two people share: late nights out, trips, and who caught the cold first. */
function sharedCalendar(days: Day[], rand: () => number) {
  const lateNight = new Set<number>();
  const travel = new Map<number, number>();
  const sick = { a: new Map<number, number>(), b: new Map<number, number>() };
  days.forEach((d, i) => {
    const wd = weekday(d);
    if ((wd === 4 || wd === 5) && rand() < 0.34) lateNight.add(i);
    else if (rand() < 0.035) lateNight.add(i);
  });
  for (let i = 70; i < days.length - 20; i += 95 + Math.floor(rand() * 60)) {
    const len = 5 + Math.floor(rand() * 4);
    const shift = rand() < 0.5 ? -180 : 360;
    for (let k = 0; k < len; k++) travel.set(i + k, shift);
  }
  for (let i = 40; i < days.length - 12; i += 150 + Math.floor(rand() * 90)) {
    const firstIsA = rand() < 0.5;
    const lenA = 4 + Math.floor(rand() * 3);
    const lenB = 4 + Math.floor(rand() * 3);
    const gap = 2 + Math.floor(rand() * 2);
    const curve = (len: number) => (k: number) => Math.sin(((k + 1) / (len + 1)) * Math.PI);
    for (let k = 0; k < lenA; k++) sick.a.set(i + (firstIsA ? 0 : gap) + k, curve(lenA)(k));
    for (let k = 0; k < lenB; k++) sick.b.set(i + (firstIsA ? gap : 0) + k, curve(lenB)(k));
  }
  // A walk the two take together most Sundays, and the odd Saturday.
  const walks = new Map<number, { start: number; min: number }>();
  const wr = rng(777);
  days.forEach((d, i) => {
    const wd = weekday(d);
    if ((wd === 6 && wr() < 0.6) || (wd === 5 && wr() < 0.18)) walks.set(i, { start: 15 * 60 + Math.round(wr() * 120), min: 35 + Math.round(wr() * 40) });
  });
  return { lateNight, travel, sick, walks };
}

function hypnogram(tibMin: number, latency: number, awakeMin: number, deepShare: number, remShare: number, rand: () => number): string {
  const n = Math.max(12, Math.round(tibMin / 5));
  const out: string[] = new Array(n).fill("2");
  const lat = clamp(Math.round(latency / 5), 0, 12);
  for (let i = 0; i < lat; i++) out[i] = "4";
  const asleep = n - lat;
  const cycles = Math.max(3, Math.round((asleep * 5) / 92));
  const cycleLen = asleep / cycles;
  const deepTotal = Math.round(asleep * deepShare);
  const remTotal = Math.round(asleep * remShare);
  // Deep sleep is front-loaded, REM back-loaded.
  const deepW = Array.from({ length: cycles }, (_, c) => Math.pow(0.5, c) + 0.05);
  const remW = Array.from({ length: cycles }, (_, c) => 0.4 + c);
  const dSum = deepW.reduce((a, b) => a + b, 0), rSum = remW.reduce((a, b) => a + b, 0);
  for (let c = 0; c < cycles; c++) {
    const start = lat + Math.round(c * cycleLen);
    const end = lat + Math.round((c + 1) * cycleLen);
    const deep = Math.round((deepTotal * deepW[c]) / dSum);
    const rem = Math.round((remTotal * remW[c]) / rSum);
    const dStart = start + 2 + Math.floor(rand() * 2);
    for (let i = dStart; i < Math.min(end - rem - 1, dStart + deep); i++) out[i] = "1";
    for (let i = Math.max(start, end - rem); i < end; i++) out[i] = "3";
  }
  let wake = Math.round(awakeMin / 5);
  let guard = 0;
  while (wake > 0 && guard++ < 200) {
    const at = lat + 6 + Math.floor(rand() * (asleep - 8));
    const len = Math.min(wake, 1 + Math.floor(rand() * 2));
    for (let i = at; i < Math.min(n - 1, at + len); i++) {
      if (out[i] !== "4") {
        out[i] = "4";
        wake--;
      }
    }
  }
  out[n - 1] = "4";
  return out.join("");
}

export function generateDemo(endDay: Day, nDays: number, heartDaysBack = 100): Record<Persona["key"], DemoData> {
  const days = Array.from({ length: nDays }, (_, i) => addDays(endDay, i - nDays + 1));
  const cal = sharedCalendar(days, rng(4242));
  let householdStress = 0;
  const hsRand = rng(77);
  const shared = days.map((d) => {
    householdStress = householdStress * 0.8 + (hsRand() - 0.5) * 0.9 + (weekday(d) < 4 ? 0.08 : -0.15);
    return householdStress;
  });

  const result = {} as Record<Persona["key"], DemoData>;
  for (const p of PERSONAS) {
    const rand = rng(p.seed);
    const gauss = () => {
      let u = 0, v = 0;
      while (u === 0) u = rand();
      while (v === 0) v = rand();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    const docs: Record<string, Doc[]> = {
      daily_sleep: [], sleep: [], daily_readiness: [], daily_activity: [], daily_stress: [], daily_resilience: [], daily_spo2: [],
      daily_cardiovascular_age: [], vo2_max: [], workout: [], enhanced_tag: [], rest_mode_period: [], session: [], sleep_time: [],
    };
    const battery: BatteryRow[] = [];
    let charge = 62 + p.seed;
    const bedHist: number[] = [];
    const heart: HeartRateRow[] = [];
    const routineStart = nDays - 96; // persona A moves bedtime earlier here: a change for Experiments to find
    const meditationStart = nDays - 210;

    let own = 0;
    let prev = { steps: p.steps, workout: 0, alcohol: false, caffeine: false, stress: 0, sleepScore: 80, activeCal: 420 };
    const hrvHist: number[] = [], rhrHist: number[] = [], balHist: number[] = [], sleepHist: number[] = [], calHist: number[] = [];
    let restStart: number | null = null;

    days.forEach((day, i) => {
      const wd = weekday(day);
      const yearPhase = Math.cos(((dayToDate(day).getTime() / 86400000) % 365.25) / 365.25 * 2 * Math.PI); // +1 midwinter
      const fitness = i / nDays; // slow improvement over the whole period
      const sickness = cal.sick[p.key].get(i) ?? 0;
      const travel = cal.travel.get(i) ?? 0;
      const travelDay = cal.travel.has(i) ? [...cal.travel.keys()].filter((k) => k <= i && k > i - 10 && cal.travel.has(k)).length : 0;
      const jetlag = travel !== 0 ? clamp(1 - (travelDay - 1) * 0.3, 0, 1) : cal.travel.has(i - 1) || cal.travel.has(i - 2) ? 0.5 : 0;
      own = own * 0.75 + gauss() * 0.45;
      const stress = clamp(shared[i] * 0.6 + own + (wd < 4 ? 0.25 : -0.35), -1.6, 2.6);
      const tz = offsetFor(day, travel);
      const routine = p.key === "a" && i >= routineStart;
      const meditates = p.key === "b" && i >= meditationStart && [0, 2, 3, 5].includes(wd) && rand() < 0.8;

      // --- the night that ends on `day` (shaped by yesterday) ---
      const freeMorning = wd >= 5; // waking on Sat/Sun
      const eveBeforeFree = wd === 5 || wd === 6;
      const late = cal.lateNight.has(i - 1);
      const alcohol = prev.alcohol;
      const caffeine = prev.caffeine;
      let bed = p.bedtime + (eveBeforeFree ? 42 : 0) + (late ? 75 : 0) + prev.stress * 9 + gauss() * 22 + (alcohol ? 20 : 0) - (routine ? 27 : 0);
      bed += jetlag * (travel > 0 ? 95 : travel < 0 ? -55 : 30) * (rand() < 0.8 ? 1 : 0.4);
      let latency = clamp(9 + Math.exp(gauss() * 0.55) * 5 + (caffeine ? 17 : 0) + prev.stress * 3.5 + jetlag * 14 - (routine ? 4 : 0) - (alcohol ? 3 : 0), 2, 75);
      const wantTib = p.needMin + 38 + sickness * 55 + gauss() * 26 + yearPhase * 9 + clamp((prev.steps - p.steps) / 1000, -4, 6) * 2.6;
      let wake = freeMorning ? bed + wantTib + (late ? -15 : 10) : p.alarm + gauss() * 11 + (sickness > 0.5 ? 40 : 0);
      if (wake - bed < 230) wake = bed + 230 + rand() * 30;
      const tib = wake - bed;
      const awakeMin = clamp(18 + Math.abs(gauss()) * 13 + (alcohol ? 16 : 0) + prev.stress * 5 + sickness * 22 + jetlag * 18, 6, 110);
      const deepShare = clamp(0.165 + fitness * 0.02 - (alcohol ? 0.03 : 0) + (prev.workout ? 0.014 : 0) - sickness * 0.02 + gauss() * 0.022, 0.07, 0.27);
      const remShare = clamp(0.225 - (alcohol ? 0.05 : 0) - (tib < 390 ? 0.03 : 0) + gauss() * 0.027, 0.09, 0.31);
      const phases = hypnogram(tib, latency, awakeMin, deepShare, remShare, rand);
      const count = (ch: string) => phases.split(ch).length - 1;
      const deep = count("1") * 5, light = count("2") * 5, rem = count("3") * 5, awk = count("4") * 5;
      const total = deep + light + rem;
      const tibR = phases.length * 5;
      latency = Math.min(latency, awk);
      const efficiency = Math.round((total / tibR) * 100);

      const hrvAvg = clamp(p.hrv * (1 + fitness * 0.1 - yearPhase * 0.015) * (1 - (alcohol ? 0.2 : 0) - sickness * 0.33 - prev.stress * 0.05 - jetlag * 0.1 + (total - p.needMin) / 2600 + (routine ? 0.065 : 0) - (prev.workout > 50 ? 0.04 : 0) + gauss() * 0.075), 14, 160);
      const lowHr = clamp(p.rhr * (1 - fitness * 0.045) + (alcohol ? 5.5 : 0) + sickness * 8.5 + prev.stress * 1.1 + jetlag * 2 + (prev.workout > 50 ? 1.4 : 0) - (routine ? 1.1 : 0) + gauss() * 1.6, 36, 95);
      const nadirAt = clamp(0.36 + (alcohol ? 0.27 : 0) + (late ? 0.1 : 0) + sickness * 0.15 + gauss() * 0.09, 0.08, 0.93);
      const n5 = phases.length;
      const hrItems: number[] = [], hrvItems: number[] = [];
      for (let k = 0; k < n5; k++) {
        const x = k / (n5 - 1);
        const bowl = x < nadirAt ? ((nadirAt - x) / nadirAt) ** 1.6 * 11 : ((x - nadirAt) / (1 - nadirAt)) ** 1.8 * 7;
        const stage = phases[k] === "4" ? 8 : phases[k] === "3" ? 3 : phases[k] === "1" ? -1 : 0;
        const bpm = Math.round(lowHr + 1.5 + bowl + stage + gauss() * 1.3);
        hrItems.push(bpm);
        hrvItems.push(Math.round(clamp(hrvAvg * (1 + (lowHr + 6 - bpm) / 26) + gauss() * 4.5, 8, 220)));
      }
      const avgHr = hrItems.reduce((a, b) => a + b, 0) / hrItems.length;
      const hrvMean = hrvItems.reduce((a, b) => a + b, 0) / hrvItems.length;
      const breath = 14.4 + (p.key === "b" ? 0.7 : 0) + sickness * 1.7 + gauss() * 0.28;

      const sub = (v: number) => Math.round(clamp(v, 1, 100));
      const sContrib = {
        deep_sleep: sub(48 + (deep - 45) * 0.9),
        efficiency: sub(efficiency + 6),
        latency: sub(latency < 4 ? 62 : 100 - Math.max(0, latency - 15) * 2.2),
        rem_sleep: sub(46 + (rem - 60) * 0.75),
        restfulness: sub(92 - awk * 0.75),
        timing: sub(100 - Math.abs((bed + wake) / 2 - 195) * 0.42),
        total_sleep: sub(100 - Math.max(0, p.needMin + 12 - total) * 0.37),
      };
      const sleepScore = sub(sContrib.total_sleep * 0.35 + sContrib.efficiency * 0.1 + sContrib.restfulness * 0.15 + sContrib.rem_sleep * 0.1 + sContrib.deep_sleep * 0.1 + sContrib.latency * 0.1 + sContrib.timing * 0.1);

      hrvHist.push(hrvMean); rhrHist.push(lowHr); sleepHist.push(sleepScore);
      const avgOf = (h: number[], w: number) => { const v = h.slice(-w - 1, -1); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : h[h.length - 1]; };
      const hrvBal = sub(78 + (hrvMean / avgOf(hrvHist, 14) - 1) * 150);
      const rhrC = sub(84 - (lowHr - avgOf(rhrHist, 14)) * 7.5);
      const tempDev = Math.round((sickness * 1.05 + (alcohol ? 0.16 : 0) + gauss() * 0.13 - 0.02) * 100) / 100;
      const actBal = sub(88 - Math.max(0, avgOf(calHist.concat(prev.activeCal), 3) / Math.max(1, avgOf(calHist.concat(prev.activeCal), 28)) - 1.15) * 90);
      const rContrib = {
        activity_balance: actBal,
        body_temperature: sub(100 - Math.max(0, Math.abs(tempDev) - 0.2) * 85),
        hrv_balance: hrvBal,
        previous_day_activity: sub(86 - Math.abs(prev.steps - p.steps) / 330),
        previous_night: sleepScore,
        recovery_index: sub(100 - Math.max(0, nadirAt - 0.4) * 115),
        resting_heart_rate: rhrC,
        sleep_balance: sub(avgOf(sleepHist.concat(sleepScore), 7) + 4),
        sleep_regularity: sub(85 - (late ? 20 : 0) - jetlag * 25 + gauss() * 5),
      };
      const readiness = sub(rContrib.previous_night * 0.2 + rContrib.hrv_balance * 0.2 + rContrib.resting_heart_rate * 0.16 + rContrib.recovery_index * 0.12 + rContrib.sleep_balance * 0.12 + rContrib.body_temperature * 0.1 + rContrib.activity_balance * 0.05 + rContrib.previous_day_activity * 0.05 - 1);

      const id = (t: string) => `${p.key}-${t}-${day}`;
      docs.sleep.push({
        id: id("sleep"), day, type: "long_sleep", period: 0,
        bedtime_start: isoLocal(day, Math.round(bed), tz), bedtime_end: isoLocal(day, Math.round(bed) + tibR, tz),
        time_in_bed: tibR * 60, total_sleep_duration: total * 60, deep_sleep_duration: deep * 60, rem_sleep_duration: rem * 60, light_sleep_duration: light * 60,
        awake_time: awk * 60, efficiency, latency: Math.round(latency * 60), restless_periods: Math.round(awk * 4.2 + 60 + gauss() * 20),
        average_heart_rate: Math.round(avgHr * 10) / 10, lowest_heart_rate: Math.min(...hrItems), average_hrv: Math.round(hrvMean), average_breath: Math.round(breath * 100) / 100,
        heart_rate: { interval: 300, items: hrItems, timestamp: isoLocal(day, Math.round(bed), tz) },
        hrv: { interval: 300, items: hrvItems, timestamp: isoLocal(day, Math.round(bed), tz) },
        sleep_phase_5_min: phases, low_battery_alert: false,
        movement_30_sec: phases.split("").map((ph) => Array.from({ length: 10 }, () => { const r = rand(); return ph === "4" ? (r < 0.5 ? "3" : r < 0.8 ? "4" : "2") : ph === "2" ? (r < 0.86 ? "1" : "2") : r < 0.96 ? "1" : "2"; }).join("")).join(""),
        sleep_score_delta: 0, readiness_score_delta: 0,
      });
      bedHist.push(bed);
      const recentBed = bedHist.slice(-7).reduce((a, b) => a + b, 0) / Math.min(7, bedHist.length);
      docs.sleep_time.push({ id: id("stime"), day, optimal_bedtime: { day_tz: tz * 60, start_offset: (p.bedtime - 35) * 60, end_offset: (p.bedtime + 10) * 60 }, recommendation: recentBed > p.bedtime + 25 ? "earlier_bedtime" : recentBed < p.bedtime - 40 ? "later_bedtime" : "follow_optimal_bedtime", status: i < 14 ? "not_enough_nights" : "optimal_found" });
      const napped = freeMorning && rand() < 0.14;
      if (napped) {
        const ns = 14 * 60 + Math.round(rand() * 90), nl = 25 + Math.round(rand() * 30);
        docs.sleep.push({ id: id("nap"), day, type: "late_nap", period: 1, bedtime_start: isoLocal(day, ns, tz), bedtime_end: isoLocal(day, ns + nl + 8, tz), time_in_bed: (nl + 8) * 60, total_sleep_duration: nl * 60, light_sleep_duration: nl * 60, deep_sleep_duration: 0, rem_sleep_duration: 0, awake_time: 480, efficiency: 80, low_battery_alert: false });
      }
      docs.daily_sleep.push({ id: id("ds"), day, score: sleepScore, timestamp: `${day}T00:00:00+00:00`, contributors: sContrib });
      docs.daily_readiness.push({ id: id("dr"), day, score: readiness, temperature_deviation: tempDev, temperature_trend_deviation: Math.round((tempDev * 0.6 + gauss() * 0.05) * 100) / 100, timestamp: `${day}T00:00:00+00:00`, contributors: rContrib });

      // --- the day itself ---
      const resting = sickness > 0.45;
      if (resting && restStart == null) restStart = i;
      if (!resting && restStart != null) {
        docs.rest_mode_period.push({ id: `${p.key}-rest-${days[restStart]}`, start_day: days[restStart], end_day: days[i - 1], start_time: isoLocal(days[restStart], 480, tz), episodes: [] });
        restStart = null;
      }
      const workoutToday = p.workoutDays.includes(wd) && !resting && sickness < 0.2 && rand() < (travel ? 0.35 : 0.84);
      const wMin = workoutToday ? Math.round((p.workout === "running" ? 38 : 50) + gauss() * 9 + fitness * 8) : 0;
      const wStart = (wd >= 5 ? 9 * 60 + 30 : 18 * 60 + 10) + Math.round(gauss() * 25);
      const wCal = workoutToday ? Math.round(wMin * (p.workout === "running" ? 10.5 : 4.2) * (p.bmr / 1600)) : 0;
      let steps = p.steps * (wd === 5 ? 1.22 : wd === 6 ? 0.86 : 1) * (1 - yearPhase * 0.11) * Math.exp(gauss() * 0.24) * (1 - sickness * 0.62) * (travel ? 1.28 : 1) * (readiness < 60 ? 0.9 : 1);
      if (workoutToday && p.workout === "running") steps += wMin * 155;
      steps = Math.round(clamp(steps, 600, 32000));
      const activeCal = Math.round(steps * 0.041 * (p.bmr / 1600) + wCal + gauss() * 18 + 35);
      const high = Math.round(workoutToday && p.workout === "running" ? wMin * 0.72 + rand() * 6 : rand() * 5);
      const medium = Math.round(steps / 310 + (workoutToday ? wMin * 0.35 : 0) + rand() * 10);
      const low = Math.round(steps / 62 + 90 + gauss() * 22);
      const sedentary = Math.round(clamp(1440 - tibR - high - medium - low - 55, 240, 800));
      const alerts = Math.max(0, Math.round((sedentary - 400) / 95 + gauss() * 0.8));

      // 5-minute activity classes from 4 am; also drives the daytime heart-rate trace
      const cls: string[] = [];
      const wakeM = Math.round(bed) + tibR;
      const nextBed = p.bedtime + 1440;
      for (let k = 0; k < 288; k++) {
        const m = 240 + k * 5;
        if (m < wakeM || m > nextBed + 20) cls.push("1");
        else if (workoutToday && m >= wStart && m < wStart + wMin) cls.push(p.workout === "running" ? "5" : "4");
        else {
          const r = rand();
          const busy = (m > 7.5 * 60 && m < 9 * 60) || (m > 12 * 60 && m < 13 * 60) || (m > 17 * 60 && m < 19 * 60) ? 0.2 : 0;
          cls.push(r < 0.5 - busy ? "2" : r < 0.87 - busy / 2 ? "3" : r < 0.985 ? "4" : "5");
        }
      }
      const aContrib = {
        meet_daily_targets: sub(60 + (steps / p.steps - 0.8) * 60), move_every_hour: sub(100 - alerts * 11), recovery_time: sub(88 + gauss() * 8),
        stay_active: sub(100 - (sedentary - 380) * 0.11), training_frequency: sub(78 + gauss() * 10), training_volume: sub(74 + fitness * 12 + gauss() * 8),
      };
      const activityScore = sub(Object.values(aContrib).reduce((a, b) => a + b, 0) / 6);
      docs.daily_activity.push({
        id: id("da"), day, score: activityScore, timestamp: isoLocal(day, 240, tz), steps, active_calories: activeCal, total_calories: p.bmr + activeCal,
        equivalent_walking_distance: Math.round(steps * 0.74 + wCal * 4), high_activity_time: high * 60, medium_activity_time: medium * 60, low_activity_time: low * 60,
        sedentary_time: sedentary * 60, resting_time: tibR * 60, non_wear_time: Math.round(Math.max(0, gauss() * 12 + 14)) * 60, inactivity_alerts: alerts,
        target_calories: 450, target_meters: 9000, meters_to_target: Math.max(0, 9000 - Math.round(steps * 0.74)), average_met_minutes: 1.3 + activeCal / 2400,
        high_activity_met_minutes: high * 8, medium_activity_met_minutes: medium * 4, low_activity_met_minutes: low * 2, sedentary_met_minutes: Math.round(sedentary * 1.2),
        class_5_min: cls.join(""), contributors: aContrib,
        met: { interval: 300, timestamp: isoLocal(day, 240, tz), items: cls.map((ch, k) => { const m = 240 + k * 5; const inW = workoutToday && m >= wStart && m < wStart + wMin; return Math.round((inW ? (p.workout === "running" ? 9.4 : 3.4) + gauss() * 0.6 : ch === "1" ? 0.9 : ch === "2" ? 1.2 + rand() * 0.2 : ch === "3" ? 2.1 + rand() * 0.8 : ch === "4" ? 3.9 + rand() * 1.2 : 6.5 + rand() * 2) * 10) / 10; }) },
      });
      if (workoutToday) {
        docs.workout.push({ id: id("wo"), day, activity: p.workout, calories: wCal, distance: p.workout === "running" ? Math.round(wMin * 172) : null, intensity: p.workout === "running" ? (wMin > 45 ? "hard" : "moderate") : "easy", label: null, source: "autodetected", start_datetime: isoLocal(day, wStart, tz), end_datetime: isoLocal(day, wStart + wMin, tz) });
      }
      const walk = cal.walks.get(i);
      if (walk && sickness < 0.2 && !travel) {
        const ws = walk.start + (p.key === "b" ? 3 : 0);
        docs.workout.push({ id: id("wk"), day, activity: "walking", calories: Math.round(walk.min * 4.1 * (p.bmr / 1600)), distance: Math.round(walk.min * 82), intensity: "easy", label: null, source: "autodetected", start_datetime: isoLocal(day, ws, tz), end_datetime: isoLocal(day, ws + walk.min, tz) });
      }

      const stressMin = Math.round(clamp(92 + stress * 48 + (alcohol ? 28 : 0) + sickness * 75 + Math.max(0, p.needMin - total) * 0.28 + jetlag * 35 + gauss() * 20, 5, 420));
      const recoveryMin = Math.round(clamp(98 - stress * 34 + (meditates ? 34 : 0) + (wd >= 5 ? 28 : 0) - sickness * 35 + (routine ? 12 : 0) + gauss() * 22, 0, 380));
      docs.daily_stress.push({ id: id("st"), day, stress_high: stressMin * 60, recovery_high: recoveryMin * 60, day_summary: recoveryMin > stressMin * 1.25 && stressMin < 100 ? "restored" : stressMin > 165 || stressMin > recoveryMin * 2.2 ? "stressful" : "normal" });
      balHist.push(recoveryMin - stressMin + (sleepScore - 78) * 2);
      const bal14 = avgOf(balHist.concat(0), 14);
      docs.daily_resilience.push({ id: id("re"), day, level: bal14 < -75 ? "limited" : bal14 < -25 ? "adequate" : bal14 < 25 ? "solid" : bal14 < 70 ? "strong" : "exceptional", contributors: { sleep_recovery: sub(avgOf(sleepHist.concat(0), 14)), daytime_recovery: sub(38 + recoveryMin * 0.3), stress: sub(100 - stressMin * 0.28) } });
      docs.daily_spo2.push({ id: id("sp"), day, spo2_percentage: { average: Math.round((97.1 - sickness * 1.3 + gauss() * 0.42) * 10) / 10 }, breathing_disturbance_index: Math.max(0, Math.round(4 + sickness * 6 + (alcohol ? 2 : 0) + gauss() * 1.6)) });
      if (i % 7 === 3) docs.vo2_max.push({ id: id("vo"), day, timestamp: `${day}T00:00:00+00:00`, vo2_max: Math.round(p.vo2 + fitness * 3.2 + gauss() * 0.5) });
      if (i % 5 === 1) docs.daily_cardiovascular_age.push({ id: id("cv"), day, vascular_age: Math.round(p.age - 2 - fitness * 2 + gauss() * 0.6), pulse_wave_velocity: Math.round((6.4 - fitness * 0.35 + gauss() * 0.12) * 100) / 100 });

      const drinks = !resting && (cal.lateNight.has(i) ? rand() < 0.82 : rand() < (wd >= 4 ? 0.17 : 0.05));
      const coffeeLate = !resting && rand() < (stress > 0.8 ? 0.22 : 0.07);
      const tag = (code: string, minute: number, comment?: string) =>
        docs.enhanced_tag.push({ id: `${p.key}-tag-${code}-${day}`, tag_type_code: `tag_generic_${code}`, custom_name: null, start_day: day, end_day: null, start_time: isoLocal(day, minute, tz), end_time: null, comment: comment ?? null });
      const moment = (type: string, minute: number, len: number, mood: string) => {
        const n = Math.max(2, Math.round(len * 2));
        docs.session.push({ id: `${p.key}-ses-${type}-${day}`, day, type, mood, start_datetime: isoLocal(day, minute, tz), end_datetime: isoLocal(day, minute + len, tz), heart_rate: { interval: 30, timestamp: isoLocal(day, minute, tz), items: Array.from({ length: n }, (_, k) => Math.round(lowHr + 14 - (k / n) * 7 + gauss())) }, heart_rate_variability: { interval: 30, timestamp: isoLocal(day, minute, tz), items: Array.from({ length: n }, (_, k) => Math.round(hrvAvg * (0.7 + (k / n) * 0.45) + gauss() * 3)) } });
      };
      if (drinks) tag("alcohol", 20 * 60 + 30, rand() < 0.3 ? (cal.lateNight.has(i) ? "Out with friends" : "Wine with dinner") : undefined);
      if (coffeeLate) tag("late_caffeine", 15 * 60 + 40);
      if (meditates) moment("meditation", 7 * 60 + 15, 10 + Math.round(rand() * 8), rand() < 0.6 ? "good" : "great");
      else if (p.key === "a" && (stress > 0.6 ? rand() < 0.45 : rand() < 0.06)) moment(rand() < 0.6 ? "breathing" : "meditation", 21 * 60 + 20, 5 + Math.round(rand() * 6), rand() < 0.5 ? "same" : "good");
      if (sickness > 0.3) tag("sick", 9 * 60, sickness > 0.8 ? "Sore throat, low energy" : undefined);
      if (travel && !cal.travel.has(i - 1)) tag("travel", 8 * 60);

      // --- 5-minute heart rate for recent days ---
      if (i >= nDays - heartDaysBack) {
        const base = lowHr + 15 + stress * 2.4 + sickness * 7 + (alcohol ? 2 : 0);
        for (let k = 0; k < n5; k++) heart.push({ timestamp: utcIso(day, Math.round(bed) + k * 5, tz), bpm: hrItems[k], source: "sleep" });
        let ema = base;
        for (let k = 0; k < 288; k++) {
          const m = 240 + k * 5;
          if (cls[k] === "1" || m <= wakeM) continue;
          const inWorkout = workoutToday && m >= wStart && m < wStart + wMin;
          const target = inWorkout ? (p.workout === "running" ? 152 : 104) : base + (cls[k] === "5" ? 34 : cls[k] === "4" ? 19 : cls[k] === "3" ? 7 : 0) + Math.sin(((m - 300) / 1440) * 2 * Math.PI) * 3;
          ema += (target - ema) * (inWorkout ? 0.55 : 0.5);
          if (rand() < 0.06) continue; // the ring misses a reading now and then
          heart.push({ timestamp: utcIso(day, m, tz), bpm: Math.round(ema + gauss() * 2.4), source: inWorkout ? "workout" : cls[k] === "2" ? "rest" : "awake" });
        }
      }

      // Ring battery: drains a little faster on workout days, charged over breakfast when it gets low.
      if (i >= nDays - 75) {
        const charging = charge < 30 + rand() * 8;
        const chargeAt = wakeM + 20;
        for (let m = 0; m < 1440; m += 15) {
          const on = charging && m >= chargeAt && m < chargeAt + 75;
          charge = on ? Math.min(100, charge + 15 * 1.15) : Math.max(1, charge - 15 * (0.0092 + (workoutToday && m >= wStart && m < wStart + wMin ? 0.02 : 0) + rand() * 0.002));
          battery.push({ timestamp: utcIso(day, m, tz), level: Math.round(charge), charging: on, in_charger: on });
        }
      }

      calHist.push(activeCal);
      prev = { steps, workout: wMin, alcohol: drinks, caffeine: coffeeLate, stress, sleepScore, activeCal };
    });
    const setUp = (back: number) => `${addDays(endDay, -back)}T09:12:00+00:00`;
    const rings: RingConfigDoc[] = p.key === "a"
      ? [{ id: "a-ring-1", hardware_type: "gen3", color: "stealth_black", design: "heritage", size: 10, firmware_version: "2.9.34", set_up_at: setUp(nDays + 380) }, { id: "a-ring-2", hardware_type: "gen4", color: "brushed_silver", design: "horizon", size: 10, firmware_version: "3.4.12", set_up_at: setUp(412) }]
      : [{ id: "b-ring-1", hardware_type: "or5", color: "rose_gold", design: "horizon", size: 7, firmware_version: "1.2.6", set_up_at: setUp(170) }];
    result[p.key] = { docs, heart, battery, rings };
  }
  return result;
}

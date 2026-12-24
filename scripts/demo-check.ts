import { getDb } from "../src/lib/db";
import { ensureDemo } from "../src/lib/demo/seed";
import { loadDaily } from "../src/lib/store";
import { makeSeries, insightFeed, estimateSleepNeed, drivers, tagImpacts, experimentResult, regularity, socialJetLag } from "../src/lib/analytics";
import { toDay, addDays } from "../src/lib/dates";

process.env.RINGSIDE_DATA_DIR ??= "memory";
async function main() {
  const t0 = Date.now();
  const db = await getDb();
  const id = await ensureDemo(db);
  console.log("seeded in", Date.now() - t0, "ms");
  const rows = await loadDaily(db, id);
  console.log("days", rows.length, rows[0].day, "→", rows[rows.length - 1].day);
  console.log("last", JSON.stringify(rows[rows.length - 1]).slice(0, 900));
  const s = makeSeries(rows);
  const need = estimateSleepNeed(s);
  console.log("need", need, "reg", regularity(s), "sjl", socialJetLag(s));
  for (const i of insightFeed(s, "us", need.minutes)) console.log(`[${i.tone}] ${i.title} — ${i.body}`);
  console.log(drivers(s, "hrv").filter((d) => !d.definitional).slice(0, 6).map((d) => `${d.x} lag${d.lag} r=${d.r.toFixed(2)} n=${d.n} ${d.evidence}`));
  for (const t of tagImpacts(s)) console.log(t.tag, t.days, t.outcomes.slice(0, 3).map((o) => `${o.key} ${o.cmp.diff.toFixed(1)} p=${o.cmp.p.toFixed(3)}`).join(" | "));
  const ex = experimentResult(s, addDays(toDay(new Date()), -95), null);
  console.log(ex?.before, ex?.after, ex?.outcomes.map((o) => `${o.key} ${o.cmp.diff.toFixed(1)} d=${o.cmp.d.toFixed(2)} p=${o.cmp.p.toFixed(3)}`).join(" | "));
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

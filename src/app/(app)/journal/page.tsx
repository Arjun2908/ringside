import Link from "next/link";
import { Timeline } from "@/components/today";
import { Empty, PageHead, Section, Stat, StatRow } from "@/components/ui";
import { addDays, fmtDayLong, fmtDuration, minutesFromDay } from "@/lib/dates";
import { getDb } from "@/lib/db";
import type { EnhancedTagDoc, RestModeDoc, SessionDoc, WorkoutDoc } from "@/lib/oura/types";
import { requireUser } from "@/lib/session";
import { loadDocs } from "@/lib/store";
import { loadView, type DayEvent } from "@/lib/view";

export const metadata = { title: "Journal" };

const KINDS = [["all", "Everything"], ["tag", "Tags"], ["workout", "Workouts"], ["moment", "Moments"], ["rest", "Rest days"]] as const;
const pretty = (s: string) => s.replace(/^tag_generic_/, "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const dur = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));

export default async function Journal({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const user = await requireUser();
  const view = await loadView(user);
  const kind = KINDS.some(([k]) => k === q.kind) ? q.kind! : "all";
  const to = view.today, from = addDays(to, -89);
  const db = await getDb();
  const [tags, workouts, sessions, rest] = await Promise.all([
    loadDocs<EnhancedTagDoc>(db, user.id, "enhanced_tag", from, to),
    loadDocs<WorkoutDoc>(db, user.id, "workout", from, to),
    loadDocs<SessionDoc>(db, user.id, "session", from, to),
    loadDocs<RestModeDoc>(db, user.id, "rest_mode_period", addDays(from, -30), to),
  ]);
  const byDay = new Map<string, DayEvent[]>();
  const add = (day: string, e: DayEvent) => (byDay.get(day) ?? byDay.set(day, []).get(day)!).push(e);
  const want = (k: string) => kind === "all" || kind === k;
  if (want("tag")) for (const t of tags) add(t.start_day, { min: Math.round(minutesFromDay(t.start_time, t.start_day) ?? 0), kind: "tag", title: pretty(t.custom_name || t.tag_type_code || "Tag"), detail: t.comment ?? undefined });
  if (want("workout")) for (const w of workouts) add(w.day, { min: Math.round(minutesFromDay(w.start_datetime, w.day) ?? 0), kind: "workout", title: pretty(w.label || w.activity), detail: [fmtDuration(dur(w.start_datetime, w.end_datetime)), w.calories != null ? `${Math.round(w.calories)} kcal` : null, w.distance ? (view.units === "us" ? `${(w.distance / 1609.34).toFixed(1)} mi` : `${(w.distance / 1000).toFixed(1)} km`) : null, w.intensity].filter(Boolean).join(", ") });
  if (want("moment")) for (const x of sessions) add(x.day, { min: Math.round(minutesFromDay(x.start_datetime, x.day) ?? 0), kind: "moment", title: pretty(x.type), detail: [fmtDuration(dur(x.start_datetime, x.end_datetime)), x.mood ? `felt ${x.mood}` : null].filter(Boolean).join(", ") });
  if (want("rest")) for (const r of rest) for (let d = r.start_day; d <= (r.end_day ?? r.start_day) && d <= to; d = addDays(d, 1)) if (d >= from) add(d, { min: 0, kind: "rest", title: "Rest mode", detail: "Activity goals paused" });
  const list = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const tagCount = new Map<string, number>();
  for (const t of tags) tagCount.set(pretty(t.custom_name || t.tag_type_code || "Tag"), (tagCount.get(pretty(t.custom_name || t.tag_type_code || "Tag")) ?? 0) + 1);
  const topTag = [...tagCount.entries()].sort((a, b) => b[1] - a[1])[0];

  return (
    <>
      <PageHead
        title="Journal"
        area="insight"
        back={{ href: "/insights", label: "Insights" }}
        dek="The last 90 days of what you did and noted, newest first."
        aside={
          <nav className="tabs" aria-label="Show">
            {KINDS.map(([k, label]) => (
              <Link key={k} href={k === "all" ? "/journal" : `/journal?kind=${k}`} aria-current={kind === k ? "true" : undefined} scroll={false}>
                {label}
              </Link>
            ))}
          </nav>
        }
      />
      <StatRow>
        <Stat label="Tags" value={tags.length} sub={topTag ? `most often ${topTag[0].toLowerCase()} (${topTag[1]})` : "none logged"} />
        <Stat label="Workouts" value={workouts.length} sub={workouts.length ? fmtDuration(workouts.reduce((a, w) => a + dur(w.start_datetime, w.end_datetime), 0)) : undefined} />
        <Stat label="Moments" value={sessions.length} sub={sessions.length ? fmtDuration(sessions.reduce((a, x) => a + dur(x.start_datetime, x.end_datetime), 0)) : "meditation, breathing, rest"} />
        <Stat label="Rest days" value={[...byDay.values()].filter((v) => v.some((e) => e.kind === "rest")).length || (want("rest") ? 0 : "–")} />
      </StatRow>
      {list.length ? (
        <Section flush>
          <div className="card-pad grid gap-6">
            {list.slice(0, 60).map(([day, events]) => (
              <div key={day}>
                <div className="mb-1 flex items-center justify-between gap-3">
                  <h2 className="text-base">{fmtDayLong(day)}</h2>
                  <Link href={`/?d=${day}`} className="chip no-underline">Open day</Link>
                </div>
                <Timeline events={events.sort((a, b) => a.min - b.min)} />
              </div>
            ))}
          </div>
        </Section>
      ) : (
        <Empty title="Nothing here yet">Tags, workouts and moments you record in the Oura app appear here after the next sync. See <Link className="link" href="/experiments">Experiments</Link> for what each tag does to the night after.</Empty>
      )}
    </>
  );
}

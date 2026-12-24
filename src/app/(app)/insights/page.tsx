import { eq } from "drizzle-orm";
import { PageHead, RowLink, Section } from "@/components/ui";
import { drivers, insightFeed, streaks, tagImpacts } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { experiments } from "@/lib/db/schema";
import { METRIC, lc } from "@/lib/metrics";
import { INSIGHTS } from "@/lib/nav";
import { requireUser } from "@/lib/session";
import { loadView } from "@/lib/view";
import { Mark } from "@/components/ui";
import Link from "next/link";

export const metadata = { title: "Insights" };

export default async function Insights() {
  const user = await requireUser();
  const view = await loadView(user);
  const s = view.series;
  const feed = s.days.length ? insightFeed(s, view.units, view.need.minutes) : [];
  const top = s.days.length >= 45 ? drivers(s, "hrv").find((d) => !d.definitional && d.evidence !== "weak") : undefined;
  const exps = await (await getDb()).select().from(experiments).where(eq(experiments.userId, user.id));
  const tags = s.days.length ? tagImpacts(s).length : 0;
  const steps = s.col("steps");
  const streak = s.days.length ? streaks(s, (i) => (steps[i] == null ? null : steps[i]! >= view.stepGoal)).current?.length ?? 0 : 0;
  const detail: Record<string, string> = {
    "/trends": "45 metrics, any period, with seasons and level shifts",
    "/lab": top ? `${METRIC.hrv.label} moves ${top.r > 0 ? "with" : "against"} ${lc(top.x)}${top.lag ? " the day before" : ""}` : "Needs about six weeks of data",
    "/experiments": `${exps.length} ${exps.length === 1 ? "experiment" : "experiments"}, ${tags} ${tags === 1 ? "tag" : "tags"} with measured effects`,
    "/journal": "Tags, workouts, moments and rest days in order",
    "/records": streak ? `${streak}-day step-goal streak running` : "Bests, streaks and the year so far",
  };
  return (
    <>
      <PageHead title="Insights" area="insight" dek="What the daily numbers add up to: patterns, tests and history." />
      {feed.length ? (
        <Section title="Right now" flush>
          <ul className="px-2 pb-2">
            {feed.slice(0, 4).map((f) => {
              const body = (
                <span className="flex items-start gap-2.5 rounded-[var(--r-md)] px-2.5 py-2.5">
                  <span className="mt-1"><Mark tone={f.tone} /></span>
                  <span className="min-w-0">
                    <span className="block font-semibold leading-snug">{f.title}</span>
                    <span className="mt-0.5 block text-sm text-ink-2">{f.body}</span>
                  </span>
                </span>
              );
              return <li key={f.id}>{f.href ? <Link href={f.href} className="pressable">{body}</Link> : body}</li>;
            })}
          </ul>
        </Section>
      ) : null}
      <Section flush>
        <div className="p-2">
          {INSIGHTS.map((n) => (
            <RowLink key={n.href} href={n.href} title={n.label} detail={detail[n.href]} />
          ))}
        </div>
      </Section>
    </>
  );
}

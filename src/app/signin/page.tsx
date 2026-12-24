import { redirect } from "next/navigation";
import { Wordmark } from "@/components/Nav";
import { env } from "@/lib/env";
import { currentUser } from "@/lib/session";

export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  "not-configured": "This deployment has no Oura API app set up yet. Add OURA_CLIENT_ID and OURA_CLIENT_SECRET, or explore the sample data.",
  denied: "Oura sign-in was cancelled. Nothing was connected.",
  state: "That sign-in link expired. Start again from here.",
  oura: "Oura did not accept the sign-in. An active Oura Membership is required for API access. Try again in a minute.",
  "not-allowed": "This Ringside belongs to someone else, and your Oura account is not on its guest list.",
};

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (await currentUser()) redirect("/");
  const q = await searchParams;
  const error = q.error ? (ERRORS[q.error] ?? "Sign-in failed. Try again.") : null;
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="atmo" data-area="today" aria-hidden />
      <div className="relative">
        <Wordmark />
      </div>
      <div className="relative my-auto py-10">
        {/* a quiet dial: the app's one recurring image */}
        <svg viewBox="0 0 200 200" className="mb-10 w-40" aria-hidden>
          <circle cx="100" cy="100" r="82" fill="none" stroke="var(--wash)" strokeWidth="14" />
          <path className="draw" pathLength={1} style={{ ["--len" as string]: 1 }} d="M100 18a82 82 0 0 1 71 41" fill="none" stroke="var(--c-sleep)" strokeWidth="14" strokeLinecap="round" />
          <path className="draw" pathLength={1} style={{ ["--len" as string]: 1, animationDelay: "0.25s" }} d="M176 76a82 82 0 0 1 -22 86" fill="none" stroke="var(--c-recovery)" strokeWidth="14" strokeLinecap="round" />
          <path className="draw" pathLength={1} style={{ ["--len" as string]: 1, animationDelay: "0.5s" }} d="M138 173a82 82 0 0 1 -112 -40" fill="none" stroke="var(--c-activity)" strokeWidth="14" strokeLinecap="round" />
        </svg>
        <h1 className="text-[2.6rem] font-normal leading-[1.02]">Your ring&rsquo;s data, read against your own normal.</h1>
        <p className="dek mt-4 text-lg leading-snug text-ink-2">Your whole Oura history, and the questions the daily scores leave out: what moves your HRV, whether a change worked, how two people&rsquo;s days line up.</p>
        {error ? <p className="card mt-6 px-4 py-3 text-sm" role="alert">{error}</p> : null}
        {q.deleted ? <p className="card mt-6 px-4 py-3 text-sm">Your data here was deleted and Oura was disconnected.</p> : null}
        <div className="mt-8 flex flex-col gap-2.5">
          {env.ouraConfigured ? (
            <a className="btn btn-solid h-13 text-base" href={`/api/auth/login${q.invite ? `?invite=${encodeURIComponent(q.invite)}` : ""}`}>
              Sign in with Oura
            </a>
          ) : null}
          {env.demoEnabled ? (
            <form action="/api/auth/demo" method="post">
              <button className={`btn h-13 w-full text-base ${env.ouraConfigured ? "" : "btn-solid"}`}>Explore with sample data</button>
            </form>
          ) : null}
        </div>
      </div>
      <p className="relative text-xs leading-relaxed text-ink-3">Sign-in goes through Oura; Ringside never sees your password and cannot change anything in your account. API access needs an active Oura Membership. Not affiliated with Oura. <a className="underline" href="/privacy">Privacy</a> and <a className="underline" href="/terms">terms</a>.</p>
    </main>
  );
}

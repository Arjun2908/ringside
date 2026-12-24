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
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6 py-12">
      <Wordmark />
      <h1 className="mt-10 text-4xl">Your ring&rsquo;s data, read against your own normal.</h1>
      <p className="dek mt-4 text-lg text-ink-2">
        Ringside pulls your full Oura history and looks for what the daily scores leave out: what moves your HRV, whether a change you made worked, how your sleep timing drifts, and how two people&rsquo;s days line up.
      </p>
      {error ? (
        <p className="mt-6 border-l-2 border-[var(--crit)] pl-3" role="alert">
          {error}
        </p>
      ) : null}
      {q.deleted ? <p className="mt-6 border-l-2 border-[var(--axis)] pl-3">Your data here was deleted and Oura was disconnected.</p> : null}
      <div className="mt-8 flex flex-wrap gap-3">
        {env.ouraConfigured ? (
          <a className="btn btn-solid" href={`/api/auth/login${q.invite ? `?invite=${encodeURIComponent(q.invite)}` : ""}`}>
            Sign in with Oura
          </a>
        ) : null}
        {env.demoEnabled ? (
          <form action="/api/auth/demo" method="post">
            <button className={`btn ${env.ouraConfigured ? "" : "btn-solid"}`}>Explore with sample data</button>
          </form>
        ) : null}
      </div>
      <p className="mt-8 max-w-prose text-sm text-ink-2">
        Signing in goes through Oura; Ringside never sees your password. It reads your data and cannot change anything in your Oura account. API access needs an active Oura Membership. Not affiliated with Oura.
      </p>
    </main>
  );
}

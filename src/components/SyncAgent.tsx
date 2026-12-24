"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SyncStatus } from "@/lib/sync";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthOf = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

/**
 * Keeps data fresh while the app is open: a quick sync of recent days on load, then,
 * until the full history is in, repeated backfill steps with visible progress.
 */
export function SyncAgent({ initial, demo }: { initial: SyncStatus; demo: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [working, setWorking] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (demo || started.current || !initial.connected) return;
    started.current = true;
    let stop = false;
    const post = async (mode: string): Promise<SyncStatus | null> => {
      try {
        const res = await fetch("/api/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode }) });
        return res.ok ? ((await res.json()) as SyncStatus) : null;
      } catch {
        return null;
      }
    };
    (async () => {
      setWorking(true);
      let s = await post("recent");
      if (s) {
        setStatus(s);
        if (s.lastSyncAt !== initial.lastSyncAt) router.refresh();
      }
      let idle = 0;
      while (!stop && s && !s.backfillDone && !s.lastError && idle < 6) {
        const before = s.reachedDay;
        s = await post("backfill");
        if (!s) break;
        setStatus(s);
        if (s.busy || s.reachedDay === before) {
          idle++;
          await new Promise((r) => setTimeout(r, 4000));
        } else {
          idle = 0;
          router.refresh();
        }
      }
      setWorking(false);
    })();
    return () => {
      stop = true;
    };
  }, [demo, initial.connected, initial.lastSyncAt, router]);

  if (demo) {
    return <p className="mb-5 border-b border-rule pb-3 text-sm text-ink-2">Sample data for two invented people. Nothing here comes from a real ring.</p>;
  }
  if (status.lastError) {
    return (
      <p className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule pb-3 text-sm" role="alert">
        <span>{status.lastError}</span>
        {/sign-in|Sign in/.test(status.lastError) ? (
          <a className="link" href="/api/auth/login">
            Sign in with Oura again
          </a>
        ) : null}
      </p>
    );
  }
  if (!status.backfillDone && status.connected) {
    return (
      <p className="mb-5 border-b border-rule pb-3 text-sm text-ink-2" role="status">
        {working ? "Bringing in your history" : "History import paused"}
        {status.reachedDay ? `, back to ${monthOf(status.reachedDay)} so far` : ""}. {working ? "You can keep using the app; charts fill in as it goes." : "It resumes whenever the app is open."}
      </p>
    );
  }
  return null;
}

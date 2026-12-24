"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SyncNow() {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  return (
    <span className="inline-flex items-center gap-3">
      <button
        type="button"
        className="btn"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            const res = await fetch("/api/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "recent", force: true }) });
            const s = await res.json();
            setState(res.ok && !s.lastError ? "done" : "failed");
            router.refresh();
          } catch {
            setState("failed");
          }
        }}
      >
        {state === "busy" ? "Syncing" : "Sync now"}
      </button>
      <span className="text-sm text-ink-2" role="status">
        {state === "done" ? "Synced." : state === "failed" ? "Sync failed. The reason is shown at the top of the page." : ""}
      </span>
    </span>
  );
}

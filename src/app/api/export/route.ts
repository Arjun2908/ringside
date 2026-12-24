import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { METRICS } from "@/lib/metrics";
import { currentUser } from "@/lib/session";
import { loadDaily } from "@/lib/store";

/** Your own daily metrics as CSV or JSON. */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new NextResponse("Not signed in", { status: 401 });
  const rows = await loadDaily(await getDb(), user.id);
  if (new URL(req.url).searchParams.get("format") === "json") {
    return new NextResponse(JSON.stringify(rows, null, 1), { headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="ringside-daily.json"' } });
  }
  const keys = METRICS.map((m) => m.key);
  const esc = (v: unknown) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  // Free-text cells (tag names come from the Oura app) are neutralised so a spreadsheet never runs them as formulas.
  const text = (v: string | undefined) => esc(v && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
  const lines = [["day", ...keys, "stressDay", "tags"].join(",")];
  for (const r of rows) lines.push([r.day, ...keys.map((k) => esc(r[k])), text(r.stressDay), text(r.tags?.join("; "))].join(","));
  return new NextResponse(lines.join("\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="ringside-daily.csv"' } });
}

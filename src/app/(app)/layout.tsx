import { Nav } from "@/components/Nav";
import { SyncAgent } from "@/components/SyncAgent";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getStatus } from "@/lib/sync";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const status = await getStatus(await getDb(), user.id);
  return (
    <>
      <Nav name={user.name || "you"} />
      <main className="app-main lg:pl-60">
        <div className="safe-top stagger relative z-10 mx-auto flex w-full max-w-5xl flex-col gap-3.5 px-4 lg:gap-4 lg:px-10 lg:pt-10">
          <SyncAgent initial={status} demo={user.isDemo} />
          {children}
        </div>
      </main>
    </>
  );
}

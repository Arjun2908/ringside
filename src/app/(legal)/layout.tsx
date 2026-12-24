import Link from "next/link";
import { Wordmark } from "@/components/Nav";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative mx-auto min-h-dvh max-w-2xl px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-16">
      <div className="atmo" data-area="today" aria-hidden />
      <div className="relative">
        <Link href="/" aria-label="Ringside home">
          <Wordmark />
        </Link>
      </div>
      <article className="legal relative mt-10">{children}</article>
      <p className="relative mt-12 flex flex-wrap gap-x-4 gap-y-1 text-xs leading-relaxed text-ink-3">
        <Link href="/privacy" className="underline">Privacy</Link>
        <Link href="/terms" className="underline">Terms</Link>
        <span>Not affiliated with, endorsed by or supported by Oura.</span>
      </p>
    </main>
  );
}

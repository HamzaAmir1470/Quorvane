import Link from "next/link";
import { LEGAL, type LegalSection } from "@/lib/legal";
import { Logo } from "./logo";

/** One legal document page, with a draft banner until the owner marks the texts as reviewed. */
export function LegalDoc({ title, lead, sections }: { title: string; lead: string; sections: LegalSection[] }) {
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line">
        <nav aria-label="Legal" className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-4 text-sm">
          <Link href="/welcome" className="mr-auto flex items-center gap-2 font-display text-base font-semibold"><Logo className="h-7 w-7" />Quorvane</Link>
          <Link href="/terms" className="text-muted hover:text-ink">Terms of use</Link>
          <Link href="/privacy" className="text-muted hover:text-ink">Privacy</Link>
          <Link href="/risk" className="text-muted hover:text-ink">Risk disclaimer</Link>
          <Link href="/pricing" className="text-muted hover:text-ink">Pricing</Link>
        </nav>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-12">
        {LEGAL.draft && (
          <p role="note" className="mb-8 rounded-xl border border-warn/50 bg-warn/10 px-4 py-3 text-sm">
            <strong>Draft for legal review.</strong> This text is a starting point, not legal advice, and is not yet in force. Bracketed parts still need the owner&apos;s details.
          </p>
        )}
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">{title}</h1>
        <p className="mt-3 text-muted">{lead}</p>
        <p className="mt-2 text-xs text-muted">Version: {LEGAL.updated}</p>
        <ol className="mt-10 space-y-8">
          {sections.map((s, i) => (
            <li key={s.heading} id={s.heading.toLowerCase().replace(/[^a-z]+/g, "-")}>
              <h2 className="font-display text-xl font-semibold">{i + 1}. {s.heading}</h2>
              {s.body.map((p) => <p key={p.slice(0, 40)} className="mt-2 leading-relaxed text-muted">{p}</p>)}
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}

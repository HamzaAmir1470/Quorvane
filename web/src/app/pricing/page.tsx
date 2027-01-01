import type { Metadata } from "next";
import Link from "next/link";
import { absolute, jsonLd, og } from "@/lib/site";
import { Logo } from "@/components/logo";
import { PlanCard } from "@/components/plan-card";
import { fetchPlans } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Plans and pricing",
  description: "Quorvane plans: start on Paper with 5 signals a day, then add the Binance testnet, email alerts, more pairs and live trading. Pay with Safepay, JazzCash or Easypaisa.",
  alternates: { canonical: "/pricing" },
  openGraph: og("/pricing", "Quorvane plans and pricing"),
};
export const revalidate = 300;

export default async function Pricing() {
  const data = await fetchPlans();
  return (
    <div className="min-h-screen bg-bg">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: absolute("/welcome") }, { "@type": "ListItem", position: 2, name: "Pricing", item: absolute("/pricing") }] })} />
      <header className="border-b border-line">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-4 text-sm">
          <Link href="/welcome" className="mr-auto flex items-center gap-2 font-display text-base font-semibold"><Logo className="h-7 w-7" />Quorvane</Link>
          <Link href="/login" className="btn btn-ghost">Sign in</Link>
          <Link href="/login?signup" className="btn btn-primary">Start in Paper mode</Link>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-14">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-primary">Plans</p>
          <h1 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">Start on Paper. Move up when the results earn it.</h1>
          <p className="mt-3 text-muted">Every plan has the same rules, risk limits and backtests. Higher plans add the Binance testnet, email alerts, more pairs and, when the server allows it, live trading.</p>
        </div>
        {!data && <p role="alert" className="mx-auto mt-10 max-w-md rounded-xl border border-warn/50 bg-warn/10 px-4 py-3 text-center text-sm">Plans could not be loaded right now. Please try again in a few minutes.</p>}
        {data && !!data.providers?.length && <p className="mt-6 text-center text-sm text-muted">Pay with {data.providers.map((p) => (p.id === "safepay" ? "a card through Safepay" : `${p.label} in rupees`)).join(", ").replace(/, ([^,]*)$/, " or $1")}. Cancel any time.</p>}
        {data && !data.billing && <p className="mx-auto mt-8 max-w-xl rounded-xl border border-line bg-surface px-4 py-3 text-center text-sm text-muted">Billing is turned off on this server, so every account has every feature.</p>}
        {data && (
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {data.plans.map((p, i) => (
              <PlanCard key={p.id} plan={p} featured={i === 1} action={
                p.default && data.trialDays ? <Link href="/login?signup" className="btn btn-secondary w-full">Start {data.trialDays}-day free trial</Link>
                  : p.purchasable ? <Link href={`/login?plan=${encodeURIComponent(p.id)}`} className="btn btn-primary w-full">Choose {p.name}</Link>
                  : <span className="btn w-full cursor-not-allowed opacity-60" aria-disabled>Coming soon</span>} />
            ))}
          </div>
        )}
        <p className="mx-auto mt-10 max-w-2xl text-center text-xs text-muted">Futures trading carries a high risk of loss, and no plan guarantees profits. Read the <Link href="/risk" className="underline">Risk disclaimer</Link> and <Link href="/terms" className="underline">Terms of use</Link> before you subscribe.</p>
      </main>
    </div>
  );
}

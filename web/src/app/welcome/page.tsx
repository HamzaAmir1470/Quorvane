import type { Metadata } from "next";
import Link from "next/link";
import { absolute, jsonLd, og, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { Logo } from "@/components/logo";
import { Performance } from "@/components/performance";
import perf from "@/data/performance.json";

export const metadata: Metadata = {
  title: { absolute: "Quorvane: rule-based crypto futures signals and automation" },
  description: "Trend-following signals for Binance USDT-M futures, backtested with fees, slippage and funding, with a stop on every trade and risk limits on the server. Start in Paper mode.",
  alternates: { canonical: "/welcome" },
  openGraph: og("/welcome", "Quorvane: rule-based crypto futures signals and automation"),
  twitter: { title: "Quorvane: rule-based crypto futures signals and automation", description: "Trend-following signals for Binance futures, backtested with fees and funding, with risk limits on the server." },
};

const TABS = [["Results", "#results"], ["Strategy", "#strategy"], ["Risk engine", "#risk"], ["Modes", "#modes"], ["Pricing", "/pricing"], ["FAQ", "#faq"]];
const PILLARS = [
  ["Closed-candle signals", "Every decision is made on a finished candle, so a signal never repaints."],
  ["Backtested before it trades", "The same code runs the backtest and the live engine, with fees, slippage and funding."],
  ["Risk limits on the server", "Risk per trade, leverage cap, daily loss limit and drawdown stop cannot be bypassed from the browser."],
  ["Keys stay encrypted", "API keys are sealed with AES-256-GCM and never sent back to the browser."],
];
const RULES = [
  ["4h trend filter", "Trades only in the direction of the 4-hour trend: price and EMA50 on the same side of EMA200, with ADX above 20."],
  ["Breakouts, not guesses", "Enters when a 4-hour candle closes beyond the last five days' range in the trend's direction."],
  ["Crowd and shock filters", "Skips crowded funding, volatility shocks and altcoin trades against Bitcoin's trend."],
  ["Exits that let winners run", "A 2.5 ATR stop from the start, then the stop trails 3 ATR behind the best price. Few trades, so fees stay small."],
];
const RISK = [["1%", "default risk per trade, fees included"], ["10x", "server leverage ceiling"], ["3%", "daily loss limit"], ["5", "open positions at most"]];
const MODES = [
  ["Paper", "Simulated fills on live Binance prices. No keys, no risk.", "text-accent", "Default"],
  ["Testnet", "Real orders on the Binance Futures testnet with practice funds. Stop and target sit on the exchange.", "text-warn", "Practice"],
  ["Live", "Real money. Locked until the server owner enables it, then needs a typed confirmation. Each order is capped.", "text-bad", "Opt-in"],
];
const FAQ = [
  ["Does it guarantee profits?", "No. Crypto futures are risky and leverage can lose money fast. Backtests show how rules behaved in the past, not what will happen next."],
  ["Can it give perfect entries?", "No system can. Quorvane follows fixed rules and expects losing trades. What it controls is the size of each loss."],
  ["Is this investment advice?", "No. It is software that follows rules you can inspect. You decide whether and how to use it."],
  ["Does it trade real money?", "Only if live trading is switched on on the server and you confirm it. Paper is the default."],
];

function Preview() {
  // The hero line is the real backtest equity curve (hypothetical), scaled to fit the card.
  const pts = (perf.curve as [number, number, number | null][]).map((p) => p[1]), lo = Math.min(...pts), hi = Math.max(...pts);
  const d = pts.map((v, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * 300).toFixed(1)},${(92 - ((v - lo) / (hi - lo)) * 80).toFixed(1)}`).join("");
  return (
    <div className="glass relative overflow-hidden !p-0 shadow-[0_40px_120px_-40px_rgb(129_112_255/0.6)]" aria-hidden>
      <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3 text-xs text-white/50"><span className="h-2.5 w-2.5 rounded-full bg-white/20" /><span className="h-2.5 w-2.5 rounded-full bg-white/20" /><span className="h-2.5 w-2.5 rounded-full bg-white/20" /><span className="ml-3">Command center · sample screen, backtest curve</span></div>
      <div className="grid grid-cols-3 gap-3 p-4">
        {[["Equity", "10,000.00"], ["Open risk", "2.0%"], ["Mode", "Paper"]].map(([k, v]) => <div key={k} className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><div className="text-[10px] font-semibold uppercase tracking-wider text-white/40">{k}</div><div className="mt-1 font-display text-lg font-semibold text-white">{v}</div></div>)}
      </div>
      <div className="px-4"><svg viewBox="0 0 300 100" className="h-32 w-full" preserveAspectRatio="none"><defs><linearGradient id="lp" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8170FF" stopOpacity="0.45" /><stop offset="1" stopColor="#8170FF" stopOpacity="0" /></linearGradient></defs><path d={`${d}L300,100L0,100Z`} fill="url(#lp)" /><path d={d} fill="none" stroke="#a99cff" strokeWidth="2" /></svg></div>
      <div className="space-y-2 p-4">
        {[["BTCUSDT", "Long", "Trend pullback resume", "text-[#20c98f]"], ["ETHUSDT", "Short", "48h range breakdown", "text-[#f64669]"]].map(([s, side, setup, c]) => (
          <div key={s} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm"><span className="font-semibold text-white">{s}</span><span className={`font-semibold ${c}`}>{side}</span><span className="hidden text-white/50 sm:inline">{setup}</span><span className="rounded-full border border-white/15 px-2 text-xs text-white/60">stop set</span></div>
        ))}
      </div>
    </div>
  );
}

// Structured data for search engines. No ratings, reviews or prices are claimed.
const STRUCTURED = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": absolute("/#org"), name: SITE_NAME, url: absolute("/welcome"), logo: absolute("/icon.svg") },
    { "@type": "WebSite", "@id": absolute("/#site"), name: SITE_NAME, url: absolute("/welcome"), publisher: { "@id": absolute("/#org") }, inLanguage: "en" },
    { "@type": "SoftwareApplication", name: SITE_NAME, applicationCategory: "FinanceApplication", operatingSystem: "Web", url: absolute("/welcome"), description: SITE_DESCRIPTION, publisher: { "@id": absolute("/#org") } },
    { "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ],
};

export default function Welcome() {
  return (
    <div className="min-h-screen bg-[#05070d] text-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(STRUCTURED)} />
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#05070d]/80 backdrop-blur-xl">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <a href="#top" className="flex items-center gap-2.5 font-display text-lg font-semibold"><Logo className="h-8 w-8" />Quorvane</a>
          <div className="ml-auto hidden gap-7 text-sm font-medium text-white/60 md:flex">{TABS.map(([l, h]) => <a key={h} href={h} className="hover:text-white">{l}</a>)}</div>
          <Link href="/login" className="btn ml-auto text-white/70 hover:bg-white/5 hover:text-white md:ml-0">Sign in</Link>
          <Link href="/login?signup" className="btn btn-primary">Start in paper mode</Link>
        </nav>
      </header>
      <main id="top">
        <section className="hero-mesh">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 lg:grid-cols-[1.1fr_1fr] lg:py-28">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white/70"><span className="h-1.5 w-1.5 rounded-full bg-[#20c98f]" />Binance USDT-M perpetuals · paper, testnet and live</span>
              <h1 className="mt-5 text-4xl font-semibold leading-[1.08] sm:text-5xl lg:text-6xl">Trade the trend.<br /><span className="bg-gradient-to-r from-[#a99cff] to-[#2dd4ed] bg-clip-text text-transparent">Size every loss.</span></h1>
              <p className="mt-5 max-w-xl text-lg text-white/65">Quorvane scans the futures market on closed candles, explains every signal, and trades it with a stop on the exchange and risk limits it will not break. Test the rules on years of history before a single order goes out.</p>
              <div className="mt-8 flex flex-wrap gap-3"><Link href="/login?signup" className="btn btn-primary">Create your account</Link><a href="#strategy" className="btn border border-white/20 text-white hover:bg-white/10">How the strategy works</a></div>
              <p className="mt-6 text-xs text-white/40">Futures trading carries a high risk of loss. Past performance does not guarantee future results.</p>
            </div>
            <Preview />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{PILLARS.map(([t, d]) => <div key={t} className="glass"><h3 className="font-semibold">{t}</h3><p className="mt-2 text-sm text-white/60">{d}</p></div>)}</div>
        </section>

        <Performance />

        <section id="strategy" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16">
          <div className="max-w-2xl"><p className="text-sm font-semibold uppercase tracking-widest text-[#a99cff]">Trend Swing</p><h2 className="mt-2 text-3xl font-semibold sm:text-4xl">Simple rules, applied without emotion</h2><p className="mt-3 text-white/60">Trend following is one of the few approaches with a long record across markets. Trend Swing keeps it plain, so you can read every rule and check it in the backtest.</p></div>
          <div className="mt-10 grid gap-4 md:grid-cols-2">{RULES.map(([t, d], i) => <div key={t} className="glass flex gap-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#8170ff]/20 font-display font-semibold text-[#a99cff]">{i + 1}</span><div><h3 className="font-semibold">{t}</h3><p className="mt-1 text-sm text-white/60">{d}</p></div></div>)}</div>
          <p className="mt-6 text-sm text-white/50">The Backtest page shows every strategy in sample, out of sample and walk-forward, next to buy-and-hold Bitcoin, losses and drawdowns included.</p>
        </section>

        <section id="risk" className="border-y border-white/[0.06] bg-white/[0.02]">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <h2 className="text-3xl font-semibold sm:text-4xl">A risk engine that says no</h2>
            <p className="mt-3 max-w-2xl text-white/60">Most accounts are lost to one oversized trade, not to a bad strategy. Every order passes these checks on the server first, and every position gets an exchange-side stop the moment it opens.</p>
            <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-4">{RISK.map(([v, l]) => <div key={l} className="glass text-center"><div className="font-display text-4xl font-semibold">{v}</div><div className="mt-1 text-sm text-white/55">{l}</div></div>)}</div>
            <p className="mt-6 text-sm text-white/45">Defaults shown. You can lower them in Settings; the server ceilings cannot be raised from the app.</p>
          </div>
        </section>

        <section id="modes" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16">
          <h2 className="text-3xl font-semibold sm:text-4xl">Three modes. One rulebook.</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">{MODES.map(([t, d, c, tag]) => <div key={t} className="glass"><div className="flex items-center justify-between"><h3 className={`font-display text-xl font-semibold ${c}`}>{t}</h3><span className="rounded-full border border-white/15 px-2 py-0.5 text-xs text-white/60">{tag}</span></div><p className="mt-3 text-sm text-white/60">{d}</p></div>)}</div>
        </section>

        <section id="pricing" className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-16">
          <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#8170ff] to-[#4e3ad6] p-10 text-center sm:p-14">
            <h2 className="text-3xl font-semibold sm:text-4xl">Three plans. Cancel any time.</h2>
            <p className="mx-auto mt-3 max-w-xl text-white/80">Basic gives you 5 signals a day on Paper. Pro adds the Binance testnet and email alerts, and Elite removes the daily limit and allows live trading when the server owner turns it on. Pay by card, JazzCash or Easypaisa.</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3"><Link href="/pricing" className="btn bg-white text-[#2a1f8f] hover:bg-white/90">See plans</Link><Link href="/login?signup" className="btn border border-white/40 text-white hover:bg-white/10">Create account</Link></div>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-4 pb-20">
          <h2 className="text-center text-3xl font-semibold">Straight answers</h2>
          <div className="mt-8 space-y-3">{FAQ.map(([q, a]) => <details key={q} className="glass group"><summary className="cursor-pointer list-none font-semibold">{q}<span className="float-right text-white/40 group-open:rotate-45">+</span></summary><p className="mt-3 text-sm text-white/60">{a}</p></details>)}</div>
        </section>
      </main>
      <footer className="border-t border-white/[0.06]">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 text-sm sm:grid-cols-4">
          <div><div className="flex items-center gap-2 font-display text-lg font-semibold"><Logo className="h-7 w-7" />Quorvane</div><p className="mt-3 text-white/45">Rule-based futures trading software. Not investment advice.</p></div>
          {([["Product", [["Backtest results", "#results"], ["Strategy", "#strategy"], ["Risk engine", "#risk"], ["Pricing", "/pricing"]]], ["Account", [["Sign in", "/login"], ["Create account", "/login?signup"], ["FAQ", "#faq"]]], ["Legal", [["Terms of use", "/terms"], ["Risk disclaimer", "/risk"], ["Privacy", "/privacy"]]]] as [string, [string, string][]][]).map(([title, links]) => (
            <nav key={title} aria-label={title}><h2 className="font-semibold">{title}</h2><ul className="mt-4 space-y-2 text-white/55">{links.map(([l, h]) => <li key={l}><a href={h} className="hover:text-white">{l}</a></li>)}</ul></nav>))}
        </div>
      </footer>
    </div>
  );
}

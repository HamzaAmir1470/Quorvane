"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { engine } from "@/lib/api";
import { ago, money, signed } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { Logo } from "./logo";
import { Button, cx, Icon } from "./ui";
import { useConfirm, useEngine } from "./providers";
import { TourProvider, useTour } from "./tour";

const NAV = [
  { group: "Trade", items: [{ href: "/", label: "Command", icon: "overview" }, { href: "/signals", label: "Signals", icon: "signals" }, { href: "/market", label: "Pulse", icon: "market" }] },
  { group: "Analyze", items: [{ href: "/backtest", label: "Backtest", icon: "backtest" }, { href: "/history", label: "Journal", icon: "history" }] },
  { group: "Account", items: [{ href: "/settings", label: "Settings", icon: "settings" }] },
];
const FLAT = NAV.flatMap((g) => g.items);
const MODE = { paper: { label: "Paper", long: "Paper trading (simulated)", tone: "text-accent border-accent/40 bg-accent/10" }, demo: { label: "Testnet", long: "Binance testnet", tone: "text-warn border-warn/40 bg-warn/10" }, live: { label: "Live", long: "LIVE MONEY", tone: "text-bad border-bad/50 bg-bad/10" } } as const;
const STRATEGY: Record<string, string> = { trend_swing: "Trend Swing", trend_pro: "Trend Pro", confluence: "Confluence", pattern: "Pattern" };

function Banners() {
  const { state, error, stale, lastOk, act } = useEngine();
  const confirm = useConfirm();
  const now = useNow();
  if (!state) return null;
  const phrase = state.mode === "live" ? state.live_phrase : undefined;
  const run = async (title: string, body: string, label: string, fn: (c: string) => Promise<unknown>, ok: string) => {
    const r = await confirm({ title, body: <p>{body}</p>, confirmLabel: label, danger: state.mode === "live", phrase });
    if (r !== null) await act(() => fn(phrase ? r : ""), ok);
  };
  const bar = "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm";
  return (
    <div className="space-y-2" role="region" aria-label="Alerts">
      {state.mode === "live" && <div className={cx(bar, "border-bad/50 bg-bad/10 font-semibold text-bad")}><span className="flex items-center gap-2"><span className="dot bg-bad" />Live account. Every order uses real money.</span></div>}
      {!stale && state.analysis_enabled && state.last_cycle.at && Date.now() - Date.parse(state.last_cycle.at) > Math.max(180, 3 * (state.cycle_seconds ?? 60)) * 1000 && (
        <div role="alert" className={cx(bar, "border-warn/50 bg-warn/10")}>
          <span><strong className="text-warn">The engine has not finished a scan since {ago(state.last_cycle.at, now)}.</strong> Scanning and trading run on the engine server, not in this browser tab, so switching tabs does not stop them. Check that the engine process is running (for example <code>pm2 status</code>).</span>
        </div>
      )}
      {stale && <div role="alert" className={cx(bar, "border-warn/50 bg-warn/10 text-warn")}>Cannot reach the trading engine{error ? ` (${error})` : ""}. Showing data from {ago(new Date(lastOk).toISOString(), now)}. Retrying automatically.</div>}
      {state.venue_error && <div className={cx(bar, "border-primary/40 bg-primary/10")}>{state.venue_error}</div>}
      {state.halted && (
        <div role="alert" className={cx(bar, "border-bad/50 bg-bad/10")}>
          <span><strong className="text-bad">Trading is halted.</strong> {state.halted}. Open trades keep their stop loss. You can still close positions.</span>
          <Button small onClick={() => run("Resume trading?", "Make sure the cause shown in the alert is fixed. The bot will start placing orders again if auto trading is on.", "Resume", engine.resume, "Trading resumed")}>Resume</Button>
        </div>
      )}
      {state.kill_switch && (
        <div role="alert" className={cx(bar, "border-bad/50 bg-bad/10")}>
          <span><strong className="text-bad">Safety limit reached.</strong> {state.kill_reason}. New trades are blocked.</span>
          <Button small onClick={() => run("Reset the safety limits?", "The current balance becomes the new starting point for the daily loss and drawdown limits. Only do this if the limit tripped by mistake, for example after you reset or topped up the account.", "Reset limits", engine.resetRisk, "Limits reset to the current balance")}>Reset limits</Button>
        </div>
      )}
    </div>
  );
}

function NavLink({ href, label, icon, path, count }: { href: string; label: string; icon: string; path: string; count?: number }) {
  const active = href === "/" ? path === "/" : path.startsWith(href);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} data-tour={`nav-${href}`}
      className={cx("group flex min-h-[40px] items-center gap-3 rounded-xl px-3 text-[13.5px] font-medium transition", active ? "bg-white/[0.08] text-white shadow-[inset_2px_0_0_rgb(var(--primary))]" : "text-white/60 hover:bg-white/[0.05] hover:text-white")}>
      <Icon name={icon} className={active ? "text-primary" : "text-white/50 group-hover:text-white/80"} />{label}
      {!!count && <span className="ml-auto rounded-full bg-primary/20 px-2 text-[11px] font-semibold text-primary">{count}</span>}
    </Link>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { state } = useEngine();
  return <TourProvider ready={!!state}><Frame>{children}</Frame></TourProvider>;
}

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const tour = useTour();
  const { state, stale, lastOk, act } = useEngine();
  const confirm = useConfirm();
  const now = useNow();
  const closeAll = async () => {
    const r = await confirm({ title: "Close ALL positions?", confirmLabel: "Close everything", danger: true,
      body: <><p>This closes every position the bot opened at market. Positions you opened yourself stay open.</p><p>Auto trading will be turned off.</p></> });
    if (r !== null) await act(() => engine.flatten(), "All positions closed. Auto trading is off.");
  };
  const mode = state ? MODE[state.mode] : null, a = state?.account;
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-ink">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-white/[0.06] bg-rail p-4 text-white md:flex" aria-label="Main">
        <Link href="/" className="mb-7 flex items-center gap-3 px-2 pt-1"><Logo /><span className="font-display text-[19px] font-semibold tracking-tight">Quorvane</span></Link>
        <nav className="flex-1 space-y-6">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/35">{g.group}</div>
              <div className="space-y-0.5">{g.items.map((n) => <NavLink key={n.href} {...n} path={path} count={n.href === "/signals" ? state?.signals.length : undefined} />)}</div>
            </div>
          ))}
        </nav>
        {state && a && (
          <div className="mb-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-white/45"><span>Equity</span><span className={cx("rounded-full border px-2 py-0.5 normal-case tracking-normal", mode!.tone)}>{mode!.label}</span></div>
            <div className="num mt-1 font-display text-xl font-semibold">{money(a.equity)} <span className="text-xs font-medium text-white/45">USDT</span></div>
            <div className={cx("num text-xs font-semibold", a.daily_pnl_pct >= 0 ? "text-good" : "text-bad")}>{signed(a.daily_pnl_pct, 2)}% today</div>
            <div className="mt-2 text-[11px] text-white/45">Strategy: {STRATEGY[state.strategy ?? "confluence"] ?? state.strategy}{state.billing_enabled && state.plan ? <> · <Link href="/settings?tab=plan" className="underline-offset-2 hover:text-white hover:underline">{state.plan.name} plan</Link></> : null}</div>
          </div>
        )}
        <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }} className="btn justify-start text-white/60 hover:bg-white/[0.06] hover:text-white"><Icon name="logout" />Sign out</button>
      </aside>

      <div className="md:pl-64">
        <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 md:px-6">
            <Link href="/" className="flex items-center gap-2 md:hidden"><Logo className="h-7 w-7" /><span className="font-display font-semibold">Quorvane</span></Link>
            <div className="flex items-center gap-2 text-[13px]" role="status" aria-live="polite">
              <span className={cx("dot", !state ? "bg-muted" : stale ? "bg-warn" : "live-dot bg-good")} aria-hidden />
              <span className="text-muted">{!state ? "Connecting…" : stale ? "Reconnecting" : `Engine online · ${ago(new Date(lastOk).toISOString(), now)}`}</span>
            </div>
            {state && mode && (
              <div className="hidden flex-wrap items-center gap-2 sm:flex" data-tour="mode">
                <span className={cx("chip font-semibold", mode.tone)}>{mode.long}</span>
                <span className={cx("chip", state.analysis_enabled && "border-good/40 text-good")}><span className={cx("dot", state.analysis_enabled ? "bg-good" : "bg-muted")} />Scanner {state.analysis_enabled ? "on" : "off"}</span>
                <span className={cx("chip", state.auto_trade_enabled && "border-good/40 text-good")}><Icon name="bolt" className="h-3.5 w-3.5" />Auto {state.auto_trade_enabled ? "on" : "off"}</span>
              </div>
            )}
            <div className="ml-auto flex items-center gap-2"><Button small variant="ghost" onClick={tour.start} data-tour="tour" aria-label="Replay the guided tour" title="Replay the guided tour"><Icon name="info" className="h-4 w-4" /><span className="hidden sm:inline">Tour</span></Button><Button small variant="danger" onClick={closeAll} data-tour="close-all" disabled={!state || state.positions.length === 0} title={state && state.positions.length === 0 ? "No open positions" : undefined}>Close all</Button></div>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1400px] space-y-5 px-4 pb-28 pt-6 md:px-6 md:pb-12">
          <Banners />
          {children}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-surface/95 backdrop-blur md:hidden" aria-label="Main">
        {FLAT.map((n) => {
          const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
          return <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} data-tour={`nav-${n.href}`} className={cx("flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium", active ? "text-primary" : "text-muted")}><Icon name={n.icon} />{n.label}</Link>;
        })}
      </nav>
    </div>
  );
}

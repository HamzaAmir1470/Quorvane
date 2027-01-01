"use client";
import Link from "next/link";
import useSWR from "swr";
import { ControlCenter } from "@/components/control-center";
import { Positions } from "@/components/positions";
import { useEngine } from "@/components/providers";
import { SignalCard } from "@/components/signals";
import { AreaChart, Card, Empty, Icon, Kpi, PageHeader, Skeleton } from "@/components/ui";
import { engine } from "@/lib/api";
import { money, pct, signed } from "@/lib/format";
import type { EngineState } from "@/lib/types";

function Steps() {
  const { state } = useEngine();
  if (!state || state.signals.length > 0 || state.analysis_enabled || state.positions.length > 0) return null;
  const steps = [["Start the scanner", "Use the switch in the control center. Quorvane scans the market on closed candles and lists every signal with its reason."], ["Check the evidence", "Each signal shows the setup, entry, stop loss and targets, and the backtest shows how the strategy has behaved."], ["Automate when ready", "Run Paper first, then the Binance testnet. Live trading stays locked until the server enables it and you confirm."]];
  return (
    <section className="card card-glow">
      <h2 className="mb-4 text-[15px] font-semibold">Get started in three steps</h2>
      <ol className="grid gap-3 md:grid-cols-3">{steps.map(([t, d], i) => <li key={t} className="rounded-xl border border-line/70 bg-surface2/50 p-4"><div className="mb-1.5 flex items-center gap-2.5 font-semibold"><span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs text-primary-ink">{i + 1}</span>{t}</div><p className="text-sm text-muted">{d}</p></li>)}</ol>
    </section>
  );
}

// Realized equity from the closed-trade journal, oldest first.
function curve(state: EngineState): [number, number][] {
  const rows = [...state.history.rows].reverse(), start = (state.account?.wallet ?? 0) - state.history.net_pnl;
  let eq = start; const first = rows[0], pts: [number, number][] = first ? [[Date.parse(first.opened), start]] : [];
  for (const r of rows) { eq += r.pnl; pts.push([Date.parse(r.closed), eq]); }
  return pts;
}

function StrategyCard() {
  const { state } = useEngine();
  const { data, error } = useSWR("backtest", engine.backtest, { revalidateOnFocus: false, shouldRetryOnError: false });
  const st = (state?.strategy && data?.strategies[state.strategy]) || data?.main, oos = st?.outOfSample;
  return (
    <Card title="Strategy evidence" subtitle={st ? `${st.name}, the active strategy` : "Backtest"} id="evidence" action={<Link href="/backtest" className="text-sm font-semibold text-primary hover:underline">Full report</Link>}>
      {!data && !error ? <Skeleton className="h-28" /> : !data || !oos ? <Empty title="No backtest on this server yet">Run <code className="rounded bg-surface2 px-1">npm run research</code> in the backend folder to test the strategies on Binance history.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[["Out-of-sample return", `${signed(oos.returnPct ?? 0)}%`, (oos.returnPct ?? 0) >= 0], ["Max drawdown", pct(oos.maxDrawdownPct ?? 0), null], ["Profit factor", oos.profitFactor?.toFixed(2) ?? "-", (oos.profitFactor ?? 0) >= 1], ["Trades", String(oos.trades), null]].map(([k, v, good]) => (
              <div key={String(k)} className="rounded-xl bg-surface2/60 p-3"><div className="label">{k}</div><div className={`num mt-1 font-display text-lg font-semibold ${good === true ? "text-good" : good === false ? "text-bad" : ""}`}>{v}</div></div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">{oos.from} to {oos.to}, after fees, slippage and funding. Deflated Sharpe {st?.deflatedSharpe ?? "-"}: near 0 means the edge is not proven. Past results do not guarantee future returns.</p>
        </>
      )}
    </Card>
  );
}

export default function Overview() {
  const { state } = useEngine();
  const a = state?.account, sc = state?.scorecard;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader eyebrow="Trade" title="Command center">Your account, open risk and the market at a glance.</PageHeader>
        {state && <div className="chip"><Icon name="shield" className="h-3.5 w-3.5 text-good" />Risk {state.risk_pct}% per trade · max {state.max_positions} positions · {state.max_total_risk_pct}% total</div>}
      </div>
      <Steps />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-tour="kpis">
        {!state || !a ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[104px] rounded-2xl" />) : (
          <>
            <Kpi label="Equity" value={money(a.equity)} sub={`USDT · ${a.source}`} />
            <Kpi label="Today" value={`${signed(a.daily_pnl_pct, 2)}%`} tone={a.daily_pnl_pct >= 0 ? "good" : "bad"} sub="since 00:00 UTC" />
            <Kpi label="Open PnL" value={signed(a.unrealized, 2)} tone={a.unrealized >= 0 ? "good" : "bad"} sub={`${state.positions.length} open`} />
            <Kpi label="Drawdown" value={pct(a.drawdown_pct, 2)} tone={a.drawdown_pct > 5 ? "warn" : undefined} sub="from the peak" />
            <Kpi label="Open risk" value={pct(a.open_risk_pct, 2)} sub={`of ${state.max_total_risk_pct}% allowed`} />
            <Kpi label="Win rate" value={sc?.win_rate != null ? pct(sc.win_rate * 100, 0) : "-"} sub={sc ? `${sc.resolved} trades · avg ${sc.avg_r ?? "-"}R` : ""} />
          </>
        )}
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Card title="Equity" subtitle="Realized balance after each closed trade" id="eq">
          {!state ? <Skeleton className="h-48" /> : <AreaChart points={curve(state)} height={200} label="Realized equity curve" tone={state.history.net_pnl >= 0 ? "good" : "bad"} />}
        </Card>
        <div data-tour="control" className="min-w-0"><ControlCenter /></div>
      </div>
      <Positions />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Card title="Latest signals" id="latest" action={<Link href="/signals" className="text-sm font-semibold text-primary hover:underline">View all</Link>}>
          {!state ? <Skeleton className="h-32" /> : state.signals.length === 0 ? <Empty title="No signals yet">{state.analysis_enabled ? `Scanning ${state.pairs} pairs. A signal appears only when every rule agrees on a closed candle.` : "Turn on the scanner to start."}</Empty> : <div className="space-y-3">{state.signals.slice(0, 3).map((s) => <SignalCard key={s.id} s={s} />)}</div>}
        </Card>
        <StrategyCard />
      </div>
    </>
  );
}

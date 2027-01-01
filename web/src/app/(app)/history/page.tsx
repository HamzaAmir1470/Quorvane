"use client";
import { useConfirm, useEngine } from "@/components/providers";
import { AreaChart, Badge, Button, Card, cx, Direction, Empty, Kpi, PageHeader, Skeleton, Stat } from "@/components/ui";
import { dateTime, money, price, signed } from "@/lib/format";

export default function History() {
  const { state, act } = useEngine();
  const confirm = useConfirm();
  async function clear(what: "trades" | "signals") {
    if (!(await confirm({ title: `Delete ${what} history?`, body: <p>This cannot be undone. Open positions and your balance stay as they are.</p>, confirmLabel: "Delete", danger: true }))) return;
    await act(async () => {
      const r = await fetch("/api/engine/history/clear", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: JSON.stringify({ what }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail ?? "Could not delete the history.");
      return d;
    }, `Deleted ${what} history`);
  }
  const h = state?.history, sc = state?.scorecard;
  return (
    <>
      <PageHeader eyebrow="Analyze" title="Trade journal" actions={<div className="flex flex-wrap gap-2"><Button small variant="ghost" onClick={() => void clear("signals")}>Delete signal history</Button><Button small variant="ghost" onClick={() => void clear("trades")}>Delete trade history</Button></div>}>Finished trades on the {state?.mode === "demo" ? "testnet" : state?.mode ?? "current"} account, and how each setup has performed.</PageHeader>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {!h ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[104px] rounded-2xl" />) : (
          <>
            <Kpi label="Net result" value={`${signed(h.net_pnl)}`} tone={h.net_pnl >= 0 ? "good" : "bad"} sub="USDT, after fees" />
            <Kpi label="Win rate" value={h.win_rate == null ? "-" : `${Math.round(h.win_rate * 100)}%`} sub={`${h.count} closed trades`} />
            <Kpi label="Average per trade" value={h.count ? signed(h.net_pnl / h.count) : "-"} sub={`USDT · ${sc?.avg_r != null ? `${sc.avg_r >= 0 ? "+" : ""}${sc.avg_r}R` : "-"}`} />
            <Kpi label="Fees paid" value={money(h.fees)} sub="USDT" />
          </>
        )}
      </div>
      {h && h.count > 1 && (
        <Card title="Realized equity" subtitle="Balance after each closed trade, oldest on the left">
          <AreaChart label="Realized equity after each closed trade" height={180} tone={h.net_pnl >= 0 ? "good" : "bad"} points={(() => { const rows = [...h.rows].reverse(); let eq = (state?.account?.wallet ?? 0) - h.net_pnl; return rows.map((r) => [Date.parse(r.closed), (eq += r.pnl)] as [number, number]); })()} />
        </Card>
      )}
      <Card title="Closed trades" subtitle="Newest first" id="trades">
        {!h ? <Skeleton className="h-40" /> : h.count === 0 ? <Empty title="No closed trades yet">Trades appear here when they hit their stop loss or take profit, or when you close them.</Empty> : (
          <div className="-mx-2 max-h-[60vh] overflow-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Closed trades, newest first</caption>
              <thead className="sticky top-0 bg-surface"><tr><th className="th">Closed</th><th className="th">Pair</th><th className="th">Side</th><th className="th text-right">Entry</th><th className="th text-right">Exit</th><th className="th text-right">Net PnL</th><th className="th text-right">Result</th><th className="th">How it ended</th><th className="th">Setup</th></tr></thead>
              <tbody className="divide-y divide-line/60">
                {h.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="td text-muted">{dateTime(r.closed)}</td><td className="td font-semibold">{r.symbol}</td><td className="td"><Direction side={r.side} /></td>
                    <td className="td num text-right">{price(r.entry)}</td><td className="td num text-right">{price(r.exit)}</td>
                    <td className={cx("td num text-right font-semibold", r.pnl >= 0 ? "text-good" : "text-bad")}>{signed(r.pnl)}</td>
                    <td className={cx("td num text-right", (r.r ?? 0) >= 0 ? "text-good" : "text-bad")}>{r.r == null ? "-" : `${r.r >= 0 ? "+" : ""}${r.r.toFixed(2)}R`}</td>
                    <td className="td"><span className="chip">{r.reason}</span></td><td className="td min-w-[10rem] whitespace-normal text-muted">{r.setup.replace(/_/g, " ").toLowerCase()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title="Setup scorecard" subtitle="Closed trades grouped by setup. A win made money after fees." id="score">
        {!sc ? <Skeleton className="h-24" /> : sc.resolved === 0 ? <Empty title="No finished signals yet">{sc.pending} waiting for their first target or stop.</Empty> : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Finished" value={sc.resolved} sub={`${sc.pending} waiting`} /><Stat label="Win rate" value={`${Math.round((sc.win_rate ?? 0) * 100)}%`} />
              <Stat label="Average" value={`${(sc.avg_r ?? 0) >= 0 ? "+" : ""}${sc.avg_r}R`} tone={(sc.avg_r ?? 0) >= 0 ? "good" : "bad"} /><Stat label="Total" value={`${sc.total_r >= 0 ? "+" : ""}${sc.total_r}R`} tone={sc.total_r >= 0 ? "good" : "bad"} />
            </div>
            {!sc.enough_data && <p className="mb-3 rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">Fewer than 30 finished signals. Treat these numbers as noise for now.</p>}
            <table className="w-full text-sm"><caption className="sr-only">Results by setup</caption>
              <thead><tr><th className="th">Setup</th><th className="th text-right">Signals</th><th className="th text-right">Win rate</th><th className="th text-right">Average</th><th className="th" /></tr></thead>
              <tbody className="divide-y divide-line">{sc.by_setup.map((r) => <tr key={r.setup}><td className="td whitespace-normal">{r.setup}</td><td className="td num text-right">{r.n}</td><td className="td num text-right">{Math.round(r.win_rate * 100)}%</td><td className={`td num text-right font-semibold ${r.avg_r >= 0 ? "text-good" : "text-bad"}`}>{r.avg_r >= 0 ? "+" : ""}{r.avg_r}R</td><td className="td">{state?.paused[r.setup] && <Badge tone="warn">Paused</Badge>}</td></tr>)}</tbody>
            </table>
          </>
        )}
      </Card>
      <Card title="Traded signals from earlier days" subtitle="Signals move here the day after they trade">
        {!state?.past_signals?.length ? <Empty title="Nothing yet">Traded signals move here the next day.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr>{["Date", "Pair", "Side", "Setup", "Entry", "Stop", "Target", "Result"].map((t) => <th key={t} className="th">{t}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{state.past_signals.map((s) => <tr key={s.id}><td className="td">{new Date(s.ts).toLocaleDateString()}</td><td className="td">{s.symbol}.P</td><td className="td">{s.direction}</td><td className="td">{s.setup}</td><td className="td num">{+s.entry.toPrecision(6)}</td><td className="td num">{+s.stop.toPrecision(6)}</td><td className="td num">{+s.tp2.toPrecision(6)}</td><td className="td">{s.outcome}</td></tr>)}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}

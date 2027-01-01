"use client";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { AreaChart, Card, cx, Empty, Kpi, PageHeader, Segmented, Skeleton } from "@/components/ui";
import { ApiError, engine } from "@/lib/api";
import { dateTime, money, price } from "@/lib/format";
import type { BtGroup, BtStats, BtStrategy } from "@/lib/types";

const f = (x: number | null | undefined, d = 2, unit = "") => (x == null || !Number.isFinite(x) ? "-" : `${x.toFixed(d)}${unit}`);
const sgn = (x: number | null | undefined, d = 2) => (x == null ? "-" : `${x >= 0 ? "+" : ""}${x.toFixed(d)}%`);
const tone = (x: number | null | undefined) => (x == null ? "" : x > 0 ? "text-good" : x < 0 ? "text-bad" : "");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function StatsTable({ rows }: { rows: [string, Partial<BtStats> | null, string?][] }) {
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr>{["", "Return", "Max DD", "Sharpe", "Profit factor", "Win rate", "Avg R", "Trades"].map((h) => <th key={h} className={cx("th", h && "text-right")}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line/60">
          {rows.map(([name, s, note]) => (
            <tr key={name}>
              <td className="td"><div className="font-semibold">{name}</div>{note && <div className="text-xs text-muted">{note}</div>}</td>
              <td className={cx("td num text-right font-semibold", tone(s?.returnPct))}>{sgn(s?.returnPct)}</td>
              <td className="td num text-right">{f(s?.maxDrawdownPct, 1, "%")}</td>
              <td className={cx("td num text-right", tone(s?.sharpe))}>{f(s?.sharpe)}</td>
              <td className={cx("td num text-right", s?.profitFactor != null && (s.profitFactor >= 1 ? "text-good" : "text-bad"))}>{f(s?.profitFactor)}</td>
              <td className="td num text-right">{f(s?.winRatePct, 1, "%")}</td>
              <td className={cx("td num text-right", tone(s?.avgR))}>{f(s?.avgR, 3)}</td>
              <td className="td num text-right">{s?.trades ?? "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function GroupTable({ title, groups }: { title: string; groups: Record<string, BtGroup> }) {
  return (
    <Card title={title}>
      <table className="w-full text-sm">
        <thead><tr>{["", "Trades", "Win", "PF", "Total R"].map((h) => <th key={h} className={cx("th", h && "text-right")}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line/60">{Object.entries(groups).map(([k, g]) => (
          <tr key={k}><td className="td font-medium">{k.replace(/^TP_/, "").replace(/_/g, " ").toLowerCase()}</td><td className="td num text-right">{g.trades}</td><td className="td num text-right">{f(g.winRatePct, 0, "%")}</td><td className="td num text-right">{f(g.profitFactor)}</td><td className={cx("td num text-right font-semibold", tone(g.totalR))}>{f(g.totalR, 1)}</td></tr>
        ))}</tbody>
      </table>
    </Card>
  );
}
function Monthly({ months }: { months: Record<string, number> }) {
  const years = [...new Set(Object.keys(months).map((m) => m.slice(0, 4)))];
  const max = Math.max(1, ...Object.values(months).map(Math.abs));
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full text-xs">
        <thead><tr><th className="th">Year</th>{MONTHS.map((m) => <th key={m} className="th text-center">{m}</th>)}</tr></thead>
        <tbody>{years.map((y) => (
          <tr key={y}><td className="td font-semibold">{y}</td>{MONTHS.map((_, i) => {
            const v = months[`${y}-${String(i + 1).padStart(2, "0")}`];
            const a = v == null ? 0 : Math.min(1, Math.abs(v) / max) * 0.55 + 0.08;
            return <td key={i} className="px-0.5 py-0.5"><div className="num rounded-md px-1 py-2 text-center font-semibold" style={{ background: v == null ? "transparent" : `rgb(var(--${v >= 0 ? "good" : "bad"}) / ${a})` }}>{v == null ? "" : `${v > 0 ? "+" : ""}${v.toFixed(1)}`}</div></td>;
          })}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function Backtest() {
  const { data, error, isLoading } = useSWR("backtest", engine.backtest, { revalidateOnFocus: false, shouldRetryOnError: false });
  const [chosen, setPick] = useState<string | null>(null);
  const options = useMemo(() => Object.entries(data?.strategies ?? {}).map(([value, v]) => ({ value, label: v.name.replace(/ \(.*\)$/, "").replace("Original ", "Original: ") })), [data]);
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-10 w-64" /><div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-64" /></div>;
  if (error || !data) return (
    <>
      <PageHeader eyebrow="Analyze" title="Backtest" />
      <Card><Empty title={error instanceof ApiError && error.status === 404 ? "No backtest has been run on this server yet" : "The backtest could not be loaded"}>
        In the backend folder run <code className="rounded bg-surface2 px-1">npm run history</code> to download Binance futures history, then <code className="rounded bg-surface2 px-1">npm run research</code>. The report appears here.
      </Empty></Card>
    </>
  );
  const pick = chosen ?? data.primary, s: BtStrategy = data.strategies[pick] ?? data.main, o = s.outOfSample, wf = data.walkForward[pick];
  const family = s.name.startsWith("Trend Swing") ? "Trend Swing (4h)" : s.name.startsWith("Trend Pro") ? "Trend Pro (1h)" : null;
  const start = Number(data.assumptions.equity ?? 10000);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader eyebrow="Analyze" title="Backtest" actions={options.length > 1 ? <Segmented label="Strategy" value={pick} options={options} onChange={setPick} /> : undefined}>{data.symbols.join(", ")} · {data.period.from} to {data.period.to} · run {dateTime(data.generated)}</PageHeader>
      </div>
      <div className="rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">
        Backtests are simulations on past prices. They include fees, slippage and funding but cannot capture every live condition, and they do not guarantee future results. No strategy wins every trade.
      </div>

      <div>
        <div className="label mb-2">{s.name} · out of sample ({o.from} to {o.to}), the period the rules were not tuned on</div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label="Return" value={sgn(o.returnPct)} tone={(o.returnPct ?? 0) >= 0 ? "good" : "bad"} sub={`CAGR ${sgn(o.cagrPct, 1)}`} />
          <Kpi label="Max drawdown" value={f(o.maxDrawdownPct, 1, "%")} tone={(o.maxDrawdownPct ?? 0) > 15 ? "warn" : undefined} sub={`longest ${f(o.longestDrawdownDays, 0)} days`} />
          <Kpi label="Sharpe" value={f(o.sharpe)} sub={`Sortino ${f(o.sortino)} · deflated ${f(s.deflatedSharpe)}`} hint="Deflated Sharpe near 1 means the edge likely survives the number of variants tried; 0.5 or lower is weak." />
          <Kpi label="Profit factor" value={f(o.profitFactor)} tone={(o.profitFactor ?? 0) >= 1 ? "good" : "bad"} sub={`${o.trades} trades · ${f(o.winRatePct, 1, "%")} win`} />
        </div>
      </div>

      <Card title="Equity curve" subtitle={`Whole period, from ${money(start, 0)} USDT at ${data.assumptions.riskPct}% risk per trade. Dashed: starting balance.`}>
        <AreaChart points={s.curve} baseline={start} height={240} label={`${s.name} equity curve`} tone={(s.full.returnPct ?? 0) >= 0 ? "good" : "bad"} />
        <div className="mt-3 flex flex-wrap gap-2 text-xs">{[["Full period", s.full], ["In sample", s.inSample], ["Out of sample", s.outOfSample]].map(([k, v]) => { const x = v as BtStats; return <span key={k as string} className="chip"><strong className="text-ink">{k as string}</strong>{sgn(x.returnPct)} · DD {f(x.maxDrawdownPct, 1, "%")} · {x.trades} trades</span>; })}</div>
      </Card>

      <Card title="Honest comparison" subtitle="Same data, costs and risk limits for every row.">
        <StatsTable rows={[
          ...Object.values(data.strategies).flatMap((v) => [[`${v.name}, full period`, v.full], [`${v.name}, out of sample`, v.outOfSample, `from ${data.period.splitAt}`]] as [string, BtStats, string?][]),
          ...Object.values(data.walkForward).map((w) => [`${w.name}, walk-forward`, { returnPct: w.returnPct, maxDrawdownPct: w.maxDrawdownPct, sharpe: w.sharpe }, "settings re-picked every 90 days on the prior 180"] as [string, Partial<BtStats>, string]),
          ...(data.benchmark ? [[data.benchmark.name, { returnPct: data.benchmark.returnPct, maxDrawdownPct: data.benchmark.maxDrawdownPct }, "no leverage, for reference"] as [string, Partial<BtStats>, string]] : []),
        ]} />
        <p className="mt-2 text-xs text-muted">{data.variantsTried} variants were tested in total. The deflated Sharpe on each strategy accounts for that: values near 0 mean the result is not statistically distinguishable from luck.</p>
        {data.notes.map((n) => <p key={n} className="mt-2 text-xs text-muted">{n}</p>)}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Robustness: nearby settings" subtitle={family ? `${family} with its settings nudged, whole period. If only one setting works, it is probably luck.` : "Only the trend strategies were tested with nearby settings."}>
          {family ? <StatsTable rows={Object.entries(data.variants).filter(([, v]) => v.family === family).map(([k, v]) => [k + (v.isDefault ? " (default)" : ""), v.full] as [string, BtStats])} /> : <Empty title="No settings grid for this strategy" />}
        </Card>
        <Card title="Stress tests" subtitle="The default settings under harsher assumptions, whole period.">
          <StatsTable rows={Object.entries(data.stress).filter(([k]) => !family || k.startsWith(family)).map(([k, v]) => [k.replace(`${family}: `, ""), v] as [string, BtStats])} />
          {s.monteCarlo && <p className="mt-3 text-sm text-muted">Reshuffling the order of the same trades 2,000 times: median drawdown {f(s.monteCarlo.medianDrawdownPct, 1, "%")}, 1 in 20 runs deeper than {f(s.monteCarlo.p95DrawdownPct, 1, "%")}, 1 in 100 deeper than {f(s.monteCarlo.p99DrawdownPct, 1, "%")}.</p>}
        </Card>
      </div>

      {wf && <Card title={`Walk-forward: ${sgn(wf.returnPct)}`} subtitle="Each test window is traded with the settings that scored best on the 180 days before it.">
        <div className="-mx-2 overflow-x-auto"><table className="w-full text-sm">
          <thead><tr>{["Trained on", "Tested on", "Settings picked", "Return", "Max DD", "Trades"].map((h, i) => <th key={h} className={cx("th", i > 2 && "text-right")}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line/60">{wf.folds.map((x) => <tr key={x.test[0]}><td className="td">{x.train[0]} to {x.train[1]}</td><td className="td">{x.test[0]} to {x.test[1]}</td><td className="td text-muted">{x.picked}</td><td className={cx("td num text-right font-semibold", tone(x.testReturnPct))}>{sgn(x.testReturnPct)}</td><td className="td num text-right">{f(x.testMaxDrawdownPct, 1, "%")}</td><td className="td num text-right">{x.testTrades}</td></tr>)}</tbody>
        </table></div>
      </Card>}

      <Card title="Monthly returns" subtitle={s.name}><Monthly months={s.monthly} /></Card>

      <div className="grid gap-5 lg:grid-cols-3">
        <GroupTable title="By pair" groups={s.bySymbol} />
        <GroupTable title="By side and setup" groups={{ ...s.bySide, ...s.bySetup }} />
        <GroupTable title="How trades ended" groups={s.byExit} />
      </div>

      <Card title="Latest simulated trades" subtitle="The last 40 trades of the test.">
        <div className="-mx-2 overflow-x-auto"><table className="w-full text-sm">
          <thead><tr>{["Opened", "Pair", "Side", "Setup", "Entry", "Exit", "Ended by", "Hours", "R", "PnL"].map((h, i) => <th key={h} className={cx("th", i > 3 && "text-right")}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line/60">{[...s.recentTrades].reverse().map((t) => (
            <tr key={`${t.symbol}${t.opened}`}><td className="td">{dateTime(new Date(t.opened).toISOString())}</td><td className="td font-semibold">{t.symbol}</td><td className={cx("td font-semibold", t.side === "LONG" ? "text-good" : "text-bad")}>{t.side === "LONG" ? "Long" : "Short"}</td><td className="td text-muted">{t.setup.replace(/^TP_/, "").toLowerCase()}</td>
              <td className="td num text-right">{price(t.entry)}</td><td className="td num text-right">{price(t.exit)}</td><td className="td text-right">{t.reason}</td><td className="td num text-right">{t.hours.toFixed(0)}</td><td className={cx("td num text-right font-semibold", tone(t.r))}>{t.r.toFixed(2)}</td><td className={cx("td num text-right", tone(t.pnl))}>{t.pnl.toFixed(2)}</td></tr>
          ))}</tbody>
        </table></div>
      </Card>

      <Card title="Assumptions">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">{Object.entries(data.assumptions).map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-line/50 py-1.5"><dt className="text-muted">{k}</dt><dd className="num text-right font-medium">{v == null ? "off" : typeof v === "number" && v < 0.01 ? `${(v * 100).toFixed(2)}%` : String(v)}</dd></div>)}</dl>
        {Object.keys(s.skipped).length > 0 && <p className="mt-3 text-xs text-muted">Signals not taken because of the risk limits: {Object.entries(s.skipped).map(([k, n]) => `${k} (${n})`).join(", ")}.</p>}
      </Card>
    </>
  );
}

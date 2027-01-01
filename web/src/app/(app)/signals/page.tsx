"use client";
import { useMemo, useState } from "react";
import { useEngine } from "@/components/providers";
import { Positions } from "@/components/positions";
import { SignalCard } from "@/components/signals";
import Link from "next/link";
import { Card, cx, Direction, Empty, PageHeader, Segmented, Skeleton } from "@/components/ui";
import { dateTime, signed } from "@/lib/format";

const SIDES = [["all", "All"], ["LONG", "Long"], ["SHORT", "Short"]] as const;
const isTraded = (action: string) => / trade$/.test(action);

export default function Signals() {
  const { state } = useEngine();
  const [all, setAll] = useState(false), [side, setSide] = useState<string>("all"), [q, setQ] = useState("");
  const rows = useMemo(() => [...(state?.signals ?? []), ...(state?.past_signals ?? [])].filter((s) => (all || isTraded(s.action)) && (side === "all" || s.direction === side) && (!q || s.symbol.includes(q.trim().toUpperCase().replace(/\.P$/, "")) || s.setup.toLowerCase().includes(q.trim().toLowerCase()))), [state, all, side, q]);
  const closed = state?.history.rows.slice(0, 20) ?? [];
  return (
    <>
      <PageHeader eyebrow="Trade" title="Signals">What is being traded now, recent results, and the signals behind them.</PageHeader>
      <DailyAllowance used={state?.signals_used_today ?? 0} limit={state?.billing_enabled && state.plan ? state.plan.features.signalsPerDay : null} plan={state?.plan?.name} />
      {state && !state.auto_trade_enabled && <p role="status" className="rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm font-medium text-warn">Auto-trade is off, so signals are not executed. Turn it on from the Command page.</p>}
      <Positions />
      <Card title="Recent results" subtitle="The last 20 closed trades">
        {closed.length === 0 ? <Empty title="No closed trades yet">Results appear when a trade closes.</Empty> : (
          <div className="max-h-72 overflow-auto"><table className="w-full text-sm">
            <thead><tr>{["Closed", "Pair", "Side", "Setup", "Net PnL", "Ended by"].map((t) => <th key={t} className="th">{t}</th>)}</tr></thead>
            <tbody className="divide-y divide-line/60">{closed.map((r) => <tr key={r.id}><td className="td text-muted">{dateTime(r.closed)}</td><td className="td font-semibold">{r.symbol}</td><td className="td"><Direction side={r.side} /></td><td className="td">{r.setup}</td><td className={cx("td num font-semibold", r.pnl >= 0 ? "text-good" : "text-bad")}>{signed(r.pnl)}</td><td className="td">{r.reason}</td></tr>)}</tbody>
          </table></div>
        )}
      </Card>
      <Card title="Signal feed" subtitle="Every signal says why it was or was not traded">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented label="Direction" value={side} options={SIDES.map(([value, label]) => ({ value, label }))} onChange={setSide} />
          <input aria-label="Search pair or pattern" className="input !min-h-[36px] max-w-xs flex-1" placeholder="Search pair or pattern" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn btn-secondary btn-sm ml-auto" aria-pressed={all} onClick={() => setAll(!all)}>{all ? "Show traded only" : "View all signals"}</button>
          <span className="text-sm text-muted" aria-live="polite">{rows.length} shown</span>
        </div>
        <div className="mt-4">{!state ? <Skeleton className="h-48" /> : rows.length === 0 ? <Empty title={all ? "No signals yet" : "No traded signals yet"}>{all ? "Turn on the scanner in the Command center." : "Use View all signals to see the ones not traded."}</Empty> : <div className="space-y-3">{rows.slice(0, 40).map((s) => <SignalCard key={s.id} s={s} />)}</div>}</div>
      </Card>
    </>
  );
}

/** The plan's daily signal allowance. Hidden when the plan has no limit or billing is off. */
function DailyAllowance({ used, limit, plan }: { used: number; limit: number | null; plan?: string }) {
  if (limit === 0) return <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warn/50 bg-warn/10 px-4 py-3 text-sm" role="status"><span>You do not have a plan, so the engine makes no new signals. Open trades are still managed.</span><Link href="/settings?tab=plan" className="ml-auto font-semibold text-primary">Choose a plan</Link></div>;
  if (!limit) return null;
  const full = used >= limit;
  return (
    <div className={cx("flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm", full ? "border-warn/50 bg-warn/10" : "border-line bg-surface")} role="status">
      <span className="num font-semibold">{Math.min(used, limit)} of {limit} signals today</span>
      <span className="h-1.5 w-32 overflow-hidden rounded-full bg-surface2" aria-hidden><span className={cx("block h-full rounded-full", full ? "bg-warn" : "bg-primary")} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></span>
      <span className="text-muted">{full ? `Your ${plan ?? ""} plan's daily signals are used up. New signals resume tomorrow, and open trades are still managed.` : `Your ${plan ?? ""} plan includes ${limit} new signals a day, strongest first.`}</span>
      {full && <Link href="/settings?tab=plan" className="ml-auto font-semibold text-primary">See plans</Link>}
    </div>
  );
}

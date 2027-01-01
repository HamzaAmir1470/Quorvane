"use client";
import { useMemo, useState } from "react";
import { useEngine } from "@/components/providers";
import { Card, cx, Direction, Empty, Kpi, PageHeader, Segmented, Skeleton } from "@/components/ui";
import { ago, price } from "@/lib/format";
import { useNow } from "@/lib/hooks";

const REGIME: Record<string, { label: string; tone: string }> = {
  TRENDING_UP: { label: "▲ Uptrend", tone: "border-good/40 bg-good/10 text-good" },
  TRENDING_DOWN: { label: "▼ Downtrend", tone: "border-bad/40 bg-bad/10 text-bad" },
  RANGING: { label: "↔ Sideways", tone: "border-line text-muted" },
  HIGH_VOL_NEWS_SHOCK: { label: "Volatile, no entries", tone: "border-warn/40 bg-warn/10 text-warn" },
};
type Trend = "" | "TRENDING_UP" | "RANGING" | "TRENDING_DOWN";

export default function Market() {
  const { state } = useEngine();
  const now = useNow();
  const [trend, setTrend] = useState<Trend>("");
  const [q, setQ] = useState(""), [only, setOnly] = useState(false);
  const watch = useMemo(() => state?.watch ?? [], [state]);
  const rows = useMemo(() => watch.filter((w) => (!only || w.direction !== "FLAT") && (!trend || w.regime === trend) && (!q || w.symbol.includes(q.trim().toUpperCase().replace(/\.P$/, "")))), [watch, q, only, trend]);
  const count = (r: string) => watch.filter((w) => w.regime === r).length, sig = watch.filter((w) => w.direction !== "FLAT").length;
  const btc = state?.btc_bias == null ? "-" : state.btc_bias > 0.15 ? "Up" : state.btc_bias < -0.15 ? "Down" : "Sideways";
  return (
    <>
      <PageHeader eyebrow="Trade" title="Market pulse">Every pair the scanner watches, its trend and why it does or does not have a signal right now.</PageHeader>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {!state ? Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[104px] rounded-2xl" />) : (
          <>
            <Kpi label="Pairs analysed" value={`${watch.length}`} sub={`of ${state.pairs} in the scan`} />
            <Kpi label="With a signal" value={`${sig}`} tone={sig ? "good" : undefined} sub="on the latest closed candle" />
            <Kpi label="Uptrend" value={`${count("TRENDING_UP")}`} sub="pairs" />
            <Kpi label="Downtrend" value={`${count("TRENDING_DOWN")}`} sub="pairs" />
            <Kpi label="Bitcoin trend" value={btc} tone={btc === "Up" ? "good" : btc === "Down" ? "bad" : undefined} sub="filters altcoin trades" />
          </>
        )}
      </div>
      <Card title="Pairs" subtitle={state?.scan.seconds != null ? `Last pass took ${state.scan.seconds}s` : undefined}
        action={<Segmented label="Trend" value={trend} onChange={setTrend} options={[{ value: "", label: "All" }, { value: "TRENDING_UP", label: "Up" }, { value: "RANGING", label: "Sideways" }, { value: "TRENDING_DOWN", label: "Down" }]} />}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input aria-label="Search pairs" className="input max-w-xs" placeholder="Search pairs, for example BTC" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="flex min-h-[42px] items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-5 w-5 accent-[rgb(var(--primary))]" checked={only} onChange={(e) => setOnly(e.target.checked)} />Signals only</label>
          <span className="ml-auto text-sm text-muted" aria-live="polite">{rows.length} shown</span>
        </div>
        {!state ? <Skeleton className="h-64" /> : rows.length === 0 ? <Empty title="Nothing to show">{state.analysis_enabled ? "The first pass downloads every chart and can take a minute." : "Turn on the scanner in the Command center."}</Empty> : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((w) => {
              const r = REGIME[w.regime] ?? { label: w.regime, tone: "border-line text-muted" };
              return (
                <li key={w.symbol} className={cx("rounded-2xl border bg-surface2/40 p-4 transition hover:border-primary/50", w.direction !== "FLAT" ? "border-primary/40" : "border-line/70")}>
                  <div className="flex items-start justify-between gap-2">
                    <div><div className="font-display text-[15px] font-semibold">{w.symbol.replace(/USDT$/, "")}<span className="text-muted">/USDT</span></div><div className="text-xs text-muted">#{w.rank} by confidence</div></div>
                    <span className={cx("chip", r.tone)}>{r.label}</span>
                  </div>
                  <div className="mt-3 flex items-end justify-between">
                    <div><div className="num font-display text-xl font-semibold">{price(w.price)}</div><div className="text-xs text-muted">{w.price_at ? ago(w.price_at, now) : "last scan"}</div></div>
                    <div className="text-right text-sm"><Direction side={w.direction} />{w.direction !== "FLAT" && <div className="num text-xs text-muted">{Math.round(w.confidence * 100)}% confidence</div>}</div>
                  </div>
                  <p className="mt-3 border-t border-line/60 pt-3 text-[13px] text-muted">{w.setup ? <strong className="text-ink">{w.setup}. </strong> : null}{w.note}</p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

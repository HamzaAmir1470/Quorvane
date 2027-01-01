import perf from "@/data/performance.json";

/**
 * Landing page backtest section. Every number comes from web/src/data/performance.json, which
 * backend/scripts/performance-json.mjs builds from the research backtest report. Losses and drawdown are shown with gains.
 */
type Point = [number, number, number | null];
const curve = perf.curve as Point[];
const S = perf.strategy, B = perf.benchmark;
const fmtDate = (d: string | number) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const pct = (v: number | null | undefined, digits = 1) => (v == null ? "n/a" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}%`);
const STRAT = "#a99cff", BTC = "#f2a93b";

function EquityChart() {
  const W = 800, H = 340, L = 50, R = 156, T = 16, Bm = 36;
  const t0 = curve[0]![0], t1 = curve.at(-1)![0];
  const vals = curve.flatMap((p) => [p[1], p[2] ?? p[1]]);
  const lo = Math.floor(Math.min(...vals) / 2000) * 2000, hi = Math.ceil(Math.max(...vals) / 2000) * 2000;
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R), y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - Bm);
  const line = (i: 1 | 2) => curve.filter((p) => p[i] != null).map((p, k) => `${k ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[i] as number).toFixed(1)}`).join("");
  const ticks = Array.from({ length: (hi - lo) / 2000 + 1 }, (_, i) => lo + i * 2000);
  const quarters: number[] = [];
  for (let d = new Date(t0); d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + 1)) if (d.getUTCMonth() % 3 === 0) quarters.push(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const end = curve.at(-1)!;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-labelledby="eq-title eq-desc">
      <title id="eq-title">Hypothetical growth of 10,000 USDT</title>
      <desc id="eq-desc">{`From ${fmtDate(perf.period.from)} to ${fmtDate(perf.period.to)}, the Trend Swing backtest went from 10,000 to ${Math.round(end[1]).toLocaleString("en-US")} USDT (${pct(S.returnPct)}) with a largest drop of ${S.maxDrawdownPct}%. Holding Bitcoin went to ${Math.round(end[2] ?? 0).toLocaleString("en-US")} (${pct(B?.returnPct)}).`}</desc>
      {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="white" strokeOpacity={v === 10000 ? 0.35 : 0.08} strokeDasharray={v === 10000 ? "4 4" : undefined} /><text x={L - 10} y={y(v) + 4} textAnchor="end" fontSize="14" fill="white" fillOpacity="0.5">{(v / 1000).toFixed(0)}k</text></g>)}
      {quarters.map((q) => <text key={q} x={x(q)} y={H - 10} textAnchor="middle" fontSize="14" fill="white" fillOpacity="0.5">{new Date(q).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })}</text>)}
      <path d={line(2)} fill="none" stroke={BTC} strokeWidth="1.75" strokeOpacity="0.9" />
      <path d={`${line(1)}L${x(t1)},${y(lo)}L${x(t0)},${y(lo)}Z`} fill={STRAT} fillOpacity="0.08" />
      <path d={line(1)} fill="none" stroke={STRAT} strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx={x(end[0])} cy={y(end[1])} r="4" fill={STRAT} />
      <text x={x(end[0]) + 10} y={y(end[1]) + 4} fontSize="15" fontWeight="600" fill={STRAT}>Trend Swing {pct(S.returnPct)}</text>
      {end[2] != null && <><circle cx={x(end[0])} cy={y(end[2])} r="4" fill={BTC} /><text x={x(end[0]) + 10} y={y(end[2]) + 4} fontSize="15" fontWeight="600" fill={BTC}>Hold BTC {pct(B?.returnPct)}</text></>}
    </svg>
  );
}

function MonthlyBars() {
  const rows = perf.monthly as [string, number][];
  const max = Math.max(...rows.map(([, v]) => Math.abs(v)), 1), W = 800, H = 180, mid = 90, bw = (W - 20) / rows.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Monthly returns: ${rows.filter(([, v]) => v > 0).length} months up and ${rows.filter(([, v]) => v < 0).length} months down. Best ${pct(Math.max(...rows.map(([, v]) => v)))}, worst ${pct(Math.min(...rows.map(([, v]) => v)))}.`}>
      <line x1="10" x2={W - 10} y1={mid} y2={mid} stroke="white" strokeOpacity="0.2" />
      {rows.map(([m, v], i) => {
        const h = (Math.abs(v) / max) * (mid - 22), xx = 10 + i * bw + bw * 0.15;
        return <g key={m}><rect x={xx} y={v >= 0 ? mid - h : mid} width={bw * 0.7} height={Math.max(h, 1)} rx="2" fill={v >= 0 ? "#20c98f" : "#f64669"} fillOpacity="0.85"><title>{`${m}: ${pct(v)}`}</title></rect>
          {(i % 3 === 0) && <text x={xx + bw * 0.35} y={H - 4} textAnchor="middle" fontSize="13" fill="white" fillOpacity="0.5">{new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })}</text>}</g>;
      })}
    </svg>
  );
}

export function Performance() {
  const kpis: [string, string, string, string?][] = [
    ["Trend Swing return", pct(S.returnPct), `${fmtDate(perf.period.from)} to ${fmtDate(perf.period.to)}`, "text-[#a99cff]"],
    ["Largest drop", `−${S.maxDrawdownPct}%`, "from a peak, along the way", "text-[#f64669]"],
    ["Holding Bitcoin", pct(B?.returnPct), `largest drop −${B?.maxDrawdownPct}%`, "text-[#f2a93b]"],
    ["Trades", String(S.trades), `${S.winRatePct}% winners, profit factor ${S.profitFactor}`],
  ];
  return (
    <section id="results" className="border-y border-white/[0.06] bg-white/[0.02]" aria-labelledby="results-title">
      <div className="mx-auto max-w-6xl px-4 py-16">
        <p className="text-sm font-semibold uppercase tracking-widest text-[#a99cff]">Hypothetical backtest results</p>
        <h2 id="results-title" className="mt-2 text-3xl font-semibold sm:text-4xl">Tested on {Math.round((Date.parse(perf.period.to) - Date.parse(perf.period.from)) / (30.4 * 864e5))} months of history, losses included</h2>
        <p className="mt-3 max-w-3xl text-white/60">How the default Trend Swing rules would have done on {perf.symbols.map((s) => s.replace("USDT", "")).join(", ")} futures, next to simply holding Bitcoin over the same period. It made a modest gain while Bitcoin fell, and it had losing months and a deep drop along the way.</p>
        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
          {kpis.map(([label, value, sub, tone]) => <div key={label} className="glass"><div className="text-xs font-semibold uppercase tracking-wider text-white/45">{label}</div><div className={`mt-1 font-display text-3xl font-semibold ${tone ?? ""}`}>{value}</div><div className="mt-1 text-xs text-white/45">{sub}</div></div>)}
        </div>
        <div className="glass mt-4 !p-4 sm:!p-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-semibold">Hypothetical growth of 10,000 USDT</h3><span className="text-xs text-white/45">Simulated, after fees, slippage and funding</span></div>
          <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-hidden><span className="flex items-center gap-2"><span className="h-0.5 w-5 rounded bg-[#a99cff]" />Trend Swing <strong className="num">{pct(S.returnPct)}</strong></span><span className="flex items-center gap-2"><span className="h-0.5 w-5 rounded bg-[#f2a93b]" />Hold Bitcoin <strong className="num">{pct(B?.returnPct)}</strong></span><span className="flex items-center gap-2 text-white/45"><span className="h-0 w-5 border-t border-dashed border-white/50" />Starting balance</span></div>
          <EquityChart />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="glass !p-4 sm:!p-6"><h3 className="mb-2 font-semibold">Monthly results</h3><MonthlyBars /></div>
          <div className="glass">
            <h3 className="font-semibold">Checks against luck</h3>
            <dl className="mt-3 space-y-2 text-sm">
              {[["On data the rules never saw", pct(S.outOfSampleReturnPct)], ["Walk-forward, re-tuned every 3 months", pct(S.walkForwardReturnPct)], ["Longest losing streak", `${S.worstLosingStreak} trades`], ["Bad-luck drop (95th percentile)", `−${S.monteCarloP95DrawdownPct}%`]].map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-white/[0.06] pb-2"><dt className="text-white/60">{k}</dt><dd className="num font-semibold">{v}</dd></div>)}
            </dl>
            <p className="mt-4 text-xs text-white/45">We also tested {perf.compared.map((c) => `${c.name} (${pct(c.returnPct)})`).join(", ")}. They lost money, so they are not the default. The full report is in the app under Backtest.</p>
          </div>
        </div>
        <p className="mt-6 text-xs leading-relaxed text-white/45">Hypothetical results from a computer simulation, not real trading. Binance USDT-M data from {fmtDate(perf.period.from)} to {fmtDate(perf.period.to)}, starting with 10,000 USDT, {perf.assumptions.riskPct}% risk per trade, {perf.assumptions.leverage}x leverage, {perf.assumptions.feePct}% fee and {perf.assumptions.slippagePct}% slippage per side, and real funding payments. Simulations can leave out real-world problems such as outages and worse fills. Past results do not predict future results, and you can lose money. No strategy gets perfect entries.</p>
      </div>
    </section>
  );
}

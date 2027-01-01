"use client";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { engine } from "@/lib/api";
import { clock, price } from "@/lib/format";
import type { Chart, Signal } from "@/lib/types";
import { Badge, Button, Direction } from "./ui";

const OUTCOME: Record<string, { text: string; tone: "neutral" | "good" | "bad" }> = {
  PENDING: { text: "Waiting", tone: "neutral" }, TP2: { text: "Hit TP2", tone: "good" }, TP1_STOP: { text: "TP1 then stop", tone: "good" }, TP1: { text: "Hit TP1", tone: "good" }, STOP: { text: "Stopped out", tone: "bad" }, EXPIRED: { text: "Expired", tone: "neutral" },
};

function css(name: string) { return `rgb(${getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim().replace(/ /g, ",")})`; }

export function ChartCanvas({ chart }: { chart: Chart }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = 340;
      cv.width = W * dpr; cv.height = H * dpr;
      const ctx = cv.getContext("2d"); if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const pl = 8, pr = 86, pt = 14, pb = 16, n = chart.c.length, extra = 5, lv = chart.levels;
      let hi = Math.max(...chart.h, lv.entry, lv.stop, lv.tp1, lv.tp2), lo = Math.min(...chart.l, lv.entry, lv.stop, lv.tp1, lv.tp2);
      const padY = (hi - lo) * 0.06; hi += padY; lo -= padY;
      const X = (i: number) => pl + ((W - pl - pr) * (i + 0.5)) / (n + extra), Y = (p: number) => pt + ((H - pt - pb) * (hi - p)) / (hi - lo);
      const good = css("good"), bad = css("bad"), primary = css("primary"), warn = css("warn"), muted = css("muted"), line = css("line");
      ctx.font = "11px system-ui, sans-serif"; ctx.textBaseline = "middle";
      for (let k = 0; k <= 4; k++) { const p = lo + ((hi - lo) * k) / 4, y = Y(p); ctx.strokeStyle = line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pl, y); ctx.lineTo(W - pr, y); ctx.stroke(); ctx.fillStyle = muted; ctx.fillText(price(p), W - pr + 6, y); }
      const cw = Math.max(2, ((W - pl - pr) / (n + extra)) * 0.62);
      for (let i = 0; i < n; i++) {
        const up = chart.c[i]! >= chart.o[i]!, col = up ? good : bad, x = X(i);
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, Y(chart.h[i]!)); ctx.lineTo(x, Y(chart.l[i]!)); ctx.stroke();
        const t = Y(Math.max(chart.o[i]!, chart.c[i]!)), b = Y(Math.min(chart.o[i]!, chart.c[i]!)); ctx.fillRect(x - cw / 2, t, cw, Math.max(1, b - t));
      }
      ctx.lineWidth = 1.6; ctx.setLineDash([6, 4]);
      for (const l of chart.lines) { ctx.strokeStyle = warn; ctx.beginPath(); ctx.moveTo(X(l.x1), Y(l.y1)); ctx.lineTo(X(l.x2), Y(l.y2)); ctx.stroke(); ctx.fillStyle = warn; ctx.fillText(l.name, Math.min(X(l.x2) + 4, W - pr - 70), Y(l.y2) - 8); }
      const marks: [string, number, string][] = [["Entry", lv.entry, primary], ["SL", lv.stop, bad], ["TP1", lv.tp1, good], ["TP2", lv.tp2, good]];
      for (const [name, p, c] of marks) { ctx.strokeStyle = c; ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(pl, Y(p)); ctx.lineTo(W - pr, Y(p)); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = c; ctx.fillText(`${name} ${price(p)}`, W - pr + 6, Y(p) - 7); }
      ctx.setLineDash([]);
      if (chart.evidence != null) {
        const x = X(chart.evidence), yh = Y(chart.h[chart.evidence]!), yl = Y(chart.l[chart.evidence]!);
        ctx.strokeStyle = primary; ctx.fillStyle = primary; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, (yh + yl) / 2, Math.max(10, (yl - yh) / 2 + 6), 0, Math.PI * 2); ctx.stroke();
        ctx.fillText("Evidence candle", Math.max(pl, x - 100), chart.long ? yl + 24 : yh - 24);
      }
    };
    draw();
    const ro = new ResizeObserver(draw); ro.observe(cv);
    const mo = new MutationObserver(draw); mo.observe(document.documentElement, { attributes: true });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [chart]);
  return <canvas ref={ref} className="h-[340px] w-full rounded-lg border border-line bg-bg" role="img" aria-label={`${chart.symbol} ${chart.timeframe} chart. ${chart.title}. Entry ${price(chart.levels.entry)}, stop loss ${price(chart.levels.stop)}, take profit ${price(chart.levels.tp1)} and ${price(chart.levels.tp2)}.`} />;
}

export function SignalCard({ s, defaultOpen = false }: { s: Signal; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const { data, error, isLoading } = useSWR(open ? ["chart", s.id] : null, () => engine.chart(s.id), { revalidateOnFocus: false });
  const o = OUTCOME[s.outcome] ?? OUTCOME.PENDING!;
  const acted = s.action.startsWith("TRADE") || s.action.startsWith("ORDER");
  const skipped = s.action.startsWith("NOT") || s.action.startsWith("PAUSED");
  return (
    <article className="rounded-xl border border-line bg-surface p-4" aria-label={`${s.symbol} ${s.direction} signal`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-base font-bold">{s.symbol}.P</h3>
        <Direction side={s.direction} />
        <Badge tone="info">{s.setup}</Badge><Badge>{s.timeframe}</Badge><Badge tone={o.tone}>{o.text}</Badge>
        <span className="ml-auto text-xs text-muted">{clock(s.ts)} · {Math.round(s.confidence * 100)}% confidence</span>
      </header>
      <dl className="num mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-muted">Entry</dt><dd className="font-semibold">{price(s.entry)}</dd></div>
        <div><dt className="text-xs text-muted">Stop loss</dt><dd className="font-semibold text-bad">{price(s.stop)}</dd></div>
        <div><dt className="text-xs text-muted">Take profit 1</dt><dd className="font-semibold text-good">{price(s.tp1)}</dd></div>
        <div><dt className="text-xs text-muted">Take profit 2</dt><dd className="font-semibold text-good">{price(s.tp2)}</dd></div>
      </dl>
      <p className="mt-3 text-sm">{s.reason}</p>
      {s.evidence && <p className="mt-1 text-sm text-muted"><strong className="font-semibold text-ink">Closed-candle evidence:</strong> {s.evidence} on the {s.timeframe} chart, opened {clock(s.evidence_time)}.</p>}
      <p className={`mt-2 text-sm font-medium ${acted ? "text-good" : skipped ? "text-warn" : "text-muted"}`}><span aria-hidden>{acted ? "✓ " : skipped ? "! " : "• "}</span>{s.action}</p>
      <div className="mt-3"><Button small aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide chart" : "Show chart"}</Button></div>
      {open && <div className="mt-3">{isLoading && <div className="h-[340px] animate-pulse rounded-lg bg-surface2" />}{error && <p className="text-sm text-bad">The chart is no longer available for this signal.</p>}{data && <ChartCanvas chart={data} />}</div>}
    </article>
  );
}

"use client";
import { useState } from "react";
import { engine } from "@/lib/api";
import type { Mode } from "@/lib/types";
import { Button, Card, cx, Switch } from "./ui";
import { useConfirm, useEngine } from "./providers";

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "paper", label: "Paper", hint: "Simulated fills on live Binance prices. No keys needed. This is the default." },
  { id: "demo", label: "Testnet", hint: "Real orders on the Binance Futures testnet with practice funds." },
  { id: "live", label: "Live", hint: "Your real Binance account. Real money, locked until the server enables it." },
];

export function ControlCenter() {
  const { state, act } = useEngine();
  const confirm = useConfirm();
  const [scanBusy, setScanBusy] = useState(false);
  if (!state) return <Card title="Control center"><div className="h-40 animate-pulse rounded-lg bg-surface2" /></Card>;
  const live = state.mode === "live";
  const scan = async () => {
    if (scanBusy) return;
    setScanBusy(true);
    await act(() => engine.setAnalysis(true), "Market scan complete");
    setScanBusy(false);
  };
  const toggleAnalysis = async (enabled: boolean) => {
    if (enabled) return void scan();
    await act(() => engine.setAnalysis(false), "Market analysis stopped");
  };

  const toggleAuto = async (on: boolean) => {
    if (!on) return void act(() => engine.setAutoTrade(false), "Auto trading is off. Open trades keep their stop loss and take profit.");
    const r = await confirm({
      title: "Turn on auto trading?", confirmLabel: "Turn on", danger: live, phrase: live ? state.live_phrase : undefined,
      body: (
        <>
          <p>The bot will place orders by itself on the <strong>{state.mode.toUpperCase()}</strong> account whenever a signal reaches {Math.round(state.auto_min_confidence * 100)}% confidence.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Risk per trade: {state.risk_pct}% of your balance</li>
            <li>At most {state.max_positions} open trades and {state.max_total_risk_pct}% total risk</li>
            <li>Every trade gets a stop loss and take profit orders on the exchange</li>
          </ul>
          <p>You can change these limits in Settings and stop at any time.</p>
        </>
      ),
    });
    if (r !== null) await act(() => engine.setAutoTrade(true, live ? r : ""), "Auto trading is on");
  };

  const chooseMode = async (m: Mode) => {
    if (m === state.mode) return;
    if (m === "live") {
      const r = await confirm({ title: "Switch to your LIVE account?", confirmLabel: "Switch to live", danger: true, phrase: state.live_phrase,
        body: <p>Live uses real money. Auto trading stays off until you turn it on. The bot will not touch positions you already have unless you turn auto trading on.</p> });
      if (r !== null) await act(() => engine.setMode("live", r), "Switched to the live account");
    } else await act(() => engine.setMode(m), `Switched to ${m === "paper" ? "paper trading" : "the Binance testnet"}`);
  };

  const scanSecs = state.next_cycle_in;
  const reasonAuto = state.halted ? "Resume trading first (see the alert above)." : state.kill_switch ? "Reset the safety limits first." : !state.venue_ready ? "The trading account is not ready yet." : "";

  return (
    <Card title="Control center" subtitle={`Strategy: ${state.strategy === "trend_swing" ? "Trend Swing" : state.strategy === "trend_pro" ? "Trend Pro" : state.strategy === "pattern" ? "My patterns" : "Original confluence"}`} id="cc" action={<Button small loading={scanBusy} disabled={scanBusy} onClick={() => void scan()}>{scanBusy ? "Scanning" : state.analysis_enabled ? "Scan again" : "Start scanning"}</Button>}>
      <div className="divide-y divide-line">
        <div className="flex items-start justify-between gap-4 py-3 first:pt-0">
          <div>
            <div className="font-semibold">Market analysis</div>
            <p id="d-an" className="text-sm text-muted">{state.analysis_enabled ? `Monitoring ${state.pairs} pairs on ${state.timeframes.join(", ")}.${state.scan.seconds != null ? ` Last pass ${state.scan.seconds}s.` : ""}${scanSecs != null ? ` Next check in ${Math.round(scanSecs)}s.` : ""}` : "Off. No signals are produced."}</p>
            {scanBusy && <p role="status" aria-live="polite" className="mt-1 text-xs font-medium text-primary">Scanning pairs and confirming closed candles…</p>}
            {state.auto_trade_enabled && <p className="mt-1 text-xs text-muted">Analysis stays on while auto trading is on.</p>}
          </div>
          <Switch label="Market analysis" describedBy="d-an" checked={state.analysis_enabled} disabled={state.auto_trade_enabled || scanBusy} onChange={(v) => void toggleAnalysis(v)} />
        </div>

        <div className="flex items-start justify-between gap-4 py-3">
          <div>
            <p className="font-semibold">Manage open trades only</p>
            <p id="d-manage" className="text-sm text-muted">No new trades. Stops, targets and half exits on open trades keep working.</p>
          </div>
          <Switch label="Manage open trades only" describedBy="d-manage" checked={!!state.manage_only} onChange={(v) => void act(() => engine.saveSettings({ manage_only: v }), v ? "Managing open trades only. No new trades will open." : "New trades are allowed again")} />
        </div>

        <div className="flex items-start justify-between gap-4 py-3">
          <div>
            <div className="font-semibold">Auto trading</div>
            <p id="d-auto" className="text-sm text-muted">{state.auto_trade_enabled ? `On. Orders are placed automatically in ${state.mode.toUpperCase()} mode for signals above ${Math.round(state.auto_min_confidence * 100)}% confidence.` : "Off. Signals are shown but no orders are placed."}</p>
            {reasonAuto && !state.auto_trade_enabled && <p className="mt-1 text-xs font-medium text-warn">{reasonAuto}</p>}
          </div>
          <Switch label="Auto trading" describedBy="d-auto" checked={state.auto_trade_enabled} disabled={!!reasonAuto && !state.auto_trade_enabled} onChange={(v) => void toggleAuto(v)} />
        </div>

        <div className="py-3 pb-0">
          <div className="mb-2 font-semibold" id="lbl-mode">Account</div>
          <div role="radiogroup" aria-labelledby="lbl-mode" className="grid grid-cols-3 gap-2">
            {MODES.map((m) => {
              const active = state.mode === m.id;
              return (
                <button key={m.id} role="radio" aria-checked={active} disabled={state.auto_trade_enabled && !active} onClick={() => void chooseMode(m.id)}
                  className={cx("min-h-[44px] rounded-lg border px-3 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                    active ? (m.id === "live" ? "border-bad bg-bad text-white" : "border-primary bg-primary text-primary-ink") : "border-line bg-surface hover:bg-surface2")}>
                  {m.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-sm text-muted">{MODES.find((m) => m.id === state.mode)?.hint}{state.auto_trade_enabled ? " Turn auto trading off to switch accounts." : ""}</p>
        </div>
      </div>
    </Card>
  );
}

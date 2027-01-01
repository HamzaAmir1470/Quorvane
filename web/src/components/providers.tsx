"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import useSWR from "swr";
import { engine, errorText } from "@/lib/api";
import type { EngineState } from "@/lib/types";
import { Loader } from "./loader";
import { Button } from "./ui";

/* toasts, announced to screen readers */
type Toast = { id: number; kind: "ok" | "error"; text: string };
const ToastCtx = createContext<{ ok: (t: string) => void; error: (t: string) => void }>({ ok: () => {}, error: () => {} });
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast["kind"], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === "error" ? 8000 : 4000);
  }, []);
  const api = useMemo(() => ({ ok: (t: string) => push("ok", t), error: (t: string) => push("error", t) }), [push]);
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`pointer-events-auto max-w-md rounded-lg border px-4 py-3 text-sm font-medium shadow-lg ${t.kind === "ok" ? "border-good/40 bg-surface text-ink" : "border-bad/50 bg-surface text-ink"}`}>
            <span className={t.kind === "ok" ? "text-good" : "text-bad"} aria-hidden>{t.kind === "ok" ? "✓ " : "! "}</span>{t.text}
            <button type="button" className="ml-3 text-muted hover:text-ink" aria-label="Dismiss notification" onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))}>✕</button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* confirmation dialog, optionally with a typed phrase */
type AskOpts = { title: string; body: ReactNode; confirmLabel: string; danger?: boolean; phrase?: string };
const ConfirmCtx = createContext<(o: AskOpts) => Promise<string | null>>(async () => null);
export const useConfirm = () => useContext(ConfirmCtx);

function ConfirmProvider({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const resolver = useRef<(v: string | null) => void>(() => {});
  const [opts, setOpts] = useState<AskOpts | null>(null);
  const [typed, setTyped] = useState("");
  const ask = useCallback((o: AskOpts) => new Promise<string | null>((resolve) => { resolver.current = resolve; setTyped(""); setOpts(o); }), []);
  useEffect(() => { if (opts) ref.current?.showModal(); }, [opts]);
  const done = (v: string | null) => { ref.current?.close(); setOpts(null); resolver.current(v); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <dialog ref={ref} onCancel={(e) => { e.preventDefault(); done(null); }} className="w-[min(92vw,30rem)] rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/50" aria-labelledby="dlg-title">
        {opts && (
          <form method="dialog" onSubmit={(e) => { e.preventDefault(); if (!opts.phrase || typed === opts.phrase) done(opts.phrase ? typed : "ok"); }} className="space-y-4 p-6">
            <h2 id="dlg-title" className="text-lg font-semibold">{opts.title}</h2>
            <div className="space-y-2 text-sm text-muted">{opts.body}</div>
            {opts.phrase && (
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Type <code className="rounded bg-surface2 px-1.5 py-0.5">{opts.phrase}</code> to continue</span>
                <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
              </label>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" onClick={() => done(null)} autoFocus>Cancel</Button>
              <Button type="submit" variant={opts.danger ? "danger" : "primary"} disabled={!!opts.phrase && typed !== opts.phrase}>{opts.confirmLabel}</Button>
            </div>
          </form>
        )}
      </dialog>
    </ConfirmCtx.Provider>
  );
}

/* engine state, polled once for the whole app */
interface EngineCtx { state: EngineState | undefined; error: string | null; stale: boolean; lastOk: number; act: (fn: () => Promise<unknown>, success?: string) => Promise<boolean>; refresh: () => void }
const EngineContext = createContext<EngineCtx | null>(null);
export function useEngine(): EngineCtx {
  const c = useContext(EngineContext);
  if (!c) throw new Error("useEngine outside provider");
  return c;
}

function useHidden() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const on = () => setHidden(document.visibilityState === "hidden");
    on(); document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return hidden;
}
// Browser notifications for new signals and trades while the tab is in the background. Off until the user turns them on.
export const NOTIFY_KEY = "qv-notify";
function notify(title: string, body: string) {
  try {
    if (document.visibilityState !== "hidden" || localStorage.getItem(NOTIFY_KEY) !== "on" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    new Notification(title, { body, icon: "/icon.svg", tag: title });
  } catch { /* notifications unsupported */ }
}

function EngineProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [lastOk, setLastOk] = useState(0);
  // Trading runs on the engine server, not in this tab. The tab only shows it: every 5 seconds while you look at it,
  // every 30 seconds in the background (browsers slow hidden tabs down anyway), and at once when you come back.
  const hidden = useHidden();
  const { data, error, mutate } = useSWR<EngineState>("state", () => engine.state(), { refreshInterval: hidden ? 30000 : 5000, refreshWhenHidden: true, revalidateOnFocus: true, onSuccess: () => setLastOk(Date.now()), shouldRetryOnError: true, errorRetryInterval: 4000 });
  useEffect(() => { if (!hidden) void mutate(); }, [hidden, mutate]);
  const [pending, setPending] = useState(0);
  const act = useCallback(async (fn: () => Promise<unknown>, success?: string) => {
    setPending((n) => n + 1);
    try {
      const r = await fn();
      if (r && typeof r === "object" && "mode" in r && "positions" in r) { void mutate(r as EngineState, { revalidate: false }); setLastOk(Date.now()); } else void mutate();
      if (success) toast.ok(success);
      return true;
    } catch (e) { toast.error(errorText(e)); return false; }
    finally { setPending((n) => n - 1); }
  }, [mutate, toast]);
  // Announce what the bot did on its own since the last refresh. Nothing is shown for the first load.
  const seen = useRef<{ event: string; signal: number } | null>(null);
  useEffect(() => {
    if (!data) return;
    const event = data.events[0]?.ts ?? "", signal = Math.max(0, ...data.signals.map((s) => s.id)), last = seen.current;
    seen.current = { event, signal };
    if (!last) return;
    for (const s of data.signals.filter((s) => s.id > last.signal).slice(0, 2)) { toast.ok(`New signal: ${s.direction} ${s.symbol}, ${s.setup}`); notify(`New signal: ${s.direction} ${s.symbol}`, `${s.setup}. Entry ${s.entry}, stop ${s.stop}, take profit ${s.tp1 ?? s.tp2}.`); }
    for (const e of data.events.filter((e) => e.ts > last.event).slice(0, 3).reverse()) {
      if (e.level === "error") toast.error(e.msg);
      else if (/^(Opened|Took half|Closed)/.test(e.msg) && !/\((manual|flatten)\)/.test(e.msg)) { toast.ok(e.msg); notify("Quorvane trade", e.msg); }
    }
  }, [data, toast]);
  const [, setTick] = useState(0);
  useEffect(() => { const i = setInterval(() => setTick((t) => t + 1), 2000); return () => clearInterval(i); }, []);
  // Only call the engine unreachable when a refresh has actually failed, not because a background tab refreshed slowly.
  const stale = !!error || (!hidden && lastOk > 0 && Date.now() - lastOk > 45000);
  const value = useMemo(() => ({ state: data, error: error ? errorText(error) : null, stale, lastOk, act, refresh: () => void mutate() }), [data, error, stale, lastOk, act, mutate]);
  return <EngineContext.Provider value={value}>{children}{pending > 0 && <Loader overlay label="Please wait…" />}</EngineContext.Provider>;
}

export function Providers({ children }: { children: ReactNode }) {
  return <ToastProvider><ConfirmProvider><EngineProvider>{children}</EngineProvider></ConfirmProvider></ToastProvider>;
}

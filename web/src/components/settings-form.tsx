"use client";
import { useEffect, useState } from "react";
import { engine } from "@/lib/api";
import type { SettingField, SettingGroup } from "@/lib/types";
import { Badge, Button, Card, cx, Switch } from "./ui";
import { useConfirm, useEngine, useToast } from "./providers";

export type Edits = Record<string, string | boolean>;
export const toDraft = (v: unknown): string | boolean => (typeof v === "boolean" ? v : String(v ?? ""));
export const current = (f: SettingField, edits: Edits) => (f.key in edits ? edits[f.key]! : toDraft(f.value));

export function validate(f: SettingField, v: string | boolean): string {
  if (f.kind === "number" || f.kind === "int") {
    const n = Number(v);
    if (String(v).trim() === "" || Number.isNaN(n)) return "Enter a number.";
    if (f.kind === "int" && !Number.isInteger(n)) return "Enter a whole number.";
    if ((f.min != null && n < f.min) || (f.max != null && n > f.max)) return `Enter a value from ${f.min} to ${f.max}.`;
  }
  return "";
}
export const parse = (f: SettingField, v: string | boolean): unknown => (f.kind === "number" || f.kind === "int" ? Number(v) : v);

function FieldRow({ f, value, onChange, error }: { f: SettingField; value: string | boolean; onChange: (v: string | boolean) => void; error: string }) {
  const id = `f-${f.key}`;
  const changed = String(value) !== String(toDraft(f.default));
  const slider = (f.kind === "number" || f.kind === "int") && f.min != null && f.max != null && f.max - f.min <= 1000 && f.step;
  return (
    <div className="grid gap-2 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] md:gap-6">
      <div>
        <label htmlFor={id} className="font-semibold">{f.label}</label>
        <p id={`${id}-h`} className="mt-0.5 text-sm text-muted">{f.help}</p>
        {changed && <button type="button" onClick={() => onChange(toDraft(f.default))} className="mt-1 text-xs font-medium text-primary underline underline-offset-2">Use default ({String(f.default)}{f.unit && f.kind !== "bool" ? ` ${f.unit}` : ""})</button>}
      </div>
      <div>
        {f.kind === "bool" && <div className="flex min-h-[44px] items-center gap-3"><Switch label={f.label} describedBy={`${id}-h`} checked={value === true} onChange={onChange} /><span className="text-sm text-muted">{value === true ? "On" : "Off"}</span></div>}
        {(f.kind === "number" || f.kind === "int") && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input id={id} className={cx("input num", error && "border-bad")} type="number" inputMode="decimal" value={String(value)} min={f.min ?? undefined} max={f.max ?? undefined} step={f.step ?? "any"} aria-describedby={`${id}-h`} aria-invalid={!!error} onChange={(e) => onChange(e.target.value)} />
              {f.unit && <span className="whitespace-nowrap text-sm text-muted">{f.unit}</span>}
            </div>
            {slider && <input type="range" aria-label={`${f.label} slider`} className="w-full accent-[rgb(var(--primary))]" min={f.min!} max={f.max!} step={f.step!} value={Number(value) || f.min!} onChange={(e) => onChange(e.target.value)} />}
          </div>
        )}
        {f.kind === "select" && <select id={id} className="input" value={String(value)} aria-describedby={`${id}-h`} onChange={(e) => onChange(e.target.value)}>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>}
        {f.kind === "text" && <input id={id} className="input" value={String(value)} aria-describedby={`${id}-h`} spellCheck={false} onChange={(e) => onChange(e.target.value)} />}
        {error && <p role="alert" className="mt-1 text-sm font-medium text-bad">{error}</p>}
      </div>
    </div>
  );
}

export function SchemaSection({ group, edits, setEdit, errors, showAdvanced, onResetGroup }: { group: SettingGroup; edits: Edits; setEdit: (k: string, v: string | boolean) => void; errors: Record<string, string>; showAdvanced: boolean; onResetGroup: () => void }) {
  const fields = group.fields.filter((f) => showAdvanced || !f.advanced || f.key in edits);
  const hidden = group.fields.length - fields.length;
  return (
    <Card title={group.title} id={`g-${group.id}`} action={<Button small variant="ghost" onClick={onResetGroup}>Reset section</Button>}>
      <p className="-mt-1 mb-1 text-sm text-muted">{group.description}</p>
      <div className="divide-y divide-line">{fields.map((f) => <FieldRow key={f.key} f={f} value={current(f, edits)} onChange={(v) => setEdit(f.key, v)} error={errors[f.key] ?? validate(f, current(f, edits))} />)}</div>
      {hidden > 0 && <p className="mt-2 text-sm text-muted">{hidden} advanced setting{hidden > 1 ? "s" : ""} hidden. Turn on “Show advanced settings” above to see {hidden > 1 ? "them" : "it"}.</p>}
    </Card>
  );
}

export function PaperSection() {
  const { state, act } = useEngine();
  const [amount, setAmount] = useState("");
  useEffect(() => { if (state && amount === "") setAmount(String(state.paper_equity)); }, [state, amount]);
  const n = Number(amount), valid = n >= 5 && n <= 10_000_000;
  const can = state?.mode === "paper" && !state.auto_trade_enabled;
  return (
    <Card title="Paper account" id="paper">
      <p className="text-sm text-muted">Practice with a starting balance as low as 5 USDT. Resetting clears paper positions and starts again from this amount.</p>
      <div className="mt-3 flex max-w-sm items-end gap-2">
        <label className="flex-1 text-sm font-medium">Starting balance (USDT)<input className="input num mt-1" type="number" min={5} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <Button variant="primary" disabled={!can || !valid} onClick={() => void act(() => engine.paperBalance(n), `Paper account reset to ${n} USDT`)}>Reset account</Button>
      </div>
      {!valid && <p className="mt-1 text-sm text-bad" role="alert">Enter 5 to 10,000,000.</p>}
      {!can && <p className="mt-2 text-sm text-warn">{state?.mode !== "paper" ? "Switch to Paper on the Overview page to reset the paper account." : "Turn auto trading off first."}</p>}
      <p className="mt-2 text-xs text-muted">Orders still need to meet exchange minimums. Some pairs may be skipped when their minimum lot exceeds the available balance or risk limit.</p>
    </Card>
  );
}

export function ConnectionsSection() {
  const { state, stale } = useEngine();
  const row = (label: string, ok: boolean | undefined, yes: string, no: string) => (
    <div className="flex items-center justify-between gap-3 py-3"><span className="font-medium">{label}</span>{ok === undefined ? <Badge>Checking</Badge> : ok ? <Badge tone="good">✓ {yes}</Badge> : <Badge tone="warn">{no}</Badge>}</div>
  );
  return (
    <Card title="Connections" id="conn">
      <p className="text-sm text-muted">API keys live only in the trading engine's private environment. This app never shows, receives or stores them. It only learns whether they exist.</p>
      <div className="mt-2 divide-y divide-line">
        {row("Trading engine", state ? !stale : undefined, "Connected", "Not reachable")}
        {row("Testnet keys", state?.keys.demo, "Configured", "Not set")}
        {row("Live account keys", state?.keys.live, "Configured", "Not set")}
        {row("Live trading unlocked", state?.live_enabled_on_server, "Unlocked on the engine", "Locked")}
      </div>
      <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium text-primary">How do I add or change keys?</summary>
        <p className="mt-2 text-muted">Edit the engine's <code>.env</code> file on your server (<code>BINANCE_TESTNET_API_KEY</code>, <code>BINANCE_API_KEY</code> and their secrets), then restart the engine. Create keys with Reading and Futures Trading only, withdrawals off, and your server's IP whitelisted. To unlock live trading also set <code>LIVE_TRADING_CONFIRM</code>.</p></details>
    </Card>
  );
}

export function AppearanceSection() {
  const [theme, setTheme] = useState("dark"), [density, setDensity] = useState("comfortable");
  useEffect(() => { setTheme(localStorage.getItem("theme") ?? "dark"); setDensity(localStorage.getItem("density") ?? "comfortable"); }, []);
  const apply = (t: string, d: string) => {
    const el = document.documentElement;
    el.dataset.theme = t;
    el.dataset.density = d; localStorage.setItem("theme", t); localStorage.setItem("density", d);
  };
  const group = (label: string, value: string, set: (v: string) => void, opts: [string, string][]) => (
    <div className="py-3"><div className="mb-2 font-semibold" id={`ap-${label}`}>{label}</div>
      <div role="radiogroup" aria-labelledby={`ap-${label}`} className="flex flex-wrap gap-2">
        {opts.map(([v, l]) => <button key={v} role="radio" aria-checked={value === v} onClick={() => set(v)} className={cx("btn btn-sm border", value === v ? "border-primary bg-primary text-primary-ink" : "border-line bg-surface hover:bg-surface2")}>{l}</button>)}
      </div></div>
  );
  return (
    <Card title="Appearance" id="look">
      <div className="divide-y divide-line">
        {group("Theme", theme, (v) => { setTheme(v); apply(v, density); }, [["dark", "Dark"], ["light", "Light"], ["system", "Match my device"]])}
        {group("Density", density, (v) => { setDensity(v); apply(theme, v); }, [["comfortable", "Comfortable"], ["compact", "Compact"]])}
      </div>
      <p className="mt-2 text-xs text-muted">Saved on this device only.</p>
    </Card>
  );
}

export function SecuritySection() {
  const toast = useToast();
  const confirm = useConfirm();
  return (
    <Card title="Security" id="sec">
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
        <li>Your session lasts 12 hours and is stored in a secure, HTTP-only cookie.</li>
        <li>The browser never sees the engine address or token. Every request goes through this server.</li>
        <li>Live orders need a typed confirmation each time you enable them.</li>
      </ul>
      <Button className="mt-4" onClick={async () => {
        const r = await confirm({ title: "Sign out?", body: <p>Trading continues in the engine. You can sign in again at any time.</p>, confirmLabel: "Sign out" });
        if (r !== null) { await fetch("/api/auth/logout", { method: "POST" }); toast.ok("Signed out"); window.location.href = "/login"; }
      }}>Sign out</Button>
    </Card>
  );
}

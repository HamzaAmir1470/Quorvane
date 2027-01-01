"use client";
import { useEffect, useState } from "react";
import { useToast } from "./providers";

export function ApiKeys() {
  const toast = useToast();
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [mode, setMode] = useState("demo"), [key, setKey] = useState(""), [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  async function call(body?: object) {
    setBusy(true);
    const r = await fetch("/api/engine/keys", body ? { method: "PUT", headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: JSON.stringify(body) } : {});
    const data = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return toast.error(data.detail ?? "Could not save the keys.");
    setSaved(data);
    if (body) { setKey(""); setSecret(""); toast.ok("API keys updated"); }
  }
  useEffect(() => { void call(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="card mb-4 space-y-3">
      <h2 className="font-semibold">Your Binance API keys</h2>
      <p className="text-sm text-muted">Use a futures-only key with withdrawals turned off. Saved keys are encrypted and cannot be viewed again.</p>
      <p className="text-sm">Testnet: <b>{saved.demo ?? "not set"}</b>. Live: <b>{saved.live ?? "not set"}</b>.</p>
      <select className="input" aria-label="Account type" value={mode} onChange={(e) => setMode(e.target.value)}><option value="demo">Testnet</option><option value="live">Live (real money)</option></select>
      <input className="input" aria-label="API key" placeholder="API key" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value.trim())} />
      <input className="input" aria-label="API secret" placeholder="API secret" type="password" autoComplete="new-password" value={secret} onChange={(e) => setSecret(e.target.value.trim())} />
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy || !key || !secret} onClick={() => void call({ mode, key, secret })}>{busy ? "Please wait…" : "Save keys"}</button>
        <button className="btn btn-secondary" disabled={busy || !saved[mode]} onClick={() => void call({ mode, key: "", secret: "" })}>Remove</button>
      </div>
    </div>
  );
}

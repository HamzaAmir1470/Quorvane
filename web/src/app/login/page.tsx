"use client";
import { ToastProvider, useToast } from "@/components/providers";
import { Logo } from "@/components/logo";
import { GoogleButton } from "@/components/google-button";
import { useEffect, useState, type FormEvent } from "react";

export default function Login() {
  return <ToastProvider><LoginForm /></ToastProvider>;
}

function LoginForm() {
  const toast = useToast();
  const [mode, setMode] = useState<"login" | "signup" | "verify">("login");
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [code, setCode] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (window.location.search.includes("signup")) setMode("signup"); }, []);
  async function send(action: string, body: object) {
    setBusy(true); setErr("");
    const r = await fetch(`/api/auth/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok && data.email) {
      // Someone who picked a plan on the pricing page lands on the Plan tab to finish checkout.
      const plan = new URLSearchParams(window.location.search).get("plan");
      return window.location.assign(plan && /^[a-z0-9_-]{2,30}$/.test(plan) ? `/settings?tab=plan&plan=${plan}` : "/");
    }
    if (r?.ok) { setMode("verify"); toast.ok("Check your email for the code"); }
    else { const why = data.detail ?? "Could not reach the server. Try again."; setErr(why); toast.error(why); }
    setBusy(false);
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void send(mode, { email, password, code }); };
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="hidden flex-col justify-between bg-rail p-12 text-white lg:flex">
        <div className="flex items-center gap-3 font-display text-xl font-semibold"><Logo />Quorvane</div>
        <div className="max-w-md">
          <h2 className="text-4xl font-semibold leading-tight">Trade the trend. Size every loss.</h2>
          <p className="mt-4 text-white/70">Every account starts in Paper mode with simulated money. Testnet and live trading come later, and only when you turn them on.</p>
          <ul className="mt-10 space-y-3 text-sm text-white/75">
            {["Signals on closed 4-hour candles, so they never repaint", "A stop on every position and risk limits on the server", "Backtests with fees, slippage and funding included"].map((t) => <li key={t} className="flex gap-3"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#3DD6B0]" />{t}</li>)}
          </ul>
        </div>
        <p className="text-sm text-white/60">Futures trading carries a high risk of loss.</p>
      </section>
      <div className="grid place-items-center px-4 py-10">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <div className="flex items-center gap-2 font-display font-semibold lg:hidden"><Logo />Quorvane</div>
        <h1 className="text-2xl font-semibold">{mode === "login" ? "Sign in" : mode === "signup" ? "Create account" : "Check your email"}</h1>
        {mode === "verify" ? (
          <label className="block text-sm font-medium">6-digit code<input className="input mt-1" inputMode="numeric" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
        ) : (<>
          <label className="block text-sm font-medium">Email<input className="input mt-1" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="block text-sm font-medium">Password<input className="input mt-1" type="password" minLength={mode === "signup" ? 10 : undefined} autoComplete={mode === "signup" ? "new-password" : "current-password"} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        </>)}
        {mode === "verify" && <p className="text-sm text-muted">We send a code only to addresses on this server’s allowed list. Nothing arrived? Check spam, then ALLOWED_EMAILS and the SMTP settings.</p>}
        {mode === "signup" && <p className="text-xs text-muted">By creating an account you agree to the <a href="/terms" className="underline">Terms of use</a> and confirm you have read the <a href="/risk" className="underline">Risk disclaimer</a> and <a href="/privacy" className="underline">Privacy notice</a>.</p>}
        <p role="alert" className="text-sm text-bad">{err}</p>
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Please wait..." : mode === "verify" ? "Verify" : mode === "signup" ? "Sign up" : "Sign in"}</button>
        {mode !== "verify" && <GoogleButton disabled={busy} onToken={(idToken) => void send("google", { idToken })} />}
        <button type="button" className="w-full text-sm text-primary" onClick={() => { setErr(""); setMode(mode === "login" ? "signup" : "login"); }}>{mode === "login" ? "Create an account" : "Back to sign in"}</button>
      </form>
      </div>
    </main>
  );
}

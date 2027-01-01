"use client";
import { useEffect, useRef, useState } from "react";

type Gsi = { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void; cancel: () => void } } };
declare global { interface Window { google?: Gsi } }

let loading: Promise<void> | null = null;
// Loads Google's sign-in script once, and fails cleanly when a blocker or the network stops it.
function loadGsi(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = Object.assign(document.createElement("script"), { src: "https://accounts.google.com/gsi/client", async: true, defer: true });
    s.onload = () => (window.google?.accounts?.id ? resolve() : reject(new Error("no gsi")));
    s.onerror = () => { loading = null; reject(new Error("blocked")); };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * The "Sign in with Google" button. The client id comes from the server at runtime (/api/auth/config), so changing it
 * needs no rebuild. Google returns an ID token, which the engine verifies (signature, audience, expiry, verified email).
 */
export function GoogleButton({ onToken, disabled }: { onToken: (idToken: string) => void; disabled?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const cb = useRef(onToken); cb.current = onToken;

  useEffect(() => {
    fetch("/api/auth/config").then((r) => r.json()).then((d: { googleClientId?: string }) => setClientId(d.googleClientId || "")).catch(() => setClientId(""));
  }, []);
  useEffect(() => {
    if (!clientId || !box.current) return;
    let live = true;
    loadGsi().then(() => {
      if (!live || !box.current || !window.google) return;
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r: { credential?: string }) => (r.credential ? cb.current(r.credential) : setProblem("Google did not return a sign-in. Try again.")), ux_mode: "popup", use_fedcm_for_prompt: true, itp_support: true, context: "signin" });
      window.google.accounts.id.renderButton(box.current, { type: "standard", theme: document.documentElement.dataset.theme === "light" ? "outline" : "filled_black", size: "large", shape: "pill", text: "continue_with", width: Math.min(320, box.current.clientWidth || 320), logo_alignment: "left" });
    }).catch(() => live && setProblem("Google sign-in could not load. A browser extension or network may be blocking accounts.google.com."));
    return () => { live = false; };
  }, [clientId]);

  if (clientId === "") return null;   // not set up on this server
  return (
    <div className={disabled ? "pointer-events-none opacity-60" : undefined}>
      <div className="my-1 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
      <div ref={box} className="flex min-h-[44px] justify-center" aria-label="Sign in with Google" />
      {problem && <p role="alert" className="mt-2 text-center text-xs text-bad">{problem}</p>}
    </div>
  );
}

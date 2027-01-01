"use client";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { TOUR_STEPS } from "@/lib/tour-steps";
import { Button, cx } from "./ui";

/** A short first-run tour of the main screens. Users can skip it at any step and replay it from the header. */
const KEY = "qv-tour-v1";

const TourCtx = createContext<{ start: () => void }>({ start: () => {} });
export const useTour = () => useContext(TourCtx);

// The first visible element for a step, since the desktop and mobile layouts each have their own copy of the nav.
function find(target?: string): HTMLElement | null {
  if (!target) return null;
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)).find((el) => el.getClientRects().length > 0) ?? null;
}

export function TourProvider({ children, ready }: { children: ReactNode; ready: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const [step, setStep] = useState<number | null>(null);

  // Starts by itself once, on the first visit to the dashboard.
  useEffect(() => {
    if (!ready || path !== "/" || step !== null) return;
    let seen = "1";
    try { seen = localStorage.getItem(KEY) ?? ""; } catch { /* storage blocked: never auto-start */ }
    if (!seen) { const t = setTimeout(() => setStep(0), 600); return () => clearTimeout(t); }
  }, [ready, path, step]);

  const finish = useCallback(() => { try { localStorage.setItem(KEY, new Date().toISOString()); } catch { /* ignore */ } setStep(null); }, []);
  const start = useCallback(() => { if (path !== "/") router.push("/"); setStep(0); }, [path, router]);

  return (
    <TourCtx.Provider value={{ start }}>
      {children}
      {step !== null && <TourOverlay step={step} setStep={setStep} finish={finish} />}
    </TourCtx.Provider>
  );
}

type Box = { top: number; left: number; width: number; height: number };

function TourOverlay({ step, setStep, finish }: { step: number; setStep: (n: number) => void; finish: () => void }) {
  const s = TOUR_STEPS[step]!, last = step === TOUR_STEPS.length - 1;
  const [box, setBox] = useState<Box | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const card = useRef<HTMLDivElement>(null);

  const measure = useCallback(() => {
    const el = find(s.target);
    setSize({ w: window.innerWidth, h: window.innerHeight });
    if (!el) { setBox(null); return; }
    const r = el.getBoundingClientRect(), pad = 6;
    setBox({ top: r.top - pad, left: r.left - pad, width: r.width + pad * 2, height: r.height + pad * 2 });
  }, [s.target]);

  useLayoutEffect(() => {
    const el = find(s.target);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 70 || r.bottom > window.innerHeight - 20) el.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    measure();
    const t = setTimeout(measure, 350); // after a smooth scroll settles
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { clearTimeout(t); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [s.target, measure]);

  useEffect(() => { card.current?.focus(); }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); finish(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); last ? finish() : setStep(step + 1); }
      else if (e.key === "ArrowLeft" && step > 0) { e.preventDefault(); setStep(step - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, last, finish, setStep]);

  // Put the card below the highlighted element, or above it when there is no room, kept inside the window.
  const W = Math.min(360, size.w - 24);
  let style: CSSProperties = { width: W, left: "50%", top: "50%", transform: "translate(-50%, -50%)" };
  if (box && size.w) {
    const below = box.top + box.height + 12, room = size.h - below;
    const top = room > 220 ? below : Math.max(12, box.top - 12 - 220);
    const left = Math.min(Math.max(12, box.left + box.width / 2 - W / 2), size.w - W - 12);
    style = { width: W, left, top: Math.min(top, size.h - 232) };
  }

  return (
    <div className="fixed inset-0 z-[60]">
      {box
        ? <div className="pointer-events-none fixed rounded-xl ring-2 ring-primary motion-safe:transition-all motion-safe:duration-200" style={{ ...box, boxShadow: "0 0 0 9999px rgb(5 8 20 / 0.62)" }} />
        : <div className="fixed inset-0 bg-[rgb(5_8_20/0.62)]" />}
      <div ref={card} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body" tabIndex={-1}
        className="fixed rounded-2xl border border-line bg-surface p-5 shadow-2xl outline-none motion-safe:transition-all motion-safe:duration-200" style={style}>
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
          <span>Guided tour</span><span className="num normal-case tracking-normal">{step + 1} of {TOUR_STEPS.length}</span>
        </div>
        <h2 id="tour-title" className="font-display text-lg font-semibold">{s.title}</h2>
        <p id="tour-body" className="mt-1.5 text-sm leading-relaxed text-muted">{s.body}</p>
        <div className="mt-4 flex gap-1" aria-hidden>{TOUR_STEPS.map((_, i) => <span key={i} className={cx("h-1 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-surface2")} />)}</div>
        <div className="mt-4 flex items-center gap-2">
          {!last && <button type="button" onClick={finish} className="text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline">Skip tour</button>}
          <div className="ml-auto flex gap-2">
            {step > 0 && <Button small onClick={() => setStep(step - 1)}>Back</Button>}
            <Button small variant="primary" onClick={() => (last ? finish() : setStep(step + 1))}>{last ? "Done" : step === 0 ? "Start tour" : "Next"}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export const cx = (...a: Array<string | false | null | undefined>) => a.filter(Boolean).join(" ");

export function Button({ variant = "secondary", small, loading, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost"; small?: boolean; loading?: boolean }) {
  return (
    <button {...p} disabled={p.disabled || loading} aria-busy={loading || undefined} className={cx("btn", `btn-${variant}`, small && "btn-sm", className)}>
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function Card({ title, subtitle, action, children, className, id }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={cx("card", className)} aria-labelledby={id ? `${id}-t` : undefined}>
      {(title || action) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 id={id ? `${id}-t` : undefined} className="text-[15px] font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

const TONES = { neutral: "border-line text-muted", good: "border-good/40 bg-good/10 text-good", bad: "border-bad/40 bg-bad/10 text-bad", warn: "border-warn/40 bg-warn/10 text-warn", info: "border-primary/40 bg-primary/10 text-primary" };
export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold", TONES[tone])}>{children}</span>;
}

export function Direction({ side }: { side: "LONG" | "SHORT" | "FLAT" }) {
  if (side === "FLAT") return <span className="text-muted" aria-label="No signal">-</span>;
  return <span className={cx("inline-flex items-center gap-1 font-semibold", side === "LONG" ? "text-good" : "text-bad")}><span aria-hidden>{side === "LONG" ? "▲" : "▼"}</span>{side === "LONG" ? "Long" : "Short"}</span>;
}

export function Switch({ checked, onChange, disabled, label, describedBy }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; describedBy?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} aria-describedby={describedBy} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx("relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50", checked ? "border-good bg-good" : "border-line bg-surface2")}>
      <span className={cx("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-6" : "translate-x-1")} />
    </button>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className={cx("num truncate font-display text-2xl font-semibold tracking-tight", tone === "good" && "text-good", tone === "bad" && "text-bad")}>{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cx("animate-pulse rounded-lg bg-surface2", className)} aria-hidden />;

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center"><p className="font-semibold">{title}</p>{children && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</p>}</div>;
}

const ICONS: Record<string, ReactNode> = {
  overview: <path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" />,
  signals: <path d="M3 17l5-5 4 4 8-9M15 7h5v5" />,
  market: <path d="M5 20v-9M12 20V4M19 20v-6" />,
  history: <path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8M3 3v5h5M12 8v5l3 2" />,
  settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  logout: <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
  backtest: <><path d="M4 19h16M6 16l4-5 3 3 5-7" /><circle cx="18" cy="7" r="1.6" /></>,
  shield: <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3zM9 12l2 2 4-4" />,
  bolt: <path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
};
export function Icon({ name, className }: { name: string; className?: string }) {
  return <svg viewBox="0 0 24 24" className={cx("h-5 w-5 shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[name]}</svg>;
}

/* A headline number with an optional change line, used across the dashboard and backtest views. */
export function Kpi({ label, value, sub, tone, hint }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "warn"; hint?: string }) {
  return (
    <div className="card min-w-0 !p-4" title={hint}>
      <div className="label">{label}</div>
      <div className={cx("num mt-1.5 truncate font-display text-[1.6rem] font-semibold leading-tight tracking-tight", tone === "good" && "text-good", tone === "bad" && "text-bad", tone === "warn" && "text-warn")}>{value}</div>
      {sub && <div className="mt-1 truncate text-xs text-muted">{sub}</div>}
    </div>
  );
}

/* Responsive SVG area chart for an equity curve. points: [time, value]. baseline draws a dashed reference line. */
export function AreaChart({ points, height = 180, baseline, label, tone = "primary", compare }: { points: [number, number][]; height?: number; baseline?: number; label: string; tone?: "primary" | "good" | "bad"; compare?: [number, number][] }) {
  if (points.length < 2) return <div className="grid place-items-center rounded-xl border border-dashed border-line text-sm text-muted" style={{ height }}>Not enough data yet</div>;
  const W = 600, H = height, pad = 6, all = [...points, ...(compare ?? [])];
  const t0 = points[0]?.[0] ?? 0, t1 = points[points.length - 1]?.[0] ?? 0;
  let lo = Math.min(...all.map((p) => p[1]), baseline ?? Infinity), hi = Math.max(...all.map((p) => p[1]), baseline ?? -Infinity);
  if (hi === lo) { hi += 1; lo -= 1; }
  const x = (t: number) => pad + ((t - t0) / (t1 - t0 || 1)) * (W - 2 * pad), y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (H - 2 * pad);
  const line = (pts: [number, number][]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
  const d = line(points), color = `rgb(var(--${tone}))`, id = `g${label.replace(/\W/g, "")}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-auto w-full" style={{ height }} role="img" aria-label={label}>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity="0.35" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {baseline != null && <line x1={pad} x2={W - pad} y1={y(baseline)} y2={y(baseline)} stroke="rgb(var(--muted))" strokeOpacity="0.4" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
      <path d={`${d}L${x(t1).toFixed(1)},${H - pad}L${x(t0).toFixed(1)},${H - pad}Z`} fill={`url(#${id})`} />
      {compare && compare.length > 1 && <path d={line(compare)} fill="none" stroke="rgb(var(--muted))" strokeOpacity="0.7" strokeWidth="1.5" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="segmented">
      {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

/* Page header from DESIGN.md: an eyebrow (where you are), a title, one line of context, and actions on the right. */
export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="label mb-1 text-primary">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {children && <p className="mt-0.5 max-w-3xl text-sm text-muted">{children}</p>}
      </div>
      {actions}
    </div>
  );
}

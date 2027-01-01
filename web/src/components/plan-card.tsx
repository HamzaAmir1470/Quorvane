import type { ReactNode } from "react";
import type { Plan } from "@/lib/types";
import { perText, priceText } from "@/lib/plans";
import { cx } from "./ui";

/** One plan, as shown on the pricing page and in Settings > Plan. The action slot holds the button. */
export function PlanCard({ plan, current, featured, action }: { plan: Plan; current?: boolean; featured?: boolean; action: ReactNode }) {
  return (
    <article className={cx("flex flex-col rounded-2xl border bg-surface p-6", featured ? "border-primary shadow-[0_20px_60px_-30px_rgb(var(--primary)/0.7)]" : "border-line")} aria-label={`${plan.name} plan`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-xl font-semibold">{plan.name}</h3>
        {current && <span className="chip border-primary/40 bg-primary/10 text-primary">Your plan</span>}
      </div>
      <p className="mt-1 min-h-[2.5rem] text-sm text-muted">{plan.tagline}</p>
      <div className="mt-4 flex items-baseline gap-1.5"><span className={cx("font-display font-semibold", plan.price === null ? "text-lg text-muted" : "text-3xl")}>{priceText(plan)}</span><span className="text-sm text-muted">{perText(plan)}</span></div>
      <ul className="mt-5 flex-1 space-y-2 text-sm">
        {plan.highlights.map((h) => <li key={h} className="flex gap-2"><svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0 text-good" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M5 12l5 5 9-11" /></svg>{h}</li>)}
      </ul>
      <div className="mt-6">{action}</div>
    </article>
  );
}

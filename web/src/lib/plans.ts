import type { PayProvider, Plan } from "./types";

export const priceText = (p: Plan) =>
  p.price === null ? (p.default ? "Included with every account" : "Price coming soon") : p.price === 0 ? "Free" : new Intl.NumberFormat("en-US", { style: "currency", currency: p.currency || "USD", maximumFractionDigits: p.price % 1 ? 2 : 0 }).format(p.price);
export const chargeText = (c: { amount: number; currency: string }) => (c.currency === "PKR" ? `Rs ${c.amount.toLocaleString("en-US")}` : new Intl.NumberFormat("en-US", { style: "currency", currency: c.currency }).format(c.amount));
export const perText = (p: Plan) => (p.price ? `per ${p.interval}` : "");

/** Server only: reads the public plan list from the engine, which owns plans.json. */
export async function fetchPlans(): Promise<{ plans: Plan[]; billing: boolean; trialDays?: number; providers?: PayProvider[] } | null> {
  const base = (process.env.ENGINE_URL ?? "").replace(/\/+$/, ""), token = process.env.ENGINE_TOKEN ?? "";
  if (!base || !token) return null;
  try {
    const r = await fetch(`${base}/api/plans`, { headers: { Authorization: `Bearer ${token}` }, next: { revalidate: 300 }, signal: AbortSignal.timeout(8000) });
    return r.ok ? ((await r.json()) as { plans: Plan[]; billing: boolean; trialDays?: number; providers?: PayProvider[] }) : null;
  } catch { return null; }
}

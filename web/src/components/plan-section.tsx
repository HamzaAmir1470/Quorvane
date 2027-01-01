"use client";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { engine, errorText } from "@/lib/api";
import { chargeText, priceText } from "@/lib/plans";
import type { Billing, Plan } from "@/lib/types";
import { useConfirm, useToast } from "./providers";
import { PlanCard } from "./plan-card";
import { Button, Card, Skeleton, cx } from "./ui";

const RESULT: Record<string, [string, string]> = {
  ok: ["good", "Payment received. Your plan is active now."],
  failed: ["bad", "The payment did not go through, so your plan did not change. You can try again or pick another payment method."],
  cancelled: ["warn", "You left the payment page before paying. Nothing was charged."],
};
const STATUS: Record<string, string> = { paid: "Paid", pending: "Not completed", failed: "Failed", review: "Being checked" };
const day = (d: string | number) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

// JazzCash and Easypaisa take the shopper's browser to their page with a signed form post.
function postForm(action: string, fields: Record<string, string>) {
  const f = Object.assign(document.createElement("form"), { method: "POST", action });
  for (const [name, value] of Object.entries(fields)) f.appendChild(Object.assign(document.createElement("input"), { type: "hidden", name, value }));
  document.body.appendChild(f); f.submit();
}

// One line on where the account's plan stands and what happens next.
function standing(b: Billing): string {
  const grace = b.renews ? Date.parse(b.renews) + b.graceDays * 864e5 : 0;
  if (b.source === "billing off") return "Billing is off on this server, so this account has every feature.";
  if (b.source === "owner") return "You own this server, so your account has every feature.";
  if (b.source === "trial") return `Free trial until ${day(b.trialEnds!)}. Choose a plan before then to keep your signals.`;
  if (b.source === "one-time unlock") return "Your earlier one-time unlock counts as this plan.";
  if (b.source === "none") return "You do not have a plan yet. Choose one below to get signals.";
  if (b.source === "lapsed") return "Your plan has ended. Your settings and history are kept. Choose a plan to start again.";
  if (b.source === "grace") return `Your payment is overdue. The plan keeps working until ${day(grace)}, then it stops.`;
  if (!b.autoRenew) return `Renewal is off. The plan ends on ${day(b.renews!)}.`;
  if (b.renewal === "auto") return `Renews automatically by card through Safepay on ${day(b.renews!)}.`;
  return `Paid until ${day(b.renews!)}. We will email you a payment link 3 days before, because ${b.renewProvider === "easypaisa" ? "Easypaisa" : b.renewProvider === "jazzcash" ? "JazzCash" : "this payment method"} does not charge automatically.`;
}

/** Settings > Plan: where the plan stands, renewal on or off, the plans with checkout, and past payments. */
export function PlanSection() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, mutate } = useSWR("billing", () => engine.billing(), { revalidateOnFocus: true });
  const { data: history } = useSWR("payments", () => engine.payments(), { revalidateOnFocus: true });
  const [busy, setBusy] = useState("");
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [result, setResult] = useState<string | null>(null);
  const [wanted, setWanted] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setWanted(q.get("plan")); setResult(q.get("payment"));
    if (q.get("payment") === "ok") void mutate();
  }, [mutate]);
  useEffect(() => { if (wanted && data) document.getElementById(`plan-${wanted}`)?.scrollIntoView({ block: "center" }); }, [wanted, data]);

  async function buy(p: Plan) {
    const provider = picked[p.id] ?? data?.providers[0]?.id;
    setBusy(p.id);
    try {
      const r = await engine.checkout(p.id, provider);
      if (r.form) postForm(r.form.action, r.form.fields);
      else if (r.url) window.location.assign(r.url);
    } catch (e) { toast.error(errorText(e)); setBusy(""); }
  }
  async function renewal(on: boolean) {
    if (!data) return;
    if (!on) {
      const ok = await confirm({ title: "Turn renewal off?", confirmLabel: "Turn renewal off", body: <p>{`Your ${data.plan.name} plan keeps working until ${day(data.renews!)}, then it ends. ${data.renewal === "auto" ? "Safepay will not charge your card again." : "We will stop sending payment reminders."} You can turn renewal back on any time before then.`}</p> });
      if (ok === null) return;
    }
    setBusy("renew");
    try { const r = await engine.setAutoRenew(on); await mutate(); toast.ok(r.note || (on ? "Renewal is on." : "Renewal is off. Your plan keeps the time already paid for.")); }
    catch (e) { toast.error(errorText(e)); }
    setBusy("");
  }
  if (error) return <p role="alert" className="rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">Could not load your plan: {errorText(error)}</p>;
  if (!data) return <Skeleton className="h-80" />;
  const notice = result ? RESULT[result] : null, paid = ["subscription", "grace"].includes(data.source);
  return (
    <div className="space-y-4">
      {notice && <p role="status" className={cx("rounded-lg border px-4 py-3 text-sm", notice[0] === "good" ? "border-good/40 bg-good/10" : notice[0] === "bad" ? "border-bad/40 bg-bad/10" : "border-warn/40 bg-warn/10")}>{notice[1]}</p>}
      {data.mode === "sandbox" && data.enabled && data.providers.length > 0 && <p className="rounded-lg border border-warn/40 bg-warn/10 px-4 py-2 text-sm">Payments are in test mode. No real money is charged.</p>}
      <Card title={data.plan.id === "none" ? "No plan" : `Your plan: ${data.plan.name}`} subtitle={standing(data)}
        action={paid && data.renews ? <Button small loading={busy === "renew"} onClick={() => void renewal(!data.autoRenew)}>{data.autoRenew ? "Turn renewal off" : "Turn renewal on"}</Button> : undefined}>
        <p className="text-sm text-muted">{data.plan.features.signalsPerDay === 0 ? "Without a plan the engine makes no new signals. Open trades are still managed." : data.plan.features.signalsPerDay ? `This plan includes ${data.plan.features.signalsPerDay} new signals a day. Open trades are always managed, whatever the limit.` : "This plan has no daily signal limit."} If a renewal payment is late, the plan keeps working for {data.graceDays} days. Cancel any time: the plan keeps the time already paid for.</p>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        {data.plans.map((p) => {
          const choice = picked[p.id] ?? data.providers[0]?.id, charge = choice ? data.charges[p.id]?.[choice] : undefined;
          const auto = !!data.providers.find((m) => m.id === choice)?.autoRenewPlans?.includes(p.id);
          return (
            <div key={p.id} id={`plan-${p.id}`}>
              <PlanCard plan={p} current={p.id === data.plan.id} featured={p.id === wanted} action={
                !data.enabled ? <Button className="w-full" disabled>Included</Button>
                  : !p.purchasable ? <Button className="w-full" disabled>Coming soon</Button>
                  : (
                    <div className="space-y-2">
                      {data.providers.length > 1 && (
                        <div role="radiogroup" aria-label={`Pay for ${p.name} with`} className="grid grid-cols-3 gap-1.5">
                          {data.providers.map((m) => <button key={m.id} type="button" role="radio" aria-checked={choice === m.id} onClick={() => setPicked((x) => ({ ...x, [p.id]: m.id }))} className={cx("rounded-lg border px-2 py-2 text-xs font-semibold", choice === m.id ? "border-primary bg-primary/10 text-primary" : "border-line text-muted hover:text-ink")}>{m.id === "safepay" ? "Card" : m.label}</button>)}
                        </div>
                      )}
                      {charge && <p className="text-xs text-muted">{charge.currency === "PKR" && charge.rate ? `You pay ${chargeText(charge)}, which is ${priceText(p)} at Rs ${charge.rate} per $1.` : `You pay ${chargeText(charge)} by card through Safepay.`} {auto ? "Renews automatically each month until you turn it off." : "Pay again each month: we email you a link 3 days before."}</p>}
                      <Button variant="primary" className="w-full" loading={busy === p.id} onClick={() => void buy(p)}>
                        {p.id === data.plan.id && paid ? "Pay for another month" : `Choose ${p.name}`}
                      </Button>
                    </div>
                  )} />
            </div>
          );
        })}
      </div>
      {!!history?.payments.length && (
        <Card title="Payments">
          <ul className="divide-y divide-line/70 text-sm">
            {history.payments.map((x) => (
              <li key={x._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                <time className="num w-28 text-xs text-muted" dateTime={x.created}>{day(x.created)}</time>
                <span className="font-medium">{x.planName}</span>
                <span className="num text-muted">{chargeText(x)}</span>
                <span className="text-muted">{x.provider}{x.mode === "sandbox" ? " (test)" : ""}</span>
                <span className={cx("ml-auto text-xs font-semibold", x.status === "paid" ? "text-good" : x.status === "failed" ? "text-bad" : "text-muted")}>{STATUS[x.status] ?? x.status}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

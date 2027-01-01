import { describe, expect, it } from "vitest";
import { isAllowed } from "../src/lib/allow";

describe("proxy allowlist", () => {
  it("permits the endpoints the UI uses", () => {
    expect(isAllowed("GET", "state")).toBe(true);
    expect(isAllowed("PUT", "settings")).toBe(true);
    expect(isAllowed("POST", "risk/reset")).toBe(true);
    expect(isAllowed("GET", "signal/42/chart")).toBe(true);
    expect(isAllowed("GET", "backtest")).toBe(true);
    expect(isAllowed("POST", "backtest")).toBe(false);
    expect(isAllowed("POST", "alerts/test")).toBe(true);
    expect(isAllowed("GET", "alerts/test")).toBe(false);
    expect(isAllowed("POST", "alerts/test/extra")).toBe(false);
  });
  it("refuses everything else", () => {
    const bad: [string, string][] = [["GET", "health/../state"], ["DELETE", "settings"], ["POST", "state"], ["GET", "signal/abc/chart"], ["POST", "../admin"], ["GET", "signal/1/chart/extra"], ["POST", "settings/reset/x"]];
    for (const [m, p] of bad) expect(isAllowed(m, p)).toBe(false);
  });
});

import { TOUR_STEPS } from "../src/lib/tour-steps";
describe("guided tour", () => {
  it("opens with a welcome, ends on the replay button and keeps every step short", () => {
    expect(TOUR_STEPS[0]!.target).toBeUndefined();
    expect(TOUR_STEPS.at(-1)!.target).toBe("tour");
    expect(new Set(TOUR_STEPS.map((s) => s.target)).size).toBe(TOUR_STEPS.length);
    for (const s of TOUR_STEPS) expect(s.body.split(/\s+/).length).toBeLessThanOrEqual(45);
  });
});

import { chargeText, priceText } from "../src/lib/plans";
import { LEGAL, PRIVACY, RISK, TERMS } from "../src/lib/legal";
import type { Plan } from "../src/lib/types";
describe("plans and legal pages", () => {
  const plan = (over: Partial<Plan>): Plan => ({ id: "x1", name: "X", price: null, currency: "USD", interval: "month", tagline: "", default: false, purchasable: false, highlights: [], features: { modes: ["paper"], autoTrade: true, maxPairs: 20, signalsPerDay: 5, emailAlerts: false }, ...over });
  it("never shows a made-up price", () => {
    expect(priceText(plan({}))).toBe("Price coming soon");
    expect(priceText(plan({ default: true }))).toBe("Included with every account");
    expect(priceText(plan({ price: 17 }))).toBe("$17");
    expect(chargeText({ amount: 4760, currency: "PKR" })).toBe("Rs 4,760");
    expect(priceText(plan({ price: 9.5, currency: "EUR" }))).toBe("€9.50");
  });
  it("lets the browser read the audit log but not change it", () => {
    expect(isAllowed("GET", "audit")).toBe(true);
    expect(isAllowed("POST", "audit")).toBe(false);
    expect(isAllowed("GET", "payments")).toBe(true);
    expect(isAllowed("POST", "payments")).toBe(false);
    expect(isAllowed("POST", "billing/auto-renew")).toBe(true);
    expect(isAllowed("GET", "billing/auto-renew")).toBe(false);
    expect(isAllowed("GET", "plans")).toBe(false);
  });
  it("marks the legal texts as drafts and covers the key topics", () => {
    expect(LEGAL.draft).toBe(true);
    expect(TERMS.map((s) => s.heading)).toEqual(expect.arrayContaining(["Plans, payments and cancellation", "Limits on our liability"]));
    expect(PRIVACY.some((s) => s.heading === "Your rights")).toBe(true);
    expect(RISK.some((s) => /Backtests/.test(s.heading))).toBe(true);
  });
});

import perf from "../src/data/performance.json";
describe("landing page performance data", () => {
  it("matches the backtest report, losses and the BTC comparison included", () => {
    const end = perf.curve.at(-1)!;
    expect(Math.abs((end[1] as number) / 100 - 100 - perf.strategy.returnPct)).toBeLessThan(0.05);
    expect(Math.abs((end[2] as number) / 100 - 100 - (perf.benchmark?.returnPct ?? 0))).toBeLessThan(0.05);
    expect(perf.strategy.maxDrawdownPct).toBeGreaterThan(0);
    expect(perf.monthly.some(([, v]) => (v as number) < 0)).toBe(true);
    expect(perf.compared.every((c) => typeof c.returnPct === "number")).toBe(true);
    expect(perf.note).toMatch(/Hypothetical/);
  });
});

describe("SEO", () => {
  it("keeps the app out of search and lists only public pages", async () => {
    process.env.SITE_URL = "https://quorvane.example";
    const { default: robots } = await import("../src/app/robots");
    const { default: sitemap } = await import("../src/app/sitemap");
    const r = robots(), rules = Array.isArray(r.rules) ? r.rules[0]! : r.rules;
    expect(rules.disallow).toEqual(expect.arrayContaining(["/api/", "/settings", "/signals", "/login"]));
    expect(r.sitemap).toBe("https://quorvane.example/sitemap.xml");
    const urls = sitemap().map((x) => x.url);
    expect(urls).toContain("https://quorvane.example/pricing");
    expect(urls.every((u) => !/settings|signals|login|api/.test(u))).toBe(true);
  });
});

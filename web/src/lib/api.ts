import type { AuditEntry, BacktestReport, Billing, Chart, EngineState, Payment, SettingsSchema } from "./types";

export class ApiError extends Error {
  constructor(message: string, public status: number, public fields: Record<string, string> = {}) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/engine/${path}`, { method, credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError("No connection. Check your internet and try again.", 0);
  }
  if (res.status === 401 && typeof window !== "undefined") { window.location.href = "/login"; throw new ApiError("Please sign in again.", 401); }
  const data = (await res.json().catch(() => ({}))) as { detail?: string | { message?: string; fields?: Record<string, string> } };
  if (!res.ok) {
    const d = data.detail;
    if (d && typeof d === "object") throw new ApiError(d.message ?? "Request failed.", res.status, d.fields ?? {});
    throw new ApiError(typeof d === "string" ? d : res.status === 429 ? "Too many requests. Try again in a minute." : "Something went wrong. Please try again.", res.status);
  }
  return data as T;
}

export const engine = {
  state: () => call<EngineState>("GET", "state"),
  settings: () => call<SettingsSchema>("GET", "settings"),
  backtest: () => call<BacktestReport>("GET", "backtest"),
  chart: (id: number) => call<Chart>("GET", `signal/${id}/chart`),
  setAnalysis: (enabled: boolean) => call<EngineState>("POST", "analysis", { enabled }),
  setAutoTrade: (enabled: boolean, confirm = "") => call<EngineState>("POST", "autotrade", { enabled, confirm }),
  setMode: (mode: string, confirm = "") => call<EngineState>("POST", "mode", { mode, confirm }),
  close: (symbol: string) => call<EngineState>("POST", "close", { symbol }),
  flatten: () => call<EngineState>("POST", "flatten", {}),
  resetRisk: (confirm = "") => call<EngineState>("POST", "risk/reset", { confirm }),
  resume: (confirm = "") => call<EngineState>("POST", "resume", { confirm }),
  paperBalance: (amount: number) => call<EngineState>("POST", "paper-balance", { amount }),
  saveSettings: (values: Record<string, unknown>) => call<SettingsSchema>("PUT", "settings", { values }),
  billing: () => call<Billing>("GET", "billing"),
  checkout: (plan: string, provider?: string) => call<{ url?: string; form?: { action: string; fields: Record<string, string> }; orderId?: string }>("POST", "checkout", { plan, ...(provider && { provider }) }),
  setAutoRenew: (enabled: boolean) => call<{ autoRenew: boolean; note: string }>("POST", "billing/auto-renew", { enabled }),
  payments: () => call<{ payments: Payment[] }>("GET", "payments"),
  audit: (kind = "", before = "") => call<{ entries: AuditEntry[]; kinds: string[] }>("GET", `audit?${new URLSearchParams({ ...(kind && { kind }), ...(before && { before }) })}`),
  testAlert: () => call<{ sent: boolean; to: string }>("POST", "alerts/test", {}),
  resetSettings: (keys?: string[]) => call<SettingsSchema>("POST", "settings/reset", keys ? { keys } : {}),
};

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

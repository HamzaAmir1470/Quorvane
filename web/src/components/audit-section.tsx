"use client";
import { useState } from "react";
import useSWR from "swr";
import { engine, errorText } from "@/lib/api";
import type { AuditEntry } from "@/lib/types";
import { Button, Card, Empty, Segmented, Skeleton, cx } from "./ui";

const KINDS = [["", "All"], ["trade", "Trades"], ["settings", "Settings"], ["keys", "API keys"], ["mode", "Mode"], ["trading", "Controls"], ["risk", "Safety"], ["account", "Account"], ["billing", "Plan"]] as const;
const TONE: Record<string, string> = { trade: "text-primary", settings: "text-accent", keys: "text-warn", mode: "text-warn", risk: "text-bad", billing: "text-good" };
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "empty" : typeof v === "object" ? JSON.stringify(v) : String(v));

function Detail({ e }: { e: AuditEntry }) {
  if (e.detail.changes?.length) return <ul className="mt-1 space-y-0.5 text-xs text-muted">{e.detail.changes.map((c) => <li key={c.field}><span className="font-medium text-ink">{c.field}</span>: {show(c.from)} → {show(c.to)}</li>)}</ul>;
  const rest = Object.entries(e.detail).filter(([, v]) => v !== null && v !== undefined && v !== "");
  return rest.length ? <p className="mt-1 text-xs text-muted">{rest.map(([k, v]) => `${k}: ${show(v)}`).join(" · ")}</p> : null;
}

function csv(rows: AuditEntry[]) {
  const cell = (v: unknown) => `"${show(v).replace(/"/g, '""')}"`;
  const text = ["time,kind,mode,action,detail", ...rows.map((r) => [r.at, r.kind, r.mode ?? "", r.action, r.detail].map(cell).join(","))].join("\n");
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type: "text/csv" })), download: `quorvane-activity-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click(); URL.revokeObjectURL(a.href);
}

/** Settings > Activity log: every trade, setting, key, mode and safety change on this account, newest first. */
export function AuditSection() {
  const [kind, setKind] = useState("");
  const [older, setOlder] = useState<AuditEntry[]>([]);
  const [more, setMore] = useState(false);
  const { data, error, isLoading } = useSWR(["audit", kind], () => engine.audit(kind), { refreshInterval: 30000, onSuccess: () => setOlder([]) });
  const rows = [...(data?.entries ?? []), ...older];
  async function loadMore() {
    const last = rows.at(-1); if (!last) return;
    setMore(true);
    try { const r = await engine.audit(kind, last.at); setOlder((o) => [...o, ...r.entries]); } finally { setMore(false); }
  }
  return (
    <Card title="Activity log" subtitle="A record of trades, setting changes, API key changes, mode switches and safety events on this account. It cannot be edited." action={<Button small onClick={() => csv(rows)} disabled={!rows.length}>Download CSV</Button>}>
      <div className="mb-4 overflow-x-auto"><Segmented label="Filter by type" value={kind} onChange={setKind} options={KINDS.map(([value, label]) => ({ value, label }))} /></div>
      {error && <p role="alert" className="text-sm text-bad">Could not load the activity log: {errorText(error)}</p>}
      {isLoading && <Skeleton className="h-48" />}
      {data && !rows.length && <Empty title="Nothing recorded yet">Changes you make and trades the engine places will appear here.</Empty>}
      {!!rows.length && (
        <ol className="divide-y divide-line/70">
          {rows.map((e, i) => (
            <li key={`${e.at}-${i}`} className="grid gap-1 py-3 sm:grid-cols-[9.5rem_6rem_minmax(0,1fr)] sm:gap-4">
              <time dateTime={e.at} className="num text-xs text-muted">{new Date(e.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
              <span className={cx("text-xs font-semibold uppercase tracking-wider", TONE[e.kind] ?? "text-muted")}>{KINDS.find(([k]) => k === e.kind)?.[1] ?? e.kind}</span>
              <div className="min-w-0 text-sm"><span>{e.action}</span>{e.mode && e.mode !== "paper" && <span className="ml-2 chip text-[11px]">{e.mode === "demo" ? "Testnet" : "Live"}</span>}<Detail e={e} /></div>
            </li>
          ))}
        </ol>
      )}
      {rows.length >= 100 && <div className="mt-3 flex justify-center"><Button small loading={more} onClick={() => void loadMore()}>Show older entries</Button></div>}
    </Card>
  );
}

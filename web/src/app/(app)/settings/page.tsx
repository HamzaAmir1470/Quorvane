"use client";
import { ApiKeys } from "@/components/api-keys";
import { AlertsPanel, BrowserNotifications } from "@/components/alerts-panel";
import { AuditSection } from "@/components/audit-section";
import { PlanSection } from "@/components/plan-section";
import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { ApiError, engine, errorText } from "@/lib/api";
import { useConfirm, useToast } from "@/components/providers";
import { AppearanceSection, ConnectionsSection, current, PaperSection, parse, SchemaSection, SecuritySection, toDraft, validate, type Edits } from "@/components/settings-form";
import { Button, cx, PageHeader, Skeleton, Switch } from "@/components/ui";

const EXTRA = [["plan", "Plan"], ["paper", "Paper account"], ["conn", "Connections"], ["activity", "Activity log"], ["look", "Appearance"], ["sec", "Security"]] as const;

export default function Settings() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data: schema, error, mutate } = useSWR("settings", () => engine.settings(), { revalidateOnFocus: false });
  const [tab, setTab] = useState("main");
  const [edits, setEdits] = useState<Edits>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [advanced, setAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);

  const fields = useMemo(() => schema?.groups.flatMap((g) => g.fields) ?? [], [schema]);
  const dirty = useMemo(() => fields.filter((f) => f.key in edits && String(edits[f.key]) !== String(toDraft(f.value))), [fields, edits]);
  const invalid = dirty.filter((f) => validate(f, current(f, edits)));

  useEffect(() => {
    if (dirty.length === 0) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty.length]);

  // Links such as /settings?tab=plan open that tab.
  useEffect(() => { const t = new URLSearchParams(window.location.search).get("tab"); if (t && /^[a-z]{2,12}$/.test(t)) setTab(t); }, []);

  const setEdit = (k: string, v: string | boolean) => { setServerErrors((e) => { const { [k]: _, ...rest } = e; return rest; }); setEdits((e) => ({ ...e, [k]: v })); };

  async function save() {
    setSaving(true);
    try {
      const values = Object.fromEntries(dirty.map((f) => [f.key, parse(f, edits[f.key]!)]));
      await mutate(await engine.saveSettings(values), { revalidate: false });
      setEdits({}); setServerErrors({}); toast.ok(`Saved ${dirty.length} setting${dirty.length > 1 ? "s" : ""}. Changes are active now.`);
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) { setServerErrors(e.fields); toast.error("Some values need attention. Check the highlighted fields."); } else toast.error(errorText(e));
    }
    setSaving(false);
  }

  async function resetGroup(id: string, title: string) {
    const keys = schema?.groups.find((g) => g.id === id)?.fields.map((f) => f.key) ?? [];
    const r = await confirm({ title: `Reset “${title}” to defaults?`, body: <p>Your saved values in this section are replaced by the defaults.</p>, confirmLabel: "Reset section" });
    if (r === null) return;
    try { await mutate(await engine.resetSettings(keys), { revalidate: false }); setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k)))); toast.ok(`${title} reset to defaults`); } catch (e) { toast.error(errorText(e)); }
  }

  const group = schema?.groups.find((g) => g.id === tab);
  const tabs = [...(schema?.groups.map((g) => [g.id, g.title] as const) ?? []), ...EXTRA];
  return (
    <>
      <PageHeader eyebrow="Account" title="Settings">Changes apply at once, without a restart. Server limits (leverage ceiling, live trading switch) cannot be raised from here.</PageHeader>
      <div className="grid gap-4 md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto md:flex-col">
          {tabs.map(([id, label]) => {
            const n = schema?.groups.find((g) => g.id === id)?.fields.filter((f) => dirty.some((d) => d.key === f.key)).length ?? 0;
            return <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined} className={cx("btn justify-between whitespace-nowrap", tab === id ? "bg-primary/10 text-primary" : "btn-ghost")}>{label}{n > 0 && <span className="rounded-full bg-primary px-2 text-xs text-primary-ink">{n}</span>}</button>;
          })}
        </nav>
        <div className="min-w-0 space-y-4 pb-24">
          {error && <p role="alert" className="rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">Could not load settings: {errorText(error)}</p>}
          {!schema && !error && <Skeleton className="h-96" />}
          {group && (
            <>
              <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-2"><Switch label="Show advanced settings" checked={advanced} onChange={setAdvanced} /><span className="text-sm font-medium">Show advanced settings</span></div>
              {group.id === "alerts" && <><BrowserNotifications /><AlertsPanel /></>}
              <SchemaSection group={group} edits={edits} setEdit={setEdit} errors={serverErrors} showAdvanced={advanced} onResetGroup={() => void resetGroup(group.id, group.title)} />
            </>
          )}
          {tab === "plan" && <PlanSection />}
          {tab === "activity" && <AuditSection />}
          {tab === "paper" && <PaperSection />}
          {tab === "conn" && <ConnectionsSection />}
          {tab === "look" && <AppearanceSection />}
          {tab === "sec" && <><ApiKeys /><SecuritySection /></>}
        </div>
      </div>
      {dirty.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-40 border-t border-line bg-surface px-4 py-3 shadow-lg md:bottom-0 md:pl-64" role="region" aria-label="Unsaved changes">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
            <span className="font-semibold" aria-live="polite">{dirty.length} unsaved change{dirty.length > 1 ? "s" : ""}</span>
            {invalid.length > 0 && <span className="text-sm text-bad">Fix {invalid.length} invalid value{invalid.length > 1 ? "s" : ""} to save.</span>}
            <div className="ml-auto flex gap-2"><Button onClick={() => { setEdits({}); setServerErrors({}); }}>Discard</Button><Button variant="primary" loading={saving} disabled={invalid.length > 0} onClick={() => void save()}>Save changes</Button></div>
          </div>
        </div>
      )}
    </>
  );
}

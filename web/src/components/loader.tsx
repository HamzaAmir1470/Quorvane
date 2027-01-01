export function Loader({ label = "Loading…", overlay = false }: { label?: string; overlay?: boolean }) {
  return (
    <div role="status" aria-live="polite" className={overlay ? "fixed inset-0 z-40 grid place-items-center bg-ink/30 backdrop-blur-sm" : "grid min-h-[50vh] place-items-center"}>
      <div className="card flex items-center gap-3">
        <span aria-hidden className="h-6 w-6 animate-spin rounded-full border-[3px] border-primary/25 border-t-primary" />
        <span className="text-sm font-semibold">{label}</span>
      </div>
    </div>
  );
}

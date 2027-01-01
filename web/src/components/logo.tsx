// A Q formed by an orbit and a rising trend line: one trend, followed with discipline.
export function Logo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden>
      <defs>
        <linearGradient id="qv-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8170FF" /><stop offset="1" stopColor="#2DD4ED" /></linearGradient>
      </defs>
      <rect width="36" height="36" rx="10" fill="url(#qv-g)" />
      <circle cx="17" cy="17" r="8.5" fill="none" stroke="#fff" strokeWidth="2.6" />
      <path d="M11.5 20.5l3.6-3.6 2.8 2.4 5.2-5.6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22.5 22.5l5 5" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

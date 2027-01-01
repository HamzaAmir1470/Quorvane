import { ImageResponse } from "next/og";

// The social preview card for links to the site. It makes no performance claim.
export const alt = "Quorvane: rule-based crypto futures trading with risk limits";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(135deg, #05070d 0%, #14104a 60%, #0b3a4a 100%)", color: "white", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 72, height: 72, borderRadius: 20, background: "linear-gradient(135deg, #8170FF, #2DD4ED)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44, fontWeight: 700 }}>Q</div>
          <div style={{ fontSize: 44, fontWeight: 700 }}>Quorvane</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.08 }}>Trade the trend. Size every loss.</div>
          <div style={{ fontSize: 30, color: "rgba(255,255,255,0.72)" }}>Rule-based Binance futures signals and automation, backtested with fees and funding.</div>
        </div>
        <div style={{ display: "flex", gap: 16, fontSize: 24, color: "rgba(255,255,255,0.8)" }}>
          {["Paper mode first", "Server-side risk limits", "Losses shown, not hidden"].map((t) => <div key={t} style={{ display: "flex", padding: "10px 20px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.25)" }}>{t}</div>)}
        </div>
      </div>
    ),
    size,
  );
}

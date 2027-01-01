import type { Config } from "tailwindcss";

const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { bg: v("bg"), surface: v("surface"), surface2: v("surface2"), line: v("line"), ink: v("ink"), muted: v("muted"), primary: v("primary"), "primary-ink": v("primary-ink"), accent: v("accent"), rail: v("rail"), good: v("good"), bad: v("bad"), warn: v("warn") },
    fontFamily: { display: ["Sora Variable", "sans-serif"], sans: ["Manrope Variable", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"] },
    borderRadius: { xl: "12px", "2xl": "18px" },
  } },
  plugins: [],
};
export default config;

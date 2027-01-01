const dev = process.env.NODE_ENV !== "production";
const csp = ["default-src 'self'", "frame-src https://accounts.google.com/gsi/; script-src https://accounts.google.com/gsi/client 'self' 'unsafe-inline'" + (dev ? " 'unsafe-eval'" : ""), "style-src https://accounts.google.com/gsi/style 'self' 'unsafe-inline'", "img-src 'self' data:", "connect-src https://accounts.google.com/gsi/ 'self'", "font-src 'self'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [
      { source: "/:path*", headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
      ] },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};
export default nextConfig;

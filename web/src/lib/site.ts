/**
 * The public address of the web app, used for canonical links, Open Graph, the sitemap and structured data.
 * Set SITE_URL (for example https://quorvane.com) in the deployment. Vercel's own address is used when it is missing.
 */
export const SITE_URL = (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/+$/, "");
export const SITE_NAME = "Quorvane";
export const SITE_DESCRIPTION = "Rule-based crypto futures signals and automation for Binance USDT-M. Backtested with fees, slippage and funding, with server-side risk limits. Start in Paper mode.";
export const absolute = (path = "/") => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
/** Safe JSON for a <script type="application/ld+json"> tag. */
export const jsonLd = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
/** Open Graph fields for one page. A page that sets openGraph replaces the parent's, so the card image is set here too. */
export const og = (path: string, title?: string) => ({ url: path, ...(title && { title }), images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Quorvane: rule-based crypto futures trading with risk limits" }] });

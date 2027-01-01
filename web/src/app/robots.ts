import type { MetadataRoute } from "next";
import { absolute, SITE_URL } from "@/lib/site";

// Public marketing and legal pages can be crawled. The app, the sign-in page and the API cannot.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/welcome", "/pricing", "/terms", "/privacy", "/risk"], disallow: ["/api/", "/login", "/settings", "/signals", "/market", "/backtest", "/history"] }],
    sitemap: absolute("/sitemap.xml"),
    host: SITE_URL,
  };
}

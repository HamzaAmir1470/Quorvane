import type { MetadataRoute } from "next";
import perf from "@/data/performance.json";
import { absolute } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const results = new Date(perf.generated);
  return [
    { url: absolute("/welcome"), lastModified: results, changeFrequency: "weekly", priority: 1 },
    { url: absolute("/pricing"), changeFrequency: "weekly", priority: 0.8 },
    { url: absolute("/risk"), changeFrequency: "yearly", priority: 0.4 },
    { url: absolute("/terms"), changeFrequency: "yearly", priority: 0.3 },
    { url: absolute("/privacy"), changeFrequency: "yearly", priority: 0.3 },
  ];
}

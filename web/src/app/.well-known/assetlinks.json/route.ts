import { NextResponse } from "next/server";

// Proves to Chrome that the Quorvane Android app belongs to this site, so the app opens without an address bar.
// ANDROID_CERT_SHA256 holds the SHA-256 fingerprint of each key that signs the app, comma separated
// (shown by `apksigner verify --print-certs` or `keytool -list -v`). Fingerprints are public.
export const dynamic = "force-dynamic";
export function GET() {
  const prints = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((x) => x.trim().replace(/:/g, "").toUpperCase()).filter((x) => /^[0-9A-F]{64}$/.test(x)).map((x) => x.match(/../g)!.join(":"));
  const body = prints.length ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: process.env.ANDROID_PACKAGE || "com.quorvane.app", sha256_cert_fingerprints: prints } }] : [];
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}

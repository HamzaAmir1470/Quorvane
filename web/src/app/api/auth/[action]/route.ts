import { NextRequest, NextResponse } from "next/server";
import { createSession, isConfigured, SESSION_COOKIE, SESSION_SECONDS } from "@/lib/auth";

export const runtime = "nodejs";

// The Google client id the sign-in button uses. Public by nature (it is in every Google button), read at runtime.
export async function GET(_req: NextRequest, { params }: { params: { action: string } }) {
  if (params.action !== "config") return NextResponse.json({ detail: "Not found." }, { status: 404 });
  const id = (process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "").split(",")[0]!.trim();
  return NextResponse.json({ googleClientId: /^[\w.-]+\.apps\.googleusercontent\.com$/.test(id) ? id : "" }, { headers: { "Cache-Control": "public, max-age=300" } });
}

export async function POST(req: NextRequest, { params }: { params: { action: string } }) {
  if (!isConfigured()) return NextResponse.json({ detail: "Set ENGINE_URL, ENGINE_TOKEN and SESSION_SECRET." }, { status: 500 });
  if (!["signup", "verify", "login", "google"].includes(params.action)) return NextResponse.json({ detail: "Not found." }, { status: 404 });
  const r = await fetch(`${process.env.ENGINE_URL!.replace(/\/$/, "")}/api/auth/${params.action}`, {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.ENGINE_TOKEN}` }, body: await req.text(),
  }).catch(() => null);
  if (!r) return NextResponse.json({ detail: "Cannot reach the engine." }, { status: 502 });
  const data = await r.json().catch(() => ({}));
  const res = NextResponse.json(data, { status: r.status });
  if (r.ok && data.email) res.cookies.set(SESSION_COOKIE, await createSession(data.email), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_SECONDS });
  return res;
}

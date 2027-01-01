import { NextRequest, NextResponse } from "next/server";
import { isAllowed } from "@/lib/allow";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Server-side proxy. The browser only ever talks to this route. The engine address and token stay on the server,
 * the call is checked against an allowlist, and engine auth failures are never passed through verbatim.
 */
async function handle(req: NextRequest, ctx: { params: { path: string[] } }) {
  const user = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ detail: "Please sign in again." }, { status: 401 });
  const path = ctx.params.path.join("/");
  if (!isAllowed(req.method, path)) return NextResponse.json({ detail: "Not allowed." }, { status: 404 });
  if (req.method !== "GET") {
    const origin = req.headers.get("origin");
    if (req.headers.get("x-requested-with") !== "fetch" || (origin && new URL(origin).host !== req.headers.get("host"))) {
      return NextResponse.json({ detail: "Request blocked." }, { status: 403 });
    }
  }
  const base = (process.env.ENGINE_URL ?? "").replace(/\/+$/, "");
  const token = process.env.ENGINE_TOKEN ?? "";
  if (!base || !token) return NextResponse.json({ detail: "The server is not configured." }, { status: 500 });

  const body = req.method === "GET" ? undefined : (await req.text()).slice(0, 20_000);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25_000);
  try {
    // Only GET keeps its query string, and only the simple key=value pairs the audit filters use.
    const query = req.method === "GET" && /^[\w=&%.:-]{0,200}$/.test(req.nextUrl.search.slice(1)) ? req.nextUrl.search : "";
    const up = await fetch(`${base}/api/${path}${query}`, { method: req.method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-User": user }, body, signal: ctl.signal, cache: "no-store" });
    if (up.status === 401) return NextResponse.json({ detail: "The engine refused the connection. Check that ENGINE_TOKEN matches on both sides." }, { status: 502 });
    return new NextResponse(await up.text(), { status: up.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ detail: "Cannot reach the trading engine. Check that it is running." }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}

export { handle as GET, handle as POST, handle as PUT };

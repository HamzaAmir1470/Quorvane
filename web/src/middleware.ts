import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

const PUBLIC = [/^\/login$/, /^\/welcome$/, /^\/(legal|terms|privacy|risk|pricing)$/, /^\/(robots\.txt|sitemap\.xml|manifest\.webmanifest|icon\.svg)$/, /^\/\.well-known\/assetlinks\.json$/, /^\/(opengraph|twitter)-image/, /^\/api\/auth\//, /^\/_next\//, /^\/favicon/];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();
  if (await verifySession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ detail: "Please sign in again." }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = pathname === "/" ? "/welcome" : "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };

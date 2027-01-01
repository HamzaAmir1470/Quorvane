import { jwtVerify, SignJWT } from "jose";

export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-session" : "session";
export const SESSION_SECONDS = 60 * 60 * 12;

function key(): Uint8Array {
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
}

export function isConfigured(): boolean {
  return (process.env.SESSION_SECRET ?? "").length >= 32 && !!process.env.ENGINE_URL && (process.env.ENGINE_TOKEN ?? "").length >= 16;
}

export async function createSession(email: string): Promise<string> {
  return new SignJWT({ sub: email }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${SESSION_SECONDS}s`).sign(key());
}

export async function verifySession(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try { const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] }); return payload.sub?.includes("@") ? payload.sub : null; } catch { return null; }
}

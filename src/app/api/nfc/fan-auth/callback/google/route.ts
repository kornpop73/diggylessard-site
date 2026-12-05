import { NextResponse, type NextRequest } from "next/server";
import { cookieName, exchangeCode, FAN_GOOGLE_PROVIDER, readPending, stateMatches } from "@/lib/fan-google";
import { validToken } from "@/lib/nfc-core";
import { claimTagWithIdentity, tagStatus } from "@/lib/nfc-db";
import { fanGoogle } from "@/lib/nfc-fan-google";
import { privateHeaders } from "@/lib/nfc-http";

const headers = { ...privateHeaders, "Referrer-Policy": "no-referrer" };

function finish(baseURL: string, name: string, path: string) {
  const response = NextResponse.redirect(new URL(path, baseURL), { status: 303, headers });
  // One attempt per cookie: always clear it, whatever the outcome.
  response.cookies.set(name, "", { httpOnly: true, secure: baseURL.startsWith("https://"), sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}

export async function GET(request: NextRequest) {
  const config = fanGoogle();
  if (!config) return new NextResponse("Google sign-in is not available.", { status: 503, headers });
  const name = cookieName(config.baseURL);
  const pending = readPending(config, request.cookies.get(name)?.value);
  if (!pending || !validToken(pending.token)) {
    const response = new NextResponse("This sign-in has expired. Tap your NFC tag again to continue.", { status: 400, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
    response.cookies.set(name, "", { path: "/", maxAge: 0, secure: config.baseURL.startsWith("https://") });
    return response;
  }
  const tagPath = `/nfc/${pending.token}`;
  const query = request.nextUrl.searchParams;
  if (!stateMatches(pending, query.get("state"))) return finish(config.baseURL, name, `${tagPath}?google=failed`);
  if (query.get("error")) return finish(config.baseURL, name, `${tagPath}?google=cancelled`);
  const code = query.get("code");
  if (!code) return finish(config.baseURL, name, `${tagPath}?google=failed`);
  try {
    const fan = await exchangeCode(config, pending, code);
    if (!fan) return finish(config.baseURL, name, `${tagPath}?google=unverified`);
    if (await claimTagWithIdentity(pending.token, FAN_GOOGLE_PROVIDER, fan, pending.instagram)) return finish(config.baseURL, name, `${tagPath}?claimed=1`);
    const status = await tagStatus(pending.token);
    return finish(config.baseURL, name, `${tagPath}?google=${status === "submitted" ? "taken" : "unavailable"}`);
  } catch { return finish(config.baseURL, name, `${tagPath}?google=failed`); }
}

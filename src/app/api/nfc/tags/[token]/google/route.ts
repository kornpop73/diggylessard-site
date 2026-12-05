import { cookieName, instagramInput, PENDING_TTL_SECONDS, startClaim } from "@/lib/fan-google";
import { validToken } from "@/lib/nfc-core";
import { rateLimit, tagStatus } from "@/lib/nfc-db";
import { fanGoogle } from "@/lib/nfc-fan-google";
import { json, sameOrigin, smallJson } from "@/lib/nfc-http";

// Starts a Google sign-in bound to this one tag. The signed, HttpOnly cookie
// carries state, PKCE verifier, nonce, the tag and the fan's optional Instagram;
// only the browser that started here can complete the claim at the callback.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const { token } = await params;
  if (!validToken(token)) return json({ error: "Invalid tag link." }, 404);
  const config = fanGoogle();
  if (!config) return json({ error: "Google sign-in is not available right now. You can sign up with your email instead." }, 503);
  const host = new URL(config.baseURL).host;
  if (host !== request.headers.get("host")) return json({ error: `Open this tag on ${host} to continue with Google.` }, 409);
  let input;
  try { input = await smallJson(request); } catch { return json({ error: "Invalid request." }, 400); }
  const instagram = instagramInput(input?.instagram);
  if (input?.acceptUpdates !== true) return json({ error: "Agree to email updates to sign up." }, 400);
  if (instagram === undefined) return json({ error: "Instagram handles can have up to 30 letters, numbers, periods or underscores." }, 400);
  try {
    if (!await rateLimit(request, "fan-google", 20)) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    if (await tagStatus(token) !== "new") return json({ error: "This tag cannot accept a new signup." }, 409);
    const { cookie, url } = startClaim(config, token, instagram);
    const response = json({ url });
    response.cookies.set(cookieName(config.baseURL), cookie, {
      httpOnly: true, secure: config.baseURL.startsWith("https://"), sameSite: "lax", path: "/", maxAge: PENDING_TTL_SECONDS,
    });
    return response;
  } catch { return json({ error: "Couldn’t start Google sign-in. Please try again later." }, 503); }
}

// Tag-bound Google sign-in for public fans. Deliberately separate from the
// Diggy Dash admin auth: its own OAuth client (FAN_GOOGLE_*), its own callback
// path, no persisted session and no stored Google tokens. Pure functions take
// their configuration so tests can exercise them without Next or a network.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const FAN_GOOGLE_CALLBACK_PATH = "/api/nfc/fan-auth/callback/google";
export const FAN_GOOGLE_PROVIDER = "google";
export const PENDING_TTL_SECONDS = 10 * 60;
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

export type FanGoogleConfig = { clientId: string; clientSecret: string; baseURL: string; secret: string };
export type PendingClaim = { state: string; verifier: string; nonce: string; token: string; instagram: string | null; expiresAt: number };
export type GoogleFan = { subject: string; email: string; name: string | null };

export function fanGoogleConfig(env: Record<string, string | undefined>): FanGoogleConfig | null {
  const clientId = env.FAN_GOOGLE_CLIENT_ID, clientSecret = env.FAN_GOOGLE_CLIENT_SECRET;
  const baseURL = env.NFC_AUTH_BASE_URL, root = env.NFC_AUTH_SECRET;
  if (!clientId || !clientSecret || !baseURL || !root || root.length < 32) return null;
  // Derived key: a fan OAuth cookie can never be confused with admin auth material.
  return { clientId, clientSecret, baseURL, secret: createHmac("sha256", root).update("diggy-fan-google-oauth-v1").digest("base64url") };
}

export function callbackURL(baseURL: string) { return new URL(FAN_GOOGLE_CALLBACK_PATH, baseURL).href; }

/** The OAuth cookie must be set on the same host Google redirects back to. */
export function cookieName(baseURL: string) {
  return new URL(baseURL).protocol === "https:" ? "__Host-diggy_fan_oauth" : "diggy_fan_oauth";
}

const random = () => randomBytes(32).toString("base64url");
const sign = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("base64url");

function sameText(a: string, b: string) {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function instagramInput(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const handle = value.trim().replace(/^@/, "");
  if (!handle) return null;
  return /^[A-Za-z0-9_.]{1,30}$/.test(handle) ? handle : undefined;
}

export function startClaim(config: FanGoogleConfig, token: string, instagram: string | null, now = Date.now()) {
  const pending: PendingClaim = { state: random(), verifier: random(), nonce: random(), token, instagram, expiresAt: now + PENDING_TTL_SECONDS * 1000 };
  const payload = Buffer.from(JSON.stringify(pending)).toString("base64url");
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: callbackURL(config.baseURL), response_type: "code",
    scope: "openid email profile", state: pending.state, nonce: pending.nonce,
    code_challenge: createHash("sha256").update(pending.verifier).digest("base64url"), code_challenge_method: "S256",
    prompt: "select_account", access_type: "online",
  }).toString();
  return { pending, cookie: `${payload}.${sign(config.secret, payload)}`, url: url.href };
}

export function readPending(config: FanGoogleConfig, cookie: string | undefined, now = Date.now()): PendingClaim | null {
  if (!cookie) return null;
  const [payload, signature, extra] = cookie.split(".");
  if (!payload || !signature || extra !== undefined || !sameText(signature, sign(config.secret, payload))) return null;
  try {
    const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as PendingClaim;
    if (typeof value.expiresAt !== "number" || value.expiresAt <= now) return null;
    if (![value.state, value.verifier, value.nonce, value.token].every(part => typeof part === "string" && part.length > 0)) return null;
    return value;
  } catch { return null; }
}

export function stateMatches(pending: PendingClaim, state: string | null) {
  return typeof state === "string" && sameText(pending.state, state);
}

function cleanName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 100).trim();
  return name || null;
}

/**
 * Validates ID token claims. The token is received directly from Google's token
 * endpoint over TLS in exchange for a one-time code + PKCE verifier, which OIDC
 * Core §3.1.3.7 accepts in place of signature verification.
 */
export function verifyIdToken(idToken: unknown, expected: { clientId: string; nonce: string; now?: number }): GoogleFan | null {
  if (typeof idToken !== "string") return null;
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;
  let claims: Record<string, unknown>;
  try { claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); } catch { return null; }
  const now = Math.floor((expected.now ?? Date.now()) / 1000);
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!ISSUERS.has(String(claims.iss))) return null;
  if (!audience.includes(expected.clientId)) return null;
  if (audience.length > 1 && claims.azp !== expected.clientId) return null;
  if (typeof claims.exp !== "number" || claims.exp <= now) return null;
  if (typeof claims.iat !== "number" || claims.iat > now + 300) return null;
  if (typeof claims.nonce !== "string" || !sameText(claims.nonce, expected.nonce)) return null;
  if (typeof claims.sub !== "string" || !/^[\x21-\x7e]{1,255}$/.test(claims.sub)) return null;
  if (claims.email_verified !== true || typeof claims.email !== "string") return null;
  const email = claims.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { subject: claims.sub, email, name: cleanName(claims.name) ?? cleanName(claims.given_name) };
}

export async function exchangeCode(config: FanGoogleConfig, pending: PendingClaim, code: string, fetcher: typeof fetch = fetch): Promise<GoogleFan | null> {
  const response = await fetcher(TOKEN_URL, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code", code, code_verifier: pending.verifier,
      client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: callbackURL(config.baseURL),
    }),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const body = await response.json().catch(() => null) as { id_token?: unknown } | null;
  return verifyIdToken(body?.id_token, { clientId: config.clientId, nonce: pending.nonce });
}

/** Identity columns on nfc_fans. Kept in step with db/nfc.sql (asserted by tests). */
export const FAN_IDENTITY_MIGRATION = `
ALTER TABLE nfc_fans DROP CONSTRAINT IF EXISTS nfc_fans_email_verified_check;
ALTER TABLE nfc_fans ADD COLUMN IF NOT EXISTS identity_provider text;
ALTER TABLE nfc_fans ADD COLUMN IF NOT EXISTS identity_subject text;
ALTER TABLE nfc_fans DROP CONSTRAINT IF EXISTS nfc_fans_identity_check;
ALTER TABLE nfc_fans ADD CONSTRAINT nfc_fans_identity_check CHECK ((identity_provider IS NULL AND identity_subject IS NULL) OR (identity_provider IS NOT NULL AND identity_subject IS NOT NULL AND identity_provider ~ '^[a-z][a-z0-9_-]{1,31}$' AND length(identity_subject) BETWEEN 1 AND 255));
ALTER TABLE nfc_fans DROP CONSTRAINT IF EXISTS nfc_fans_verified_identity_check;
ALTER TABLE nfc_fans ADD CONSTRAINT nfc_fans_verified_identity_check CHECK (email_verified = false OR identity_provider IS NOT NULL);
CREATE INDEX IF NOT EXISTS nfc_fans_identity_idx ON nfc_fans(identity_provider, identity_subject) WHERE identity_provider IS NOT NULL;
`;

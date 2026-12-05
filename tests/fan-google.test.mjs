import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { callbackURL, cookieName, exchangeCode, fanGoogleConfig, FAN_IDENTITY_MIGRATION, instagramInput, readPending, startClaim, stateMatches, verifyIdToken } from "../src/lib/fan-google.ts";
import { tokenHash } from "../src/lib/nfc-core.ts";

const env = { FAN_GOOGLE_CLIENT_ID: "fan-client.apps.googleusercontent.com", FAN_GOOGLE_CLIENT_SECRET: "fan-secret", NFC_AUTH_BASE_URL: "https://www.diggylessard.com", NFC_AUTH_SECRET: "x".repeat(40) };
const config = fanGoogleConfig(env);
const token = "a".repeat(64);
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const jwt = claims => `${b64({ alg: "RS256" })}.${b64(claims)}.signature`;
const now = Date.UTC(2026, 11, 5, 12);
const claims = (nonce, patch = {}) => ({ iss: "https://accounts.google.com", aud: env.FAN_GOOGLE_CLIENT_ID, sub: "110169484474386276334", email: "Fan@Example.com", email_verified: true, name: "Fan Name", nonce, iat: now / 1000 - 10, exp: now / 1000 + 3600, ...patch });

test("fan Google uses only the FAN_GOOGLE client, never the admin GOOGLE client", () => {
  assert.equal(fanGoogleConfig({ ...env, FAN_GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_ID: "admin" }), null);
  assert.equal(fanGoogleConfig({ ...env, NFC_AUTH_SECRET: "short" }), null);
  assert.notEqual(config.secret, env.NFC_AUTH_SECRET);
  assert.equal(callbackURL(env.NFC_AUTH_BASE_URL), "https://www.diggylessard.com/api/nfc/fan-auth/callback/google");
  assert.equal(cookieName(env.NFC_AUTH_BASE_URL), "__Host-diggy_fan_oauth");
  assert.equal(cookieName("http://127.0.0.1:3150"), "diggy_fan_oauth");
});

test("authorization request uses state, nonce, S256 PKCE and the fan callback", () => {
  const { pending, url } = startClaim(config, token, "fan.name", now);
  const params = new URL(url).searchParams;
  assert.equal(new URL(url).origin, "https://accounts.google.com");
  assert.equal(params.get("client_id"), env.FAN_GOOGLE_CLIENT_ID);
  assert.equal(params.get("redirect_uri"), "https://www.diggylessard.com/api/nfc/fan-auth/callback/google");
  assert.deepEqual(params.get("scope").split(" ").sort(), ["email", "openid", "profile"]);
  assert.equal(params.get("state"), pending.state);
  assert.equal(params.get("nonce"), pending.nonce);
  assert.equal(params.get("code_challenge_method"), "S256");
  assert.equal(params.get("code_challenge"), createHash("sha256").update(pending.verifier).digest("base64url"));
  assert.ok(!url.includes(token) && !url.includes(pending.verifier), "tag token and verifier never leave the browser cookie");
});

test("pending cookie binds the claim to one tag and resists tampering, replay of other state, and expiry", () => {
  const { pending, cookie } = startClaim(config, token, null, now);
  assert.deepEqual(readPending(config, cookie, now + 1000), pending);
  assert.equal(stateMatches(pending, pending.state), true);
  assert.equal(stateMatches(pending, "other"), false);
  assert.equal(stateMatches(pending, null), false);
  assert.equal(readPending(config, cookie, now + 11 * 60 * 1000), null);
  const [payload, signature] = cookie.split(".");
  const forged = b64({ ...pending, token: "b".repeat(64) });
  assert.equal(readPending(config, `${forged}.${signature}`, now), null);
  assert.equal(readPending(fanGoogleConfig({ ...env, NFC_AUTH_SECRET: "y".repeat(40) }), cookie, now), null);
  assert.equal(readPending(config, `${payload}.${signature}.x`, now), null);
  assert.equal(readPending(config, undefined, now), null);
});

test("ID token claims must match issuer, fan audience, nonce, expiry and a verified email", () => {
  const nonce = "n".repeat(43);
  assert.deepEqual(verifyIdToken(jwt(claims(nonce)), { clientId: env.FAN_GOOGLE_CLIENT_ID, nonce, now }), { subject: "110169484474386276334", email: "fan@example.com", name: "Fan Name" });
  for (const patch of [{ iss: "https://evil.example" }, { aud: "admin-client" }, { nonce: "other" }, { exp: now / 1000 - 1 }, { email_verified: false }, { email_verified: "true" }, { email: "not-an-email" }, { sub: "" }, { sub: undefined }, { iat: now / 1000 + 3600 }, { aud: [env.FAN_GOOGLE_CLIENT_ID, "x"], azp: "x" }])
    assert.equal(verifyIdToken(jwt(claims(nonce, patch)), { clientId: env.FAN_GOOGLE_CLIENT_ID, nonce, now }), null, JSON.stringify(patch));
  assert.equal(verifyIdToken("garbage", { clientId: env.FAN_GOOGLE_CLIENT_ID, nonce, now }), null);
  const named = verifyIdToken(jwt(claims(nonce, { name: "  \u0007" + "N".repeat(150), given_name: "Given" })), { clientId: env.FAN_GOOGLE_CLIENT_ID, nonce, now });
  assert.equal(named.name.length, 100);
  assert.equal(verifyIdToken(jwt(claims(nonce, { name: undefined })), { clientId: env.FAN_GOOGLE_CLIENT_ID, nonce, now }).name, null);
});

test("code exchange sends the PKCE verifier and fan client credentials to Google's token endpoint", async () => {
  const { pending } = startClaim(config, token, null);
  let request;
  const fetcher = async (url, init) => { request = { url, body: new URLSearchParams(init.body) }; return Response.json({ id_token: jwt(claims(pending.nonce, { iat: Date.now() / 1000, exp: Date.now() / 1000 + 600 })) }); };
  const fan = await exchangeCode(config, pending, "one-time-code", fetcher);
  assert.equal(fan.email, "fan@example.com");
  assert.equal(request.url, "https://oauth2.googleapis.com/token");
  assert.equal(request.body.get("code_verifier"), pending.verifier);
  assert.equal(request.body.get("client_id"), env.FAN_GOOGLE_CLIENT_ID);
  assert.equal(request.body.get("redirect_uri"), callbackURL(env.NFC_AUTH_BASE_URL));
  assert.equal(await exchangeCode(config, pending, "bad", async () => new Response("{}", { status: 400 })), null);
});

test("instagram stays optional and validated", () => {
  assert.equal(instagramInput(undefined), null);
  assert.equal(instagramInput(""), null);
  assert.equal(instagramInput(" @fan.name "), "fan.name");
  assert.equal(instagramInput("https://instagram.com/x"), undefined);
  assert.equal(instagramInput(["x"]), undefined);
});

test("schema migration is idempotent, kept in db/nfc.sql, and claims only active unclaimed tags with verified identity", async () => {
  const schema = await readFile(new URL("../db/nfc.sql", import.meta.url), "utf8");
  for (const line of FAN_IDENTITY_MIGRATION.trim().split("\n")) assert.ok(schema.includes(line), line);
  const db = new PGlite();
  try {
    // Start from the production shape: the original constraint forbade verified email.
    await db.exec(schema.slice(0, schema.indexOf("-- Provider-verified fan identity")));
    await assert.rejects(db.exec("INSERT INTO nfc_tags (id,token_hash) VALUES (gen_random_uuid(),'" + tokenHash("c".repeat(64)) + "'); INSERT INTO nfc_fans (tag_id,email,disclosure,disclosure_version,email_verified) SELECT id,'a@b.co','d','v',true FROM nfc_tags"));
    await db.exec(schema);
    await db.exec(schema);
    const active = "00000000-0000-4000-8000-000000000001", inactive = "00000000-0000-4000-8000-000000000002";
    await db.query("INSERT INTO nfc_tags (id,token_hash) VALUES ($1,$2)", [active, tokenHash(token)]);
    await db.query("INSERT INTO nfc_tags (id,token_hash,active) VALUES ($1,$2,false)", [inactive, tokenHash("b".repeat(64))]);
    // Same statement as claimTagWithIdentity in src/lib/nfc-db.ts.
    const claim = (t, sub, email) => db.query(`WITH eligible AS (SELECT id FROM nfc_tags WHERE token_hash = $1 AND active = true FOR SHARE)
      INSERT INTO nfc_fans (tag_id, name, email, instagram, disclosure, disclosure_version, email_verified, identity_provider, identity_subject)
      SELECT id, 'Fan', $3, null, 'd', 'v', true, 'google', $2 FROM eligible WHERE true ON CONFLICT (tag_id) DO NOTHING RETURNING tag_id`, [tokenHash(t), sub, email]);
    const results = await Promise.all([claim(token, "sub-1", "one@example.com"), claim(token, "sub-2", "two@example.com")]);
    assert.equal(results.reduce((sum, r) => sum + r.rows.length, 0), 1);
    assert.equal((await claim("b".repeat(64), "sub-3", "three@example.com")).rows.length, 0, "inactive tags cannot be claimed");
    const [row] = (await db.query("SELECT email_verified, identity_provider, identity_subject FROM nfc_fans")).rows;
    assert.deepEqual(row, { email_verified: true, identity_provider: "google", identity_subject: row.identity_subject });
    assert.ok(["sub-1", "sub-2"].includes(row.identity_subject));
    await assert.rejects(db.query("UPDATE nfc_fans SET identity_subject = NULL"));
    await assert.rejects(db.query("UPDATE nfc_fans SET identity_provider = 'Bad Provider!'"));
  } finally { await db.close(); }
});

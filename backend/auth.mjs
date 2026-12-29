// The site's own session and Google sign-in fallback handlers. They run only
// when handleShipsiteAuth (lib/shipsite-auth.mjs, the platform broker) is not
// bound to a bridge pair and returns null — the broker module owns these same
// routes when it is mounted. Sessions live in shipsite_sessions, written with
// the same columns the auth module uses, so sessions survive binding and
// unbinding: token_hash is the SHA-256 hex of the shipsite_session token.

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extraHeaders },
  });
}

function hex(bytes) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return hex(bytes);
}

function cookies(request) {
  const out = {};
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export async function sessionRow(request, env) {
  if (!env.DB) return null;
  const token = cookies(request).shipsite_session;
  if (!token || token.length < 16) return null;
  const tokenHash = await sha256Hex(token);
  try {
    const row = await env.DB.prepare(
      "SELECT id, token_hash, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash=? LIMIT 1",
    ).bind(tokenHash).first();
    if (!row) return null;
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return null;
    return row;
  } catch {
    return null;
  }
}

export async function sessionFromRequest(request, env) {
  const row = await sessionRow(request, env);
  if (!row) return null;
  let name = null;
  let picture = null;
  try {
    const identity = await env.DB.prepare("SELECT name, picture FROM shipsite_auth_identities WHERE user_sub=? LIMIT 1")
      .bind(row.user_sub).first();
    if (identity) { name = identity.name || null; picture = identity.picture || null; }
  } catch { /* identities optional */ }
  const plan = await accountTier(env, row);
  return {
    signedIn: true,
    row,
    user: { email: row.user_email, name: name || row.user_email?.split("@")[0] || null, picture },
    sub: row.user_sub,
    email: row.user_email,
    plan: plan.tier,
    subscription: plan.subscription,
  };
}

async function accountTier(env, row) {
  try {
    const now = new Date().toISOString();
    const plan = await env.DB.prepare(
      `SELECT tier FROM shipsite_plans WHERE project_id=? AND (user_sub=? OR user_email=?)
         AND status='active' AND (current_period_end IS NULL OR current_period_end > ?)
       ORDER BY updated_at DESC LIMIT 1`,
    ).bind(env.SHIPSITE_PROJECT_ID || "", row.user_sub ?? "", row.user_email ?? "", now).first();
    if (plan?.tier && plan.tier !== "free") return { tier: plan.tier, subscription: true };
  } catch { /* entitlements optional */ }
  return { tier: "free", subscription: false };
}

function wantsJson(request) {
  const mode = request.headers.get("sec-fetch-mode") || "";
  if (mode === "navigate") return false;
  if (mode === "cors" || mode === "same-origin" || mode === "fetch") return true;
  return (request.headers.get("accept") || "").includes("application/json");
}

const SESSION_COOKIE_ATTRS = "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000";
const CLEAR_SESSION_COOKIE = "shipsite_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
const CLEAR_HINT_COOKIE = "shipsite_session_hint=; Path=/; SameSite=Lax; Max-Age=0";

/** GET /api/auth/me */
export async function handleMe(request, env) {
  const session = await sessionFromRequest(request, env);
  if (!session) return json({ signedIn: false }, 401);
  return json({
    signedIn: true,
    user: session.user,
    plan: session.plan,
    subscription: session.subscription,
  });
}

/** POST (and GET for browser navigation) /api/auth/logout */
export async function handleLogout(request, env) {
  const row = await sessionRow(request, env);
  if (row && env.DB) {
    try { await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash=?").bind(row.token_hash).run(); } catch { /* best effort */ }
  }
  const headers = { "Set-Cookie": [CLEAR_SESSION_COOKIE, CLEAR_HINT_COOKIE] };
  if (wantsJson(request)) return json({ ok: true, signedOut: true }, 200, headers);
  return new Response(null, { status: 303, headers: { ...headers, Location: "/" } });
}

/** GET /api/auth/config */
export async function handleAuthConfig(request, env) {
  const clientId = typeof env.GOOGLE_CLIENT_ID === "string" && env.GOOGLE_CLIENT_ID.trim() ? env.GOOGLE_CLIENT_ID.trim() : null;
  return json({ available: Boolean(clientId), clientId, broker: false }, 200, { "cache-control": "no-store" });
}

/** GET /api/auth/google/start — direct OAuth fallback when no broker is bound. */
export async function handleGoogleStart(request, env) {
  const clientId = typeof env.GOOGLE_CLIENT_ID === "string" && env.GOOGLE_CLIENT_ID.trim() ? env.GOOGLE_CLIENT_ID.trim() : null;
  if (!clientId) {
    // Sign-in unavailable on this site — never a dead link.
    if (wantsJson(request)) return json({ error: "signin_unavailable" }, 409);
    return new Response(null, { status: 303, headers: { Location: "/?signin=unavailable" } });
  }
  const origin = new URL(request.url).origin;
  const state = randomToken();
  const redirectUri = origin + "/api/auth/google/callback"; // same-origin, exact
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.searchParams.set("client_id", clientId);
  auth.searchParams.set("redirect_uri", redirectUri);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("scope", "openid email profile");
  auth.searchParams.set("state", state);
  auth.searchParams.set("prompt", "select_account");
  const cookie = `shipsite_oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
  if (wantsJson(request)) return json({ url: auth.toString() }, 200, { "Set-Cookie": cookie });
  return new Response(null, { status: 302, headers: { Location: auth.toString(), "Set-Cookie": cookie, "Cache-Control": "no-store" } });
}

function decodeIdToken(idToken) {
  try {
    const part = String(idToken).split(".")[1];
    const norm = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = norm + "=".repeat((4 - (norm.length % 4)) % 4);
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

/** GET /api/auth/google/callback — a failed callback never creates a session. */
export async function handleGoogleCallback(request, env) {
  const url = new URL(request.url);
  const fail = (code) => {
    if (wantsJson(request)) return json({ error: "signin_failed", reason: code }, 400);
    return new Response(null, { status: 303, headers: { Location: `/?signin=error&reason=${code}`, "Set-Cookie": "shipsite_oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" } });
  };
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expectedState = cookies(request).shipsite_oauth_state;
  const clientId = typeof env.GOOGLE_CLIENT_ID === "string" && env.GOOGLE_CLIENT_ID.trim() ? env.GOOGLE_CLIENT_ID.trim() : null;
  const clientSecret = typeof env.GOOGLE_CLIENT_SECRET === "string" && env.GOOGLE_CLIENT_SECRET.trim() ? env.GOOGLE_CLIENT_SECRET.trim() : null;
  if (!code || !state || !expectedState || state !== expectedState) return fail("state_mismatch");
  if (!clientId || !clientSecret) return fail("provider_unconfigured");
  const redirectUri = url.origin + "/api/auth/google/callback";

  let tokens;
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code",
      }).toString(),
    });
    if (!response.ok) return fail("token_exchange");
    tokens = await response.json();
  } catch {
    return fail("token_exchange");
  }
  const claims = tokens?.id_token ? decodeIdToken(tokens.id_token) : null;
  if (!claims?.sub || claims.aud !== clientId || !claims.email || claims.email_verified === false) return fail("invalid_id_token");

  if (!env.DB) return fail("storage_unavailable");
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(randomToken(), tokenHash, claims.sub, claims.email, expires, now),
      env.DB.prepare(
        "INSERT INTO shipsite_auth_identities (user_sub, name, picture, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_sub) DO UPDATE SET name=excluded.name, picture=excluded.picture, updated_at=excluded.updated_at",
      ).bind(claims.sub, claims.name || null, claims.picture || null, now),
    ]);
  } catch {
    return fail("storage_failed");
  }
  const setSession = `shipsite_session=${token}${SESSION_COOKIE_ATTRS}`;
  const hint = `shipsite_session_hint=${encodeURIComponent(claims.email)}; Path=/; SameSite=Lax; Max-Age=2592000`;
  const clearState = "shipsite_oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
  if (wantsJson(request)) return json({ ok: true, signedIn: true }, 200, { "Set-Cookie": [setSession, hint, clearState] });
  return new Response(null, { status: 303, headers: { Location: "/?signin=success", "Set-Cookie": [setSession, hint, clearState].join(", ") } });
}

/** Dispatch the site's own auth routes (fallback when the broker is unbound). */
export async function handleAuthRoutes(request, env) {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  if (pathname === "/api/auth/me" && request.method === "GET") return handleMe(request, env);
  if (pathname === "/api/auth/logout" && (request.method === "POST" || request.method === "GET")) return handleLogout(request, env);
  if (pathname === "/api/auth/config" && request.method === "GET") return handleAuthConfig(request, env);
  if (pathname === "/api/auth/google/start" && request.method === "GET") return handleGoogleStart(request, env);
  if (pathname === "/api/auth/google/callback" && request.method === "GET") return handleGoogleCallback(request, env);
  return null;
}

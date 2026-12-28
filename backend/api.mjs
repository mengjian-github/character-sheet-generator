// First-party JSON endpoints: contact form storage and kit event ingestion.
// Both write only to the site's own D1 binding (DB) and never echo stored data.

const SERVER_ONLY_EVENTS = new Set([
  "checkout_started",
  "checkout_error",
  "purchase",
  "refund",
]);
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
const HEX = "0123456789abcdef";

const buckets = new Map();

function hex16() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += HEX[b >> 4] + HEX[b & 15];
  return out;
}

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

async function readJsonBody(request, maxBytes = 32768) {
  const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const length = Number(request.headers.get("content-length") || 0);
  if (length > maxBytes) return { error: "too_large", status: 413 };
  if (type !== "application/json" && type !== "text/plain") {
    return { error: "unsupported_media_type", status: 415 };
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) return { error: "too_large", status: 413 };
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "invalid_body", status: 400 };
    return { data };
  } catch {
    return { error: "invalid_json", status: 400 };
  }
}

function visitorKey(request) {
  return (
    request.headers.get("x-shipsite-qa-visit") ||
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "anon"
  );
}

function allowHit(key, limit, windowMs) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now - entry.start > windowMs) {
    buckets.set(key, { start: now, count: 1 });
    if (buckets.size > 2000) {
      for (const [k, v] of buckets) if (now - v.start > windowMs) buckets.delete(k);
    }
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

function cleanPath(value, fallback = "/") {
  if (typeof value !== "string" || !value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  return value.split(/[?#]/)[0].slice(0, 200) || "/";
}

async function handleContact(request, env) {
  const parsed = await readJsonBody(request, 16384);
  if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.status);
  const data = parsed.data;
  if (data.website || data.company_website) return json({ ok: true });
  if (request.headers.get("x-shipsite-probe") === "1") {
    // Probes still store a row when QA checks storage, marked as probe in payload.
  }
  const email = typeof data.email === "string" ? data.email.trim().slice(0, 200) : "";
  const message = typeof data.message === "string" ? data.message.trim().slice(0, 5000) : "";
  const name = typeof data.name === "string" ? data.name.trim().slice(0, 160) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: "invalid_email" }, 400);
  if (message.length < 2) return json({ ok: false, error: "invalid_message" }, 400);
  if (!allowHit("contact:" + visitorKey(request), 8, 60 * 60 * 1000)) {
    return json({ ok: false, error: "rate_limited" }, 429);
  }
  if (!env.DB) return json({ ok: false, error: "storage_unavailable" }, 503);
  const id = "msg_" + hex16();
  const path = cleanPath(data.path || request.headers.get("referer") ? safeRefererPath(request, data.path) : "/contact/");
  const payload = JSON.stringify({ name, email, message, path, probe: request.headers.get("x-shipsite-probe") === "1" ? 1 : undefined });
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)",
    ).bind(id, path, payload, new Date().toISOString()).run();
  } catch (err) {
    return json({ ok: false, error: "storage_failed" }, 500);
  }
  return json({ ok: true, stored: true, id }, 201);
}

function safeRefererPath(request, explicitPath) {
  if (typeof explicitPath === "string" && explicitPath.startsWith("/")) return cleanPath(explicitPath, "/contact/");
  try {
    return cleanPath(new URL(request.headers.get("referer") || "").pathname, "/contact/");
  } catch {
    return "/contact/";
  }
}

async function handleEvents(request, env) {
  const parsed = await readJsonBody(request, 16384);
  if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.status);
  const data = parsed.data;
  // Kit batch posts { events: [...] } from flush() as well as single objects from send().
  const list = Array.isArray(data.events) ? data.events.slice(0, 25) : [data];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const name = typeof item.name === "string" ? item.name : "";
    if (SERVER_ONLY_EVENTS.has(name)) return json({ ok: false, error: "server_only_event" }, 400);
  }
  if (!allowHit("events:" + visitorKey(request), 120, 60 * 1000)) {
    return json({ ok: false, error: "rate_limited" }, 429);
  }
  if (!env.DB) return json({ ok: false, error: "storage_unavailable" }, 503);
  const now = new Date().toISOString();
  const probeHeader = request.headers.get("x-shipsite-probe") === "1" || Boolean(request.headers.get("x-shipsite-qa-visit"));
  const statements = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const name = typeof item.name === "string" ? item.name : "";
    if (!EVENT_NAME_RE.test(name) || SERVER_ONLY_EVENTS.has(name)) continue;
    const props = item.props && typeof item.props === "object" && !Array.isArray(item.props) ? { ...item.props } : {};
    if (probeHeader) props.probe = 1;
    const cleanProps = {};
    for (const [k, v] of Object.entries(props).slice(0, 24)) {
      if (typeof v === "string") cleanProps[k] = v.slice(0, 120);
      else if (typeof v === "number" && Number.isFinite(v)) cleanProps[k] = v;
      else if (typeof v === "boolean") cleanProps[k] = v;
    }
    const path = cleanPath(item.path, "/");
    const sid = typeof item.sid === "string" && /^[a-f0-9]{16}$/.test(item.sid) ? item.sid : "";
    statements.push(
      env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind("evt_" + hex16(), name, path, JSON.stringify(cleanProps), now, sid),
    );
  }
  if (statements.length) {
    try {
      await env.DB.batch(statements);
    } catch {
      return json({ ok: false, error: "storage_failed" }, 500);
    }
  }
  return json({ ok: true, stored: statements.length }, 202);
}

export async function handleApiRoute(request, env) {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  if (pathname === "/api/_site/contact") {
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405, { allow: "POST" });
    return handleContact(request, env);
  }
  if (pathname === "/api/_site/events") {
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405, { allow: "POST" });
    return handleEvents(request, env);
  }
  return null;
}

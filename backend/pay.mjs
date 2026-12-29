// Stripe fulfillment shared by /api/pay/webhook (direct, signature-verified)
// and /api/pay/relay (verified by lib/shipsite-relay.mjs). fulfillStripeEvent
// receives an ALREADY VERIFIED event and does no signature or relay-secret
// checking itself.
//
// This site's sales are closed (pricing contract: offlineOnly, plans: []).
// No checkout session is ever created here, so fulfillment only ever runs on
// events Stripe sends for purchases made while sales were open, and every
// checkout attempt is rejected before a provider is touched.

import { sessionFromRequest } from "./auth.mjs";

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

async function hmacHex(keyText, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(keyText), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Stripe's scheme: v1 = HMAC-SHA256(secret, `${timestamp}.${rawBody}`).
export async function verifyStripeSignature(payload, header, secret, toleranceSeconds = 300) {
  if (!secret || typeof header !== "string") return false;
  const parts = Object.fromEntries(
    header.split(",").map((piece) => {
      const i = piece.indexOf("=");
      return i < 0 ? ["", ""] : [piece.slice(0, i).trim(), piece.slice(i + 1).trim()];
    }),
  );
  const timestamp = parts.t;
  const expected = await hmacHex(secret, `${timestamp}.${payload}`);
  return Number(timestamp) > 0 &&
    Math.abs(Date.now() / 1000 - Number(timestamp)) <= toleranceSeconds &&
    (parts.v1 || "").split(/(?=v1=)|\s+|,/).some((given) => given.startsWith("v1=") && timingSafeEqual(given.slice(3), expected)) ||
    timingSafeEqual(parts.v1 || "", expected);
}

function nowIso() {
  return new Date().toISOString();
}

// Period end for a subscription; falls back to the session's metadata or +1
// month of the current time when Stripe did not include one.
function periodEndFrom(session) {
  const sub = session.subscription_details ?? session.subscription ?? null;
  const seconds = typeof sub === "object" && sub?.current_period_end ? sub.current_period_end : null;
  if (seconds) return new Date(seconds * 1000).toISOString();
  const fromMeta = session.metadata?.shipsite_period_end;
  if (fromMeta) return fromMeta;
  const end = new Date();
  end.setUTCMonth(end.getUTCMonth() + 1);
  return end.toISOString();
}

/**
 * Fulfill an already verified Stripe event. Returns true when the event is
 * handled (or intentionally ignored without side effects), throws when a DB
 * write fails. Idempotent per Stripe event id AND per order effect.
 */
export async function fulfillStripeEvent(event, env) {
  if (!env.DB) throw new Error("db_unavailable");
  if (!event || typeof event !== "object" || typeof event.id !== "string") return false;
  const type = event.type || "";
  const handled = new Set([
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "checkout.session.expired",
    "charge.refunded",
    "customer.subscription.deleted",
  ]);
  if (!handled.has(type)) return true; // unrelated notification: acknowledge, no side effects

  // Dedupe by Stripe event id across webhook and relay.
  const seen = await env.DB.prepare("SELECT order_id FROM shipsite_fulfilled_events WHERE stripe_event_id=? LIMIT 1")
    .bind(event.id).first();
  if (seen) return true;

  const object = event.data?.object ?? {};
  let effect = null;

  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    effect = await grantCheckoutSession(object, event.livemode === true, env);
  } else if (type === "checkout.session.expired" || type === "checkout.session.async_payment_failed") {
    effect = await markOrder(object.metadata?.order_id || object.client_reference_id || object.id, "pending", env);
  } else if (type === "charge.refunded") {
    const orderId = object.metadata?.order_id || object.client_reference_id || null;
    effect = await refundOrder(orderId, object.payment_intent ?? null, object.amount_refunded ?? null, event.livemode === true, env);
  } else if (type === "customer.subscription.deleted") {
    effect = await deactivateSubscription(object.id, env);
  }

  await env.DB.prepare("INSERT INTO shipsite_fulfilled_events (stripe_event_id, order_id, kind, processed_at) VALUES (?, ?, ?, ?)")
    .bind(event.id, effect?.orderId ?? null, type, nowIso()).run();
  return true;
}

async function markOrder(orderId, status, env) {
  if (!orderId) return null;
  await env.DB.prepare("UPDATE shipsite_orders SET status=?, updated_at=? WHERE id=?").bind(status, nowIso(), orderId).run();
  return { orderId };
}

async function deactivateSubscription(subscriptionId, env) {
  if (!subscriptionId) return null;
  await env.DB.prepare("UPDATE shipsite_plans SET status='canceled', updated_at=? WHERE client_ref=? AND project_id=?")
    .bind(nowIso(), subscriptionId, env.SHIPSITE_PROJECT_ID).run();
  const row = await env.DB.prepare("SELECT order_id FROM shipsite_plans WHERE client_ref=? LIMIT 1").bind(subscriptionId).first();
  return { orderId: row?.order_id ?? null };
}

async function refundOrder(orderId, paymentIntentId, amountRefunded, livemode, env) {
  if (orderId) {
    const row = await env.DB.prepare("SELECT id, status FROM shipsite_orders WHERE id=? AND project_id=? LIMIT 1")
      .bind(orderId, env.SHIPSITE_PROJECT_ID).first();
    if (!row) return null; // not this project's order: no side effects
    await env.DB.prepare("UPDATE shipsite_orders SET status='refunded', updated_at=? WHERE id=?").bind(nowIso(), orderId).run();
    await env.DB.prepare("UPDATE shipsite_plans SET status='refunded', updated_at=? WHERE order_id=? AND project_id=?")
      .bind(nowIso(), orderId, env.SHIPSITE_PROJECT_ID).run();
    return { orderId };
  }
  if (paymentIntentId) {
    const row = await env.DB.prepare("SELECT id FROM shipsite_orders WHERE payment_intent_id=? AND project_id=? LIMIT 1")
      .bind(paymentIntentId, env.SHIPSITE_PROJECT_ID).first();
    if (row) {
      await env.DB.prepare("UPDATE shipsite_orders SET status='refunded', updated_at=? WHERE id=?").bind(nowIso(), row.id).run();
      await env.DB.prepare("UPDATE shipsite_plans SET status='refunded', updated_at=? WHERE order_id=? AND project_id=?")
        .bind(nowIso(), row.id, env.SHIPSITE_PROJECT_ID).run();
      return { orderId: row.id };
    }
  }
  return null;
}

// Grants a paid checkout session. The project metadata must match this site;
// conflicting project metadata is rejected without granting.
async function grantCheckoutSession(session, livemode, env) {
  const meta = session.metadata && typeof session.metadata === "object" ? session.metadata : {};
  const projectId = env.SHIPSITE_PROJECT_ID || "";
  if (projectId && meta.shipsite_project_id && meta.shipsite_project_id !== projectId) return null; // other site's checkout
  if (session.payment_status !== "paid") {
    // An unpaid session stays pending.
    return markOrder(meta.order_id || session.client_reference_id || null, "pending", env);
  }
  const orderId = meta.order_id || session.client_reference_id;
  if (!orderId) return null;
  const tier = meta.shipsite_tier_id || null;
  const subscriptionId = typeof session.subscription === "string" ? session.subscription : null;
  const existing = await env.DB.prepare("SELECT id, status, tier, user_email FROM shipsite_orders WHERE id=? AND project_id=? LIMIT 1")
    .bind(orderId, projectId).first();
  if (existing?.status === "refunded") return { orderId }; // never re-grant a refunded order
  const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : null;
  const email = session.customer_details?.email || session.customer_email || existing?.user_email || null;
  const userSub = existing ? null : meta.user_sub || null;
  const periodEnd = periodEndFrom(session);
  if (existing) {
    await env.DB.prepare(
      "UPDATE shipsite_orders SET status='paid', stripe_session_id=?, stripe_subscription_id=?, payment_intent_id=?, user_email=?, updated_at=? WHERE id=?",
    ).bind(session.id, subscriptionId, paymentIntentId, email, nowIso(), orderId).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO shipsite_orders (id, project_id, provider, mode, tier, period, amount_usd, currency, stripe_session_id, stripe_subscription_id, payment_intent_id, user_sub, user_email, status, metadata, created_at, updated_at)
       VALUES (?, ?, 'stripe', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?)`,
    ).bind(
      orderId, projectId, livemode ? "live" : "test", tier,
      typeof session.amount_total === "number" ? session.amount_total / 100 : null,
      session.currency || null, session.id, subscriptionId, paymentIntentId, userSub, email,
      JSON.stringify(meta), nowIso(), nowIso(),
    ).run();
  }
  // Entitlement: one row per subscription (or lifetime order), idempotent on
  // the same client_ref.
  const clientRef = subscriptionId || orderId;
  await env.DB.prepare(
    `INSERT INTO shipsite_plans (client_ref, project_id, order_id, tier, current_period_end, status, user_sub, user_email, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)
     ON CONFLICT(client_ref) DO UPDATE SET tier=excluded.tier, current_period_end=excluded.current_period_end,
       status='active', user_email=excluded.user_email, updated_at=excluded.updated_at`,
  ).bind(clientRef, projectId, orderId, tier, periodEnd, userSub, email, nowIso()).run();
  return { orderId, tier, clientRef };
}

/** The order/plan answer for the signed-in (or anonymous) visitor. */
export async function planStatus(request, env) {
  const session = await sessionFromRequest(request, env);
  const projectId = env.SHIPSITE_PROJECT_ID || null;
  if (!session?.signedIn || !env.DB) {
    return json({ signedIn: false, plan: "free", subscription: false, salesOpen: false, project: projectId, plans: [] });
  }
  const row = await env.DB.prepare(
    `SELECT tier, current_period_end, status FROM shipsite_plans
     WHERE project_id=? AND (user_sub=? OR user_email=?) AND status='active'
       AND (current_period_end IS NULL OR current_period_end > ?)
     ORDER BY updated_at DESC LIMIT 1`,
  ).bind(env.SHIPSITE_PROJECT_ID, session.user.sub, session.user.email || "", new Date().toISOString()).first();
  const paid = Boolean(row);
  return json({
    signedIn: true,
    plan: paid ? row.tier || "free" : "free",
    subscription: paid,
    current_period_end: row?.current_period_end ?? null,
    salesOpen: false,
    project: projectId,
    plans: [],
  });
}

/** Checkout attempts: this site's sales are closed, so every attempt rejects. */
export async function rejectCheckout(request, env) {
  const body = await request.json().catch(() => ({}));
  const tier = typeof body?.tier === "string" ? body.tier : null;
  const period = typeof body?.period === "string" ? body.period : null;
  const reason = !tier ? "unknown_plan" : !period ? "wrong_interval" : "missing_price";
  return json({ ok: false, error: "sales_closed", reason }, 403);
}

/** Direct Stripe webhook: verify the signature, then fulfill. */
export async function handlePayWebhook(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { allow: "POST" });
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return json({ received: false, error: "webhook_secret_missing" }, 400);
  const payload = await request.text();
  const ok = await verifyStripeSignature(payload, request.headers.get("stripe-signature") || "", secret);
  if (!ok) return json({ received: false, error: "invalid_signature" }, 400);
  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return json({ received: false, error: "invalid_payload" }, 400);
  }
  try {
    await fulfillStripeEvent(event, env);
  } catch (err) {
    console.error("pay-webhook-fulfill-failed:", err?.message ?? err);
    return json({ received: false, error: "fulfillment_failed" }, 500);
  }
  return json({ received: true });
}

/** Read-only setup/status report (owner-accounts.md). */
export async function payStatus(request, env) {
  const key = env.STRIPE_SECRET_KEY || "";
  const mode = /^sk_live_|^rk_live_/.test(key) ? "live" : key ? "test" : "setup";
  return json({ keysBound: Boolean(key), mode, project: env.SHIPSITE_PROJECT_ID || null, products: [] });
}

/** Site fallback when the platform relay module is unbound. */
export async function handlePayRoutes(request, env) {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "");
  if (pathname === "/api/pay/webhook") return handlePayWebhook(request, env);
  if (pathname === "/api/pay/plan") {
    if (request.method === "POST") return rejectCheckout(request, env);
    if (request.method === "GET") return planStatus(request, env);
    return json({ error: "method_not_allowed" }, 405, { allow: "GET, POST" });
  }
  if (pathname === "/api/pay/status") return payStatus(request, env);
  return null;
}

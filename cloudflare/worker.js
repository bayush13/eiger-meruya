/**
 * Cloudflare Worker — Monitoring Meruya API gateway
 *
 * Required Worker secrets/variables:
 * GAS_WEB_APP_URL  = deployed Apps Script Web App URL ending in /exec
 * GAS_API_SECRET   = same value as Apps Script MONITORING_API_SECRET
 * APP_ACCESS_PIN   = strong private PIN/password shared only with authorized staff
 * ALLOWED_ORIGIN   = https://bayush13.github.io
 *
 * Bind this Worker to a route such as monitoring-api.yourdomain.com/api/*
 * or use its workers.dev URL. Keep this endpoint protected by APP_ACCESS_PIN.
 */

const corsHeaders = (origin) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-App-PIN",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
});

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "https://bayush13.github.io";

    if (origin && origin !== allowedOrigin) {
      return new Response("Origin not allowed", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(allowedOrigin)
      });
    }

    const headers = corsHeaders(allowedOrigin);
    headers["Content-Type"] = "application/json; charset=utf-8";
    headers["Cache-Control"] = "no-store";

    if (request.method !== "POST") {
      return new Response(JSON.stringify({ success: false, message: "Method not allowed" }), {
        status: 405, headers
      });
    }

    if (!env.GAS_WEB_APP_URL || !env.GAS_API_SECRET || !env.APP_ACCESS_PIN) {
      return new Response(JSON.stringify({ success: false, message: "Worker belum dikonfigurasi." }), {
        status: 503, headers
      });
    }

    const suppliedPin = request.headers.get("X-App-PIN") || "";
    if (!constantTimeEqual(suppliedPin, env.APP_ACCESS_PIN)) {
      return new Response(JSON.stringify({ success: false, error: "UNAUTHORIZED", message: "PIN akses salah atau belum diisi." }), {
        status: 401, headers
      });
    }

    let incoming;
    try {
      incoming = await request.json();
    } catch {
      return new Response(JSON.stringify({ success: false, message: "Payload JSON tidak valid." }), {
        status: 400, headers
      });
    }

    if (!incoming || typeof incoming.method !== "string" || !Array.isArray(incoming.args || [])) {
      return new Response(JSON.stringify({ success: false, message: "Format permintaan tidak valid." }), {
        status: 400, headers
      });
    }

    try {
      const upstream = await fetch(env.GAS_WEB_APP_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret: env.GAS_API_SECRET,
          method: incoming.method,
          args: incoming.args || []
        }),
        redirect: "follow"
      });

      const raw = await upstream.text();
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return new Response(JSON.stringify({
          success: false,
          message: "Respons Apps Script bukan JSON. Periksa URL deployment dan akses Web App.",
          upstreamStatus: upstream.status
        }), { status: 502, headers });
      }

      return new Response(JSON.stringify(parsed), {
        status: upstream.ok ? 200 : 502,
        headers
      });
    } catch (err) {
      return new Response(JSON.stringify({
        success: false,
        message: "Gagal menghubungi Apps Script.",
        detail: String(err && err.message || err)
      }), { status: 502, headers });
    }
  }
};

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

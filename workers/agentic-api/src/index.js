const json = (data, status = 200, origin = "") => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "vary": "Origin" } : {}) } });
const allowedOrigin = (origin) => origin === "https://zskbot.github.io" || /^https:\/\/[a-z0-9-]+\.opeclax-sandbox\.pages\.dev$/.test(origin || "");
export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const corsOrigin = allowedOrigin(origin) ? origin : "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...(corsOrigin ? { "access-control-allow-origin": corsOrigin, "access-control-allow-credentials": "true", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400", "vary": "Origin" } : {}) } });
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      try { await env.DB.prepare("SELECT 1 AS ok").first(); return json({ ok: true, service: "opeclax-agentic-preview-api", storage: "d1", database: "connected" }, 200, corsOrigin); }
      catch { return json({ ok: false, service: "opeclax-agentic-preview-api", storage: "d1", database: "unavailable" }, 503, corsOrigin); }
    }
    if (url.pathname === "/api/agentic/status" && request.method === "GET") return json({ ok: true, provider: "openai", api: "responses", enabled: false, configured: false, model: null, storage: "d1", sharedStorage: true, auth: "cloudflare-access", capabilities: ["shared-records", "event-log", "access-identity"], unavailable: ["openai-provider", "mcp-runtime", "skills-runtime", "streaming"] }, 200, corsOrigin);
    if (!url.pathname.startsWith("/api/agentic/")) return json({ ok: false, error: "NOT_FOUND" }, 404, corsOrigin);
    if (!corsOrigin && origin) return json({ ok: false, error: "ORIGIN_NOT_ALLOWED" }, 403);
    const identity = ctx.access ? await ctx.access.getIdentity().catch(() => null) : null;
    const email = typeof identity?.email === "string" ? identity.email.toLowerCase() : "";
    if (!email) return json({ ok: false, error: "ACCESS_REQUIRED", message: "Authenticate through Cloudflare Access to use shared Preview storage." }, 401, corsOrigin);
    if (url.pathname === "/api/agentic/records" && request.method === "GET") {
      const type = (url.searchParams.get("type") || "all").slice(0, 64);
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50), 1), 100);
      const result = type === "all"
        ? await env.DB.prepare("SELECT id, record_type AS type, name, payload_json AS payload, created_at AS createdAt, updated_at AS updatedAt, version FROM agentic_records WHERE owner_id = ? ORDER BY updated_at DESC LIMIT ?").bind(email, limit).all()
        : await env.DB.prepare("SELECT id, record_type AS type, name, payload_json AS payload, created_at AS createdAt, updated_at AS updatedAt, version FROM agentic_records WHERE owner_id = ? AND record_type = ? ORDER BY updated_at DESC LIMIT ?").bind(email, type, limit).all();
      return json({ ok: true, records: (result.results || []).map(row => ({ ...row, payload: JSON.parse(row.payload || "{}") })) }, 200, corsOrigin);
    }
    if (url.pathname === "/api/agentic/records" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object") return json({ ok: false, error: "INVALID_JSON" }, 400, corsOrigin);
      const type = typeof body.type === "string" ? body.type.trim().slice(0, 64) : "";
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 160) : "";
      const payload = body.payload && typeof body.payload === "object" ? body.payload : {};
      const serialized = JSON.stringify(payload);
      if (!type || !name) return json({ ok: false, error: "TYPE_AND_NAME_REQUIRED" }, 400, corsOrigin);
      if (serialized.length > 16000) return json({ ok: false, error: "PAYLOAD_TOO_LARGE" }, 413, corsOrigin);
      const id = crypto.randomUUID(), now = new Date().toISOString();
      const saved = await env.DB.prepare("INSERT INTO agentic_records (id, owner_id, record_type, name, payload_json, created_at, updated_at, version) VALUES (?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT(owner_id, record_type, name) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at, version = agentic_records.version + 1 RETURNING id, version").bind(id, email, type, name, serialized, now, now).first();
      const savedId = saved?.id || id;
      await env.DB.prepare("INSERT INTO agentic_events (id, owner_id, record_id, event_type, payload_json, created_at) VALUES (?, ?, ?, 'record.upserted', ?, ?)").bind(crypto.randomUUID(), email, savedId, JSON.stringify({ type, name, version: saved?.version || 1 }), now).run();
      return json({ ok: true, id: savedId, version: saved?.version || 1, type, name, updatedAt: now }, 200, corsOrigin);
    }
    if (url.pathname === "/api/agentic/events" && request.method === "GET") {
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50), 1), 100);
      const result = await env.DB.prepare("SELECT id, record_id AS recordId, event_type AS type, payload_json AS payload, created_at AS createdAt FROM agentic_events WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?").bind(email, limit).all();
      return json({ ok: true, events: (result.results || []).map(row => ({ ...row, payload: JSON.parse(row.payload || "{}") })) }, 200, corsOrigin);
    }
    return json({ ok: false, error: "NOT_FOUND" }, 404, corsOrigin);
  }
};
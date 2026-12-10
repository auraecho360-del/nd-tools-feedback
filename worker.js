const ALLOWED_ORIGINS = new Set([
  "https://auraecho360-del.github.io",
  "http://localhost:8788",
  "http://127.0.0.1:8788"
]);
const CATEGORIES = new Set(["Suggestion", "Bug Report", "Feature Request", "General Feedback", "Other"]);

function corsHeaders(origin, requestUrl) {
  const sameOrigin = origin && origin === new URL(requestUrl).origin;
  const allowedOrigin = sameOrigin || ALLOWED_ORIGINS.has(origin) ? origin : new URL(requestUrl).origin;
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status, origin, requestUrl) {
  return new Response(JSON.stringify(data), { status, headers: {
    ...corsHeaders(origin, requestUrl),
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  }});
}
function decodeBase64Url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}
async function verifyAccess(request, env) {
  const team = String(env.ACCESS_TEAM_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const audiences = String(env.ACCESS_AUD || "").split(",").map(value => value.trim()).filter(Boolean);
  if (!team || audiences.length === 0) return false;
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
    if (header.alg !== "RS256" || !header.kid) return false;
    const issuer = "https://" + team;
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.some(value => audiences.includes(value))) return false;
    if (typeof claims.exp !== "number" || claims.exp <= now) return false;
    if (typeof claims.nbf === "number" && claims.nbf > now) return false;
    const keyResponse = await fetch(issuer + "/cdn-cgi/access/certs", { cf: { cacheTtl: 300, cacheEverything: true } });
    if (!keyResponse.ok) return false;
    const keySet = await keyResponse.json();
    const jwk = (keySet.keys || []).find(key => key.kid === header.kid);
    if (!jwk) return false;
    const publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const data = new TextEncoder().encode(parts[0] + "." + parts[1]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, decodeBase64Url(parts[2]), data);
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);
    const isApi = url.pathname.startsWith("/api/");
    if (request.method === "OPTIONS" && isApi) {
      return new Response(null, { status: 204, headers: corsHeaders(origin, request.url) });
    }
    if (url.pathname.startsWith("/api/admin/")) {
      if (!(await verifyAccess(request, env))) {
        return json({ ok: false, error: "Admin access is not authorized. Sign in through the protected Admin page." }, 401, origin, request.url);
      }
      if (request.method === "GET" && url.pathname === "/api/admin/feedback") {
        try {
          const search = (url.searchParams.get("search") || "").trim().slice(0, 100);
          const category = (url.searchParams.get("category") || "").trim();
          let query = "SELECT id, name, email, category, message, status, created_at FROM feedback";
          const conditions = [];
          const values = [];
          if (search) {
            conditions.push("(name LIKE ? OR email LIKE ? OR message LIKE ?)");
            values.push("%" + search + "%", "%" + search + "%", "%" + search + "%");
          }
          if (category && CATEGORIES.has(category)) {
            conditions.push("category = ?");
            values.push(category);
          }
          if (conditions.length) query += " WHERE " + conditions.join(" AND ");
          query += " ORDER BY id DESC LIMIT 500";
          const result = await env.FEEDBACK_DB.prepare(query).bind(...values).all();
          const stats = await env.FEEDBACK_DB.prepare(
            "SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_count FROM feedback"
          ).first();
          return json({ ok: true, feedback: result.results || [], stats: stats || { total: 0, new_count: 0 } }, 200, origin, request.url);
        } catch {
          return json({ ok: false, error: "Could not load feedback. Check that the database migration has completed." }, 500, origin, request.url);
        }
      }
      if (request.method === "DELETE" && url.pathname === "/api/admin/feedback") {
        const id = Number(url.searchParams.get("id"));
        if (!Number.isSafeInteger(id) || id < 1) return json({ ok: false, error: "A valid feedback ID is required." }, 400, origin, request.url);
        try {
          const result = await env.FEEDBACK_DB.prepare("DELETE FROM feedback WHERE id = ?").bind(id).run();
          if (!result.meta?.changes) return json({ ok: false, error: "Feedback not found." }, 404, origin, request.url);
          return json({ ok: true }, 200, origin, request.url);
        } catch {
          return json({ ok: false, error: "Could not delete this feedback." }, 500, origin, request.url);
        }
      }
      return json({ ok: false, error: "Not found." }, 404, origin, request.url);
    }
    if (url.pathname.startsWith("/api/")) {
      if (request.method === "GET" && url.pathname === "/api/health") {
        return json({ ok: true, service: "ND TOOLS Feedback API" }, 200, origin, request.url);
      }
      if (request.method !== "POST" || url.pathname !== "/api/feedback") {
        return json({ ok: false, error: "Not found." }, 404, origin, request.url);
      }
      if (origin && origin !== url.origin && !ALLOWED_ORIGINS.has(origin)) {
        return json({ ok: false, error: "Origin not allowed." }, 403, origin, request.url);
      }
      const contentType = request.headers.get("Content-Type") || "";
      if (!contentType.toLowerCase().includes("application/json")) {
        return json({ ok: false, error: "Content-Type must be application/json." }, 415, origin, request.url);
      }
      let body;
      try { body = await request.json(); } catch {
        return json({ ok: false, error: "Invalid JSON." }, 400, origin, request.url);
      }
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
      const email = typeof body.email === "string" ? body.email.trim().slice(0, 254) : "";
      const category = typeof body.category === "string" ? body.category.trim() : "";
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!CATEGORIES.has(category)) return json({ ok: false, error: "Please choose a valid feedback category." }, 400, origin, request.url);
      if (!message || message.length > 3000) return json({ ok: false, error: "Message must contain between 1 and 3000 characters." }, 400, origin, request.url);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: "Please enter a valid email address." }, 400, origin, request.url);
      try {
        const result = await env.FEEDBACK_DB.prepare(
          "INSERT INTO feedback (name, email, category, message) VALUES (?, ?, ?, ?)"
        ).bind(name || null, email || null, category, message).run();
        return json({ ok: true, message: "Thank you! Your feedback has been received.", id: result.meta?.last_row_id ?? null }, 201, origin, request.url);
      } catch {
        return json({ ok: false, error: "We could not save your feedback. Please try again later." }, 500, origin, request.url);
      }
    }
    if (!env.ASSETS) return new Response("Website assets are not configured.", { status: 503 });
    return env.ASSETS.fetch(request);
  }
};

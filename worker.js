const ALLOWED_ORIGINS = new Set([
  "https://auraecho360-del.github.io",
  "http://localhost:8788",
  "http://127.0.0.1:8788"
]);
const CATEGORIES = new Set(["Suggestion", "Bug Report", "Feature Request", "General Feedback", "Other"]);
const SESSION_SECONDS = 60 * 60 * 8;

function corsHeaders(origin, requestUrl) {
  const sameOrigin = origin && origin === new URL(requestUrl).origin;
  const allowedOrigin = sameOrigin || ALLOWED_ORIGINS.has(origin) ? origin : new URL(requestUrl).origin;
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status, origin, requestUrl, extraHeaders = {}) {
  return new Response(JSON.stringify(data), { status, headers: {
    ...corsHeaders(origin, requestUrl),
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders
  }});
}
function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function createSession(secret) {
  const payload = base64url(new TextEncoder().encode(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), new TextEncoder().encode(payload));
  return payload + "." + base64url(new Uint8Array(signature));
}
async function validSession(request, secret) {
  if (!secret) return false;
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(/(?:^|;\s*)nd_admin_session=([A-Za-z0-9._-]+)/);
  if (!match) return false;
  try {
    const parts = match[1].split(".");
    if (parts.length !== 2) return false;
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromBase64url(parts[1]), new TextEncoder().encode(parts[0]));
    if (!ok) return false;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64url(parts[0])));
    return Number.isInteger(payload.exp) && payload.exp > Math.floor(Date.now() / 1000);
  } catch { return false; }
}
function sessionCookie(value, maxAge = SESSION_SECONDS) {
  return "nd_admin_session=" + value + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=" + maxAge;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}
async function sendThankYouEmail(env, recipient, name) {
  if (!env.RESEND_API_KEY || !env.FEEDBACK_FROM_EMAIL || !recipient) {
    return { sent: false, reason: "Email service is not configured." };
  }
  const safeName = escapeHtml(name || "there");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: env.FEEDBACK_FROM_EMAIL,
        to: [recipient],
        subject: "Thank you for your feedback - ND TOOLS",
        html: "<div style=\"font-family:Arial,sans-serif;line-height:1.6;color:#172033\"><h2>Thank you, " + safeName + "!</h2><p>We received your feedback successfully.</p><p>Your message helps us improve ND TOOLS. We appreciate you taking the time to share it with us.</p><p>Regards,<br>ND TOOLS Team</p></div>",
        text: "Thank you, " + (name || "there") + "! We received your feedback successfully. Your message helps us improve ND TOOLS. We appreciate you taking the time to share it with us.\n\nRegards,\nND TOOLS Team"
      })
    });
    if (!response.ok) return { sent: false, reason: "Email provider rejected the message." };
    return { sent: true };
  } catch {
    return { sent: false, reason: "Email provider could not be reached." };
  }
}

function sameOriginPost(request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);
    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      return new Response(null, { status: 204, headers: corsHeaders(origin, request.url) });
    }

    if (url.pathname === "/api/admin/login" && request.method === "POST") {
      if (!sameOriginPost(request)) return json({ ok: false, error: "Origin not allowed." }, 403, origin, request.url);
      if (!env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET) {
        return json({ ok: false, error: "Admin login is not configured. The account administrator must add the required Worker secrets." }, 503, origin, request.url);
      }
      let body;
      try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400, origin, request.url); }
      const supplied = typeof body.password === "string" ? body.password : "";
      if (supplied.length < 1 || supplied.length > 256) return json({ ok: false, error: "Incorrect password." }, 401, origin, request.url);
      const a = new TextEncoder().encode(supplied);
      const b = new TextEncoder().encode(env.ADMIN_PASSWORD);
      let diff = a.length ^ b.length;
      for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
      if (diff !== 0) return json({ ok: false, error: "Incorrect password." }, 401, origin, request.url);
      const token = await createSession(env.ADMIN_SESSION_SECRET);
      return json({ ok: true }, 200, origin, request.url, { "Set-Cookie": sessionCookie(token) });
    }

    if (url.pathname === "/api/admin/logout" && request.method === "POST") {
      if (!sameOriginPost(request)) return json({ ok: false, error: "Origin not allowed." }, 403, origin, request.url);
      return json({ ok: true }, 200, origin, request.url, { "Set-Cookie": sessionCookie("", 0) });
    }

    if (url.pathname.startsWith("/api/admin/")) {
      if (!(await validSession(request, env.ADMIN_SESSION_SECRET))) {
        return json({ ok: false, error: "Please sign in to the admin dashboard." }, 401, origin, request.url);
      }
      if (request.method === "GET" && url.pathname === "/api/admin/session") {
        return json({ ok: true, authenticated: true }, 200, origin, request.url);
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
          const stats = await env.FEEDBACK_DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_count FROM feedback").first();
          return json({ ok: true, feedback: result.results || [], stats: stats || { total: 0, new_count: 0 } }, 200, origin, request.url);
        } catch {
          return json({ ok: false, error: "Could not load feedback. Check that the database migration has completed." }, 500, origin, request.url);
        }
      }
      if (request.method === "DELETE" && url.pathname === "/api/admin/feedback") {
        if (!sameOriginPost(request)) return json({ ok: false, error: "Origin not allowed." }, 403, origin, request.url);
        const id = Number(url.searchParams.get("id"));
        if (!Number.isSafeInteger(id) || id < 1) return json({ ok: false, error: "A valid feedback ID is required." }, 400, origin, request.url);
        try {
          const result = await env.FEEDBACK_DB.prepare("DELETE FROM feedback WHERE id = ?").bind(id).run();
          if (!result.meta?.changes) return json({ ok: false, error: "Feedback not found." }, 404, origin, request.url);
          return json({ ok: true }, 200, origin, request.url);
        } catch { return json({ ok: false, error: "Could not delete this feedback." }, 500, origin, request.url); }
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
      if (origin && origin !== url.origin && !ALLOWED_ORIGINS.has(origin)) return json({ ok: false, error: "Origin not allowed." }, 403, origin, request.url);
      if (!(request.headers.get("Content-Type") || "").toLowerCase().includes("application/json")) return json({ ok: false, error: "Content-Type must be application/json." }, 415, origin, request.url);
      let body;
      try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON." }, 400, origin, request.url); }
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
      const email = typeof body.email === "string" ? body.email.trim().slice(0, 254) : "";
      const category = typeof body.category === "string" ? body.category.trim() : "";
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!CATEGORIES.has(category)) return json({ ok: false, error: "Please choose a valid feedback category." }, 400, origin, request.url);
      if (!message || message.length > 3000) return json({ ok: false, error: "Message must contain between 1 and 3000 characters." }, 400, origin, request.url);
      if (email) { const at = email.indexOf("@"); const dot = email.lastIndexOf("."); if (/\s/.test(email) || at < 1 || dot <= at + 1 || dot >= email.length - 1) return json({ ok: false, error: "Please enter a valid email address." }, 400, origin, request.url); }
      try {
        const result = await env.FEEDBACK_DB.prepare("INSERT INTO feedback (name, email, category, message) VALUES (?, ?, ?, ?)").bind(name || null, email || null, category, message).run();
        const emailResult = email ? await sendThankYouEmail(env, email, name) : { sent: false, reason: "No email address provided." };
        return json({
          ok: true,
          message: "Thank you! Your feedback has been received.",
          id: result.meta?.last_row_id ?? null,
          emailSent: emailResult.sent
        }, 201, origin, request.url);
      } catch { return json({ ok: false, error: "We could not save your feedback. Please try again later." }, 500, origin, request.url); }
    }
    if (!env.ASSETS) return new Response("Website assets are not configured.", { status: 503 });
    return env.ASSETS.fetch(request);
  }
};

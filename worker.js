const ALLOWED_ORIGINS = new Set([
  "https://auraecho360-del.github.io",
  "http://localhost:8788",
  "http://127.0.0.1:8788"
]);

const CATEGORIES = new Set([
  "Suggestion",
  "Bug Report",
  "Feature Request",
  "General Feedback",
  "Other"
]);

function corsHeaders(origin, requestUrl) {
  const sameOrigin = origin && origin === new URL(requestUrl).origin;
  const allowedOrigin = sameOrigin || ALLOWED_ORIGINS.has(origin) ? origin : "https://auraecho360-del.github.io";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status, origin, requestUrl) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(origin, requestUrl),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);
    const isApiRequest = url.pathname.startsWith("/api/");

    if (request.method === "OPTIONS" && isApiRequest) {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(origin, request.url)
      });
    }

    if (!isApiRequest) {
      if (!env.ASSETS) {
        return new Response("Website assets are not configured.", { status: 503 });
      }
      return env.ASSETS.fetch(request);
    }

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
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "Invalid JSON." }, 400, origin, request.url);
    }

    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    const email = typeof body.email === "string" ? body.email.trim().slice(0, 254) : "";
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (!CATEGORIES.has(category)) {
      return json({ ok: false, error: "Please choose a valid feedback category." }, 400, origin, request.url);
    }

    if (!message || message.length > 3000) {
      return json({ ok: false, error: "Message must contain between 1 and 3000 characters." }, 400, origin, request.url);
    }

    if (email && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
      return json({ ok: false, error: "Please enter a valid email address." }, 400, origin, request.url);
    }

    try {
      const result = await env.FEEDBACK_DB.prepare(
        "INSERT INTO feedback (name, email, category, message) VALUES (?, ?, ?, ?)"
      ).bind(name || null, email || null, category, message).run();

      return json({
        ok: true,
        message: "Thank you! Your feedback has been received.",
        id: result.meta?.last_row_id ?? null
      }, 201, origin, request.url);
    } catch {
      return json({ ok: false, error: "We could not save your feedback. Please try again later." }, 500, origin, request.url);
    }
  }
};

// Cloudflare entry point. Pages and assets are served by Cloudflare itself (see wrangler.jsonc);
// this Worker runs the same api/*.js handlers that Vercel runs, and serves the videos.
//
// Secrets (Cloudflare → Workers → dog-care → Settings → Variables and Secrets):
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
// nodejs_compat puts them into process.env, where the handlers read them.

import sendTelegram from "../api/send-telegram.js";
import cloudinarySign from "../api/cloudinary-sign.js";
import seo from "../api/seo.js";

const ROUTES = {
  "/api/send-telegram": { handler: sendTelegram, limiter: "LEAD_LIMIT" },
  "/api/cloudinary-sign": { handler: cloudinarySign },
  "/robots.txt": { handler: seo, query: { file: "robots" } },
  "/sitemap.xml": { handler: seo, query: { file: "sitemap" } },
};

// Bodies are a few KB at most; a longer one isn't from our forms.
const MAX_BODY = 100 * 1024;

// _headers applies only to static files, so the Worker's own responses set these here.
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
};

function respond(body, status, headers) {
  const h = new Headers(headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) h.set(k, v);
  return new Response(body, { status, headers: h });
}

const jsonError = (status, error) => respond(JSON.stringify({ error }), status, { "Content-Type": "application/json; charset=utf-8" });

// Runs a Vercel-style (req, res) handler and returns what it sent as a Response.
async function runHandler(handler, request, url, query) {
  const headers = Object.fromEntries(request.headers);
  // Cloudflare passes x-forwarded-* from the client through, so take the trusted values instead.
  headers.host = url.host;
  delete headers["x-forwarded-host"];
  headers["x-forwarded-for"] = request.headers.get("cf-connecting-ip") || "";

  let body;
  if (request.method !== "GET" && request.method !== "HEAD") {
    if (Number(request.headers.get("content-length")) > MAX_BODY) return jsonError(413, "Too large");
    body = await request.text(); // the handlers parse a string body themselves
    if (body.length > MAX_BODY) return jsonError(413, "Too large");
  }

  const out = new Headers();
  let status = 200;
  let payload = null;
  const res = {
    setHeader(k, v) { out.set(k, v); return res; },
    status(code) { status = code; return res; },
    json(data) {
      if (!out.has("Content-Type")) out.set("Content-Type", "application/json; charset=utf-8");
      payload = JSON.stringify(data);
      return res;
    },
    send(data) { payload = data; return res; },
  };
  await handler({ method: request.method, headers, query: query || {}, body }, res);
  return respond(request.method === "HEAD" ? null : payload, status, out);
}

// One "bytes=" range → { start, end }, "bad" if it lies outside the file, null if there is
// nothing to cut (no range, several ranges, other syntax): then the whole file is sent.
export function parseRange(value, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(value || "");
  if (!m || (!m[1] && !m[2])) return null;
  let start, end;
  if (m[1]) {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (m[2] && Number(m[2]) < start) return null;
  } else {
    if (!Number(m[2])) return "bad";
    start = Math.max(size - Number(m[2]), 0);
    end = size - 1;
  }
  return start >= size ? "bad" : { start, end };
}

// Cloudflare's static files ignore Range and always answer 200, and Safari doesn't play a video
// without a 206 answer, so the videos are cut here.
async function serveVideo(request, env) {
  const range = request.headers.get("range");
  const headers = new Headers(request.headers);
  headers.delete("range");
  const asset = await env.ASSETS.fetch(new Request(request.url, { method: request.method, headers }));
  if (asset.status !== 200) return asset;

  const out = new Headers(asset.headers);
  out.set("Accept-Ranges", "bytes");
  // If-Range with a stale ETag means the browser holds an older file: send the new one whole.
  const ifRange = request.headers.get("if-range");
  if (!range || request.method !== "GET" || (ifRange && ifRange !== asset.headers.get("etag")))
    return new Response(asset.body, { status: 200, headers: out });

  const file = await asset.arrayBuffer();
  const r = parseRange(range, file.byteLength);
  if (!r) return new Response(file, { status: 200, headers: out });
  if (r === "bad") {
    out.set("Content-Range", `bytes */${file.byteLength}`);
    out.delete("Content-Length");
    return new Response(null, { status: 416, headers: out });
  }
  out.set("Content-Range", `bytes ${r.start}-${r.end}/${file.byteLength}`);
  out.set("Content-Length", String(r.end - r.start + 1));
  return new Response(file.slice(r.start, r.end + 1), { status: 206, headers: out });
}

// The site's 404 page with a 404 status, for paths that reach the Worker (e.g. /api/nope).
async function notFound(request, env, url) {
  const page = await env.ASSETS.fetch(new Request(new URL("/404.html", url), { method: "GET" }));
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8" });
  if (!page.ok) return respond("Not found", 404, { "Content-Type": "text/plain; charset=utf-8" });
  return respond(request.method === "HEAD" ? null : page.body, 404, headers);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/assets/videos/")) return serveVideo(request, env);

    const route = Object.hasOwn(ROUTES, url.pathname) ? ROUTES[url.pathname] : null;
    if (!route) return notFound(request, env, url);
    const limiter = route.limiter && env[route.limiter];
    if (limiter && request.method === "POST") {
      const { success } = await limiter.limit({ key: request.headers.get("cf-connecting-ip") || "?" });
      if (!success) return jsonError(429, "Too many requests");
    }
    try {
      return await runHandler(route.handler, request, url, route.query);
    } catch (e) {
      console.error(url.pathname, e);
      return jsonError(500, "Internal error");
    }
  },
};

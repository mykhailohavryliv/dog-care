// Vercel serverless function, served at /api/send-telegram from this same
// project (the whole repo — static pages + this function — deploys as one
// Vercel project). Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID as encrypted
// env vars in the Vercel project settings — never commit real values here.
//
// Takes the raw form fields ({ page, name, phone, pet, breed, service, date,
// message, website }), validates them and builds the Telegram message itself
// (see assets/js/lead.js), so the endpoint can't be used to post arbitrary
// text or links into the chat.

const DCLead = require("../assets/js/lead.js");

// Best-effort limit per client IP. Function instances are reused (Fluid
// Compute) but not shared, so this only slows a flood down; a Vercel Firewall
// rate-limit rule on /api/send-telegram is the real limit (see README).
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map();

function rateLimited(ip, now) {
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (now - v[v.length - 1] > WINDOW_MS) hits.delete(k);
  }
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  return list.length > MAX_PER_WINDOW;
}

function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "?";
}

// The forms post from the same site. Browsers always send Origin on a POST,
// so a missing or foreign Origin means the request didn't come from our pages.
function sameOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch (e) {
    return false;
  }
}

function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  if (!sameOrigin(req)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch (e) {
      body = null;
    }
  }

  // Honeypot: a field hidden from people; bots fill it. Pretend it worked.
  if (body && typeof body.website === "string" && body.website.trim()) {
    res.status(200).json({ ok: true });
    return;
  }

  const { lead, error } = DCLead.normalize(body);
  if (error) {
    res.status(400).json({ error: "Invalid " + error });
    return;
  }

  if (rateLimited(clientIp(req), Date.now())) {
    res.status(429).json({ error: "Too many requests" });
    return;
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    res.status(500).json({ error: "Server not configured" });
    return;
  }

  return sendToTelegram(token, chatId, DCLead.buildMessage(lead)).then(
    (ok) => {
      if (ok) res.status(200).json({ ok: true });
      else res.status(502).json({ error: "Telegram delivery failed" });
    },
    () => res.status(500).json({ error: "Internal error" }),
  );
}

async function sendToTelegram(token, chatId, text) {
  const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
  return tgRes.ok;
}

module.exports = handler;
module.exports._test = { hits, sameOrigin };

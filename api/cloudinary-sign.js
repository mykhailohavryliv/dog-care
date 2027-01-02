// Signs Cloudinary uploads for admins, so photos can't be uploaded by anyone who reads admin.html.
//
// The admin page sends its Firebase ID token. We read /admins/{uid} from Firestore over REST *with
// that token*: Firestore itself verifies the token and applies firestore.rules (a user may read only
// their own admins doc), so a 200 means "valid token of an admin" — no service account or JWT code
// needed here. Then the upload parameters are signed with the API secret, which never leaves the server.
//
// Env (Cloudflare → Worker dog-care → Settings → Variables and Secrets):
//   CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET   — Cloudinary → Settings → API Keys
//   CLOUDINARY_CLOUD_NAME                       — optional, defaults to the site's cloud

const crypto = require("crypto");
const { configFor } = require("../assets/js/firebase-config.js");

const DEFAULT_CLOUD = "dfmxtawwk";
const FOLDER = "dog-care";
const ALLOWED_FORMATS = "jpg,png,webp";

// Cloudinary signature: params sorted by name, "k=v" joined with "&", + secret, SHA-1 hex.
function sign(params, secret) {
  const str = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto.createHash("sha1").update(str + secret).digest("hex");
}

// uid from the token payload. Not trusted on its own: Firestore verifies the whole token below.
function tokenUid(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    return typeof payload.user_id === "string" ? payload.user_id : typeof payload.sub === "string" ? payload.sub : "";
  } catch (e) {
    return "";
  }
}

// The token is from the project the page uses, so it is checked in the same one (chosen by host).
async function isAdmin(token, host) {
  const uid = tokenUid(token);
  if (!uid || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return false;
  const url =
    `https://firestore.googleapis.com/v1/projects/${configFor(host).projectId}` +
    `/databases/(default)/documents/admins/${uid}`;
  const r = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  return r.status === 200; // 401 bad/expired token, 403 not allowed, 404 not an admin
}

const requestHost = (req) => req.headers["x-forwarded-host"] || req.headers.host;

function sameOrigin(req) {
  const origin = req.headers.origin;
  const host = requestHost(req);
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch (e) {
    return false;
  }
}

async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  if (!sameOrigin(req)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!apiKey || !secret) {
    res.status(503).json({ error: "not-configured" });
    return;
  }
  const m = /^Bearer (\S+)$/.exec(req.headers.authorization || "");
  let ok = false;
  try {
    ok = !!m && (await isAdmin(m[1], requestHost(req)));
  } catch (e) {
    res.status(502).json({ error: "Auth check failed" });
    return;
  }
  if (!ok) {
    res.status(401).json({ error: "Not an admin" });
    return;
  }
  const params = {
    allowed_formats: ALLOWED_FORMATS,
    folder: FOLDER,
    timestamp: Math.floor(Date.now() / 1000), // Cloudinary accepts it for one hour
  };
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || DEFAULT_CLOUD,
    apiKey,
    ...params,
    signature: sign(params, secret),
  });
}

module.exports = handler;
module.exports._test = { sign, tokenUid };

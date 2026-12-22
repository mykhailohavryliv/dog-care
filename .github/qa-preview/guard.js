// Network guard for the preview agent's browser (Playwright MCP --init-page).
// Previews use the live Firebase project and may have the real Telegram bot, so the agent can look
// but can't sign in, change data or send a lead. This holds whatever the agent decides to click.
const READ_HOSTS = [
  "unpkg.com",
  "cdnjs.cloudflare.com",
  "www.gstatic.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "images.unsplash.com",
  "res.cloudinary.com",
  "img.youtube.com",
  "i.ytimg.com",
  "www.youtube-nocookie.com",
];

function isAllowed(url, method, origin) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (["data:", "blob:", "about:"].includes(u.protocol)) return true;
  if (!origin || u.protocol !== "https:") return false;
  const read = method === "GET" || method === "HEAD";
  if (u.origin === origin) return read;
  // The SDK reads with POST requests. Writes go to other paths, and without sign-in (its hosts are
  // not in the list) the rules refuse them too.
  if (u.hostname === "firestore.googleapis.com")
    return /\/Listen\/channel$|:(batchGet|runQuery)$/.test(u.pathname);
  return read && READ_HOSTS.includes(u.hostname);
}

async function guard(route) {
  const request = route.request();
  const origin = process.env.PREVIEW_ORIGIN;
  if (!isAllowed(request.url(), request.method(), origin)) return route.abort("blockedbyclient");
  const secret = process.env.VERCEL_BYPASS;
  if (secret && new URL(request.url()).origin === origin)
    return route.continue({ headers: { ...request.headers(), "x-vercel-protection-bypass": secret } });
  return route.continue();
}

module.exports = async ({ page }) => {
  await page.context().route("**/*", guard); // also covers windows opened by links
  await page.context().routeWebSocket("**/*", (ws) => ws.close());
};
module.exports.default = module.exports;
module.exports.isAllowed = isAllowed;

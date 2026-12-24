// Network guard for the preview agent's browser (Playwright MCP --init-page).
// The agent can sign in to the admin panel and save content, but only in the test Firebase project. The
// live project, leads (the preview may have the real Telegram bot), photo uploads (Cloudinary is shared) and
// admin accounts stay closed. This holds whatever the agent decides to click.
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

// TEST of assets/js/firebase-config.js. A copy, so that a change there can't open another project here.
const TEST_PROJECT = "dog-care-prewie";
const TEST_API_KEY = "AIzaSyDo_kmLaz_6s4H72vXK5VE3Pigci8T9iUY";
const WRITABLE = ["site_content", "site_content_draft", "site_content_history"];
const SIGN_IN = "/v1/accounts:signInWithPassword";

// What the agent types in the login form. The guard puts the real account in the request, so the agent, the
// page and the screenshots never have the password.
const PLACEHOLDER = { email: "qa-preview@example.com", password: "qa-preview" };

// Every document named in the body of a write must be site content of the test project.
function writesOnlyContent(body) {
  if (!body) return false;
  let text;
  try {
    text = decodeURIComponent(body.replace(/\+/g, " "));
  } catch {
    text = body; // plain JSON with a "%" in the content
  }
  // JSON may spell the same path with escapes
  text = text.replace(/\\\//g, "/").replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  const root = `projects/${TEST_PROJECT}/databases/(default)/documents/`;
  return [...text.matchAll(/projects\/[^/\s"]+\/databases\/[^/\s"]+\/documents\/([^/\s"]*)/g)].every(
    (m) => m[0].startsWith(root) && WRITABLE.includes(m[1]),
  );
}

// Requests of a signed-in admin
function isAllowedAdmin(u, method, body) {
  if (u.hostname === "identitytoolkit.googleapis.com")
    return (
      method === "POST" &&
      u.searchParams.get("key") === TEST_API_KEY &&
      [SIGN_IN, "/v1/accounts:lookup"].includes(u.pathname)
    );
  if (u.hostname !== "firestore.googleapis.com") return false;
  const database = `projects/${TEST_PROJECT}/databases/(default)`;
  if (u.pathname === "/google.firestore.v1.Firestore/Write/channel") {
    if (u.searchParams.get("database") !== database) return false;
    return method === "GET" || (method === "POST" && writesOnlyContent(body));
  }
  return method === "POST" && u.pathname === `/v1/${database}/documents:commit` && writesOnlyContent(body);
}

function isAllowed(url, method, origin, { admin = false, body = null } = {}) {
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
  if (admin && isAllowedAdmin(u, method, body)) return true;
  // The SDK reads with POST requests. Writes go to other paths.
  if (u.hostname === "firestore.googleapis.com")
    return /\/Listen\/channel$|:(batchGet|runQuery)$/.test(u.pathname);
  return read && READ_HOSTS.includes(u.hostname);
}

// The body of the sign-in request with the real account, or null if something else was typed.
function realSignIn(body, account) {
  try {
    const data = JSON.parse(body);
    if (data.email !== PLACEHOLDER.email || data.password !== PLACEHOLDER.password) return null;
    return JSON.stringify({ ...data, ...account });
  } catch {
    return null;
  }
}

async function guard(route) {
  const request = route.request();
  const url = request.url();
  const origin = process.env.PREVIEW_ORIGIN;
  const account = { email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD };
  const admin = !!(account.email && account.password);
  if (!isAllowed(url, request.method(), origin, { admin, body: request.postData() }))
    return route.abort("blockedbyclient");
  if (new URL(url).pathname === SIGN_IN && new URL(url).origin !== origin) {
    const postData = realSignIn(request.postData(), account);
    if (!postData) return route.abort("blockedbyclient");
    // Sent outside the page: with route.continue the browser's list of requests shows the changed body.
    return route.fulfill({ response: await route.fetch({ postData }) });
  }
  const secret = process.env.VERCEL_BYPASS;
  if (secret && new URL(url).origin === origin)
    return route.continue({ headers: { ...request.headers(), "x-vercel-protection-bypass": secret } });
  return route.continue();
}

// Runs in the page. The admin panel shows who saved a draft, and the screenshots are public: hide the
// addresses in its texts. Values of form fields stay as they are.
function hideEmails() {
  if (!/^\/admin(\.html)?$/.test(location.pathname)) return;
  const email = /[^\s@«»()<>,;:]+@[^\s@«»()<>,;:]+\.[a-z]{2,}/gi;
  const isCode = (node) => /^(SCRIPT|STYLE|TEXTAREA)$/.test(node.nodeName);
  const clean = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      // The parser adds a long script in parts, so its text also comes here on its own.
      if (node.parentNode && isCode(node.parentNode)) return;
      const text = node.data.replace(email, "[email]");
      if (text !== node.data) node.data = text;
    } else if (!isCode(node)) node.childNodes.forEach(clean);
  };
  new MutationObserver((changes) => {
    for (const c of changes) c.type === "characterData" ? clean(c.target) : c.addedNodes.forEach(clean);
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

module.exports = async ({ page }) => {
  await page.context().route("**/*", guard); // also covers windows opened by links
  await page.context().routeWebSocket("**/*", (ws) => ws.close());
  await page.context().addInitScript(hideEmails);
};
module.exports.default = module.exports;
Object.assign(module.exports, { isAllowed, realSignIn, hideEmails, PLACEHOLDER, TEST_PROJECT, TEST_API_KEY });

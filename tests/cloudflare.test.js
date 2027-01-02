// node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const VALID = { name: "Анна", phone: "+380 66 130 88 84", service: "Грумінг" };
const SITE = "https://dogcare.example";
const VIDEO = Uint8Array.from({ length: 100 }, (_, i) => i);
let worker, parseRange, sent, allowed;

test.before(async () => {
  const mod = await import("../cloudflare/worker.mjs");
  worker = mod.default;
  parseRange = mod.parseRange;
});

test.beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = "test-token";
  process.env.TELEGRAM_CHAT_ID = "42";
  require("../api/send-telegram.js")._test.hits.clear();
  sent = [];
  allowed = true;
  global.fetch = async (url, opts) => {
    sent.push(JSON.parse(opts.body));
    return { ok: true };
  };
});

const env = {
  LEAD_LIMIT: { limit: async () => ({ success: allowed }) },
  // Like the real binding: ignores Range, always 200 with the whole file
  ASSETS: { fetch: async () => new Response(VIDEO, { headers: { "Content-Type": "video/mp4", ETag: '"v1"' } }) },
};
const get = (p, headers) => worker.fetch(new Request(SITE + p, { headers }), env);
const post = (headers, body = JSON.stringify(VALID), p = "/api/send-telegram") =>
  worker.fetch(new Request(SITE + p, { method: "POST", headers: { origin: SITE, "cf-connecting-ip": "1.2.3.4", ...headers }, body }), env);

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
};

test("_headers and the worker send the same security headers", async () => {
  const rules = {};
  let current;
  for (const line of read("_headers").split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    if (!line.startsWith(" ")) current = rules[line.trim()] = {};
    else current[line.slice(0, line.indexOf(":")).trim()] = line.slice(line.indexOf(":") + 1).trim();
  }
  assert.deepEqual(rules, { "/*": SECURITY_HEADERS, "/admin.html": { "X-Robots-Tag": "noindex, nofollow" } });
  const res = await get("/robots.txt");
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) assert.equal(res.headers.get(k), v, k);
});

test("every api/*.js handler has a route in the worker", () => {
  const src = read("cloudflare/worker.mjs");
  for (const f of fs.readdirSync(path.join(__dirname, "../api"))) assert.ok(src.includes(`"../api/${f}"`), f);
});

test("lead goes to Telegram; foreign origin → 403; GET → 405", async () => {
  const ok = await post();
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
  assert.equal(sent.length, 1);
  assert.ok(sent[0].text.includes("Анна"));
  assert.equal((await post({ origin: "https://evil.example" })).status, 403);
  assert.equal((await get("/api/send-telegram")).status, 405);
  assert.equal(sent.length, 1);
});

test("a client can't fake its host or IP with x-forwarded-* headers", async () => {
  assert.equal((await post({ origin: "https://evil.example", "x-forwarded-host": "evil.example" })).status, 403);
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await post({ "x-forwarded-for": `9.9.9.${i}` })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
});

test("Cloudflare's limit → 429; huge body → 413; nothing sent", async () => {
  assert.equal((await post({}, "x".repeat(200 * 1024))).status, 413);
  allowed = false;
  assert.equal((await post()).status, 429);
  assert.equal(sent.length, 0);
});

test("robots.txt, sitemap.xml and unknown paths", async () => {
  assert.match(await (await get("/robots.txt")).text(), /^Sitemap: https:\/\/dogcare\.example\/sitemap\.xml$/m);
  assert.match((await get("/sitemap.xml")).headers.get("Content-Type"), /xml/);
  assert.equal((await get("/nope")).status, 404);
});

test("unknown paths that reach the worker get the 404 page with status 404", async () => {
  const page = '<a href="/">На головну</a>';
  const e = { ...env, ASSETS: { fetch: async (r) => (new URL(r.url).pathname === "/404.html" ? new Response(page) : new Response("x", { status: 404 })) } };
  const res = await worker.fetch(new Request(SITE + "/api/nope"), e);
  assert.equal(res.status, 404);
  assert.match(res.headers.get("Content-Type"), /text\/html/);
  assert.equal(await res.text(), page);
});

test("wrangler serves 404.html for missing files and publishes it", () => {
  assert.match(read("wrangler.jsonc"), /"not_found_handling": "404-page"/);
  assert.match(read(".assetsignore"), /^!\/404\.html$/m);
});

test("addresses of the old site redirect to existing pages", () => {
  const rules = Object.fromEntries(
    read("_redirects").split("\n").filter((l) => l.startsWith("/")).map((l) => l.split(/\s+/)).map(([from, ...to]) => [from, to.join(" ")]),
  );
  for (const p of ["/grooming", "/grooming/"]) assert.equal(rules[p], "/grooming.html 301", p);
  for (const p of ["/zoomarket", "/zoomarket/"]) assert.equal(rules[p], "/ 302", p);
  assert.equal(rules["/"], "/index.html 200");
});

test("videos answer byte ranges (Safari needs 206)", async () => {
  const v = "/assets/videos/a.mp4";
  const full = await get(v);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get("Accept-Ranges"), "bytes");

  const part = await get(v, { range: "bytes=10-19" });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("Content-Range"), "bytes 10-19/100");
  assert.deepEqual(new Uint8Array(await part.arrayBuffer()), VIDEO.slice(10, 20));

  const past = await get(v, { range: "bytes=100-" });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get("Content-Range"), "bytes */100");
  assert.equal((await get(v, { range: "bytes=0-1", "if-range": '"old"' })).status, 200);
});

test("parseRange", () => {
  assert.deepEqual(parseRange("bytes=0-1", 100), { start: 0, end: 1 });
  assert.deepEqual(parseRange("bytes=90-", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=-5", 100), { start: 95, end: 99 });
  assert.deepEqual(parseRange("bytes=50-999", 100), { start: 50, end: 99 });
  assert.equal(parseRange("bytes=-0", 100), "bad");
  for (const v of [null, "bytes=-", "bytes=5-2", "bytes=0-1,5-6", "items=0-1"]) assert.equal(parseRange(v, 100), null, String(v));
});

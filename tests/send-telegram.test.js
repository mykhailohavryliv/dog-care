// node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/send-telegram.js");

const VALID = { name: "Анна", phone: "+380 66 130 88 84", service: "Грумінг" };
let sent;
let tgOk = true;

test.beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = "test-token";
  process.env.TELEGRAM_CHAT_ID = "42";
  sent = [];
  tgOk = true;
  handler._test.hits.clear();
  global.fetch = async (url, opts) => {
    sent.push({ url, body: JSON.parse(opts.body) });
    return { ok: tgOk };
  };
});

async function call({ method = "POST", body = VALID, origin = "https://dogcare.example", host = "dogcare.example", ip = "1.2.3.4" } = {}) {
  const headers = { host, "x-forwarded-for": ip };
  if (origin) headers.origin = origin;
  const res = {
    statusCode: 0,
    body: null,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
  await handler({ method, headers, body }, res);
  return res;
}

test("valid lead is sent as an escaped HTML message", async () => {
  const res = await call({ body: { ...VALID, message: "<i>hi</i>" } });
  assert.equal(res.statusCode, 200);
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /bottest-token\/sendMessage$/);
  assert.equal(sent[0].body.chat_id, "42");
  assert.equal(sent[0].body.parse_mode, "HTML");
  assert.ok(sent[0].body.text.includes("&lt;i&gt;hi&lt;/i&gt;"));
});

test("raw text/parseMode payload (the old open relay) is rejected", async () => {
  const res = await call({
    body: { text: '🐾 <b>Нова заявка</b> <a href="https://evil.example/login">Підтвердьте оплату</a>', parseMode: "HTML" },
  });
  assert.equal(res.statusCode, 400);
  assert.equal(sent.length, 0);
});

test("foreign or missing Origin → 403", async () => {
  assert.equal((await call({ origin: "https://evil.example" })).statusCode, 403);
  assert.equal((await call({ origin: null })).statusCode, 403);
  assert.equal((await call({ origin: "not a url" })).statusCode, 403);
  assert.equal(sent.length, 0);
});

test("non-POST → 405", async () => {
  assert.equal((await call({ method: "GET" })).statusCode, 405);
});

test("invalid phone → 400", async () => {
  const res = await call({ body: { ...VALID, phone: "+380 06 613 08 88" } });
  assert.equal(res.statusCode, 400);
  assert.equal(sent.length, 0);
});

test("extra digit in the phone → 400, nothing sent (D-02)", async () => {
  const res = await call({ body: { ...VALID, phone: "+380 66 123 45 678" } });
  assert.equal(res.statusCode, 400);
  assert.equal(sent.length, 0);
});

test("foreign phone reaches the chat unchanged (D-01)", async () => {
  const res = await call({ body: { ...VALID, phone: "+48123456789" } });
  assert.equal(res.statusCode, 200);
  assert.ok(sent[0].body.text.includes("+48123456789"));
});

test("empty body and broken JSON → 400, nothing sent (TC-10)", async () => {
  for (const body of [null, "", "{", "[]"])
    assert.equal((await call({ body })).statusCode, 400, String(body));
  assert.equal(sent.length, 0);
});

test("10,000-character comment is cut to 1000, the lead is still sent (TC-10)", async () => {
  const res = await call({ body: { ...VALID, message: "я".repeat(10000) } });
  assert.equal(res.statusCode, 200);
  assert.equal(sent[0].body.text.match(/я+$/)[0].length, 1000);
});

test("honeypot filled → fake success, nothing sent", async () => {
  const res = await call({ body: { ...VALID, website: "http://spam" } });
  assert.equal(res.statusCode, 200);
  assert.equal(sent.length, 0);
});

test("string body (no JSON parsing by the platform) is accepted", async () => {
  const res = await call({ body: JSON.stringify(VALID) });
  assert.equal(res.statusCode, 200);
});

test("rate limit: 6th lead from one IP in 10 minutes → 429", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await call()).statusCode, 200);
  assert.equal((await call()).statusCode, 429);
  assert.equal((await call({ ip: "5.6.7.8" })).statusCode, 200);
  assert.equal(sent.length, 6);
});

test("Telegram failure → 502; missing env → 500", async () => {
  tgOk = false;
  assert.equal((await call()).statusCode, 502);
  delete process.env.TELEGRAM_CHAT_ID;
  assert.equal((await call({ ip: "9.9.9.9" })).statusCode, 500);
});

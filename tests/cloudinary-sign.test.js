// node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const handler = require("../api/cloudinary-sign.js");
const { sign, tokenUid } = handler._test;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (uid) => `${b64({ alg: "RS256" })}.${b64({ user_id: uid, sub: uid })}.sig`;
let calls, firestoreStatus;

test.beforeEach(() => {
  process.env.CLOUDINARY_API_KEY = "key123";
  process.env.CLOUDINARY_API_SECRET = "secret";
  calls = [];
  firestoreStatus = 200;
  global.fetch = async (url, opts) => {
    calls.push({ url, auth: opts.headers.Authorization });
    return { status: firestoreStatus };
  };
});

const LIVE = "dog-care.dogcare47.workers.dev";
async function call({ auth, host = LIVE, origin = "https://" + host, method = "POST" } = {}) {
  const headers = { host };
  if (origin) headers.origin = origin;
  if (auth) headers.authorization = auth;
  const res = {
    statusCode: 0, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
  await handler({ method, headers }, res);
  return res;
}

test("signature matches Cloudinary's documented example", () => {
  const params = { eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", public_id: "sample_image", timestamp: 1315060510 };
  assert.equal(sign(params, "abcd"), "bfd09f95f331f558cbd1320e67aa8d488770583e");
});

test("tokenUid reads the uid, rejects garbage", () => {
  assert.equal(tokenUid(token("abc")), "abc");
  assert.equal(tokenUid("nope"), "");
});

test("admin gets signed params; Firestore is asked with the admin's own token", async () => {
  const t = token("uid_1");
  const res = await call({ auth: "Bearer " + t });
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /projects\/dog-care-9aef2\/databases\/\(default\)\/documents\/admins\/uid_1$/);
  assert.equal(calls[0].auth, "Bearer " + t);
  const { cloudName, apiKey, signature, ...params } = res.body;
  assert.equal(apiKey, "key123");
  assert.equal(cloudName, "dfmxtawwk");
  assert.equal(params.folder, "dog-care");
  const str = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
  assert.equal(signature, crypto.createHash("sha1").update(str + "secret").digest("hex"));
  assert.equal(res.headers["Cache-Control"], "no-store");
});

test("on a preview the admin is looked up in the test project, not in the live one", async () => {
  const res = await call({ auth: "Bearer " + token("uid_1"), host: "e2e90bc8-dog-care.dogcare47.workers.dev" });
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /projects\/dog-care-prewie\/databases\//);
});

test("not an admin / bad token / no token → 401, nothing signed", async () => {
  for (const status of [404, 403, 401]) {
    firestoreStatus = status;
    const res = await call({ auth: "Bearer " + token("uid_2") });
    assert.equal(res.statusCode, 401, String(status));
    assert.equal(res.body.signature, undefined);
  }
  assert.equal((await call()).statusCode, 401);
  assert.equal((await call({ auth: "Bearer " + token("../meta/setup") })).statusCode, 401);
});

test("foreign origin → 403, GET → 405, no secret on the server → 503", async () => {
  assert.equal((await call({ auth: "Bearer " + token("u"), origin: "https://evil.example" })).statusCode, 403);
  assert.equal((await call({ method: "GET" })).statusCode, 405);
  delete process.env.CLOUDINARY_API_SECRET;
  const res = await call({ auth: "Bearer " + token("u") });
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.error, "not-configured");
});

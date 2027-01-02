const test = require("node:test");
const assert = require("node:assert/strict");
const init = require("../.github/qa-preview/guard.js");
const { isAllowed, realSignIn, PLACEHOLDER, TEST_PROJECT, TEST_API_KEY } = init;
const { TEST, LIVE } = require("../assets/js/firebase-config.js");
const { report } = require("../.github/qa-preview/report.js");
const { previewUrl } = require("../.github/qa-preview/preview-url.js");

const origin = "https://bf31a1d2-dog-care.dogcare47.workers.dev";

test("the preview agent can read the site and its content", () => {
  for (const [url, method] of [
    [`${origin}/grooming.html`, "GET"],
    ["https://unpkg.com/react@18.3.1/umd/react.production.min.js", "GET"],
    ["https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel?VER=8", "POST"],
  ])
    assert.equal(isAllowed(url, method, origin), true, url);
});

test("the preview agent can't send a lead, sign in, write or leave the preview", () => {
  for (const [url, method] of [
    [`${origin}/api/send-telegram`, "POST"],
    [`${origin}/api/cloudinary-sign`, "POST"],
    ["https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword", "POST"],
    ["https://securetoken.googleapis.com/v1/token", "POST"],
    [`${db}/google.firestore.v1.Firestore/Write/channel?VER=8`, "POST"],
    [`${db}/v1/projects/p/databases/(default)/documents:commit`, "POST"],
    [`${db}/v1/projects/p/databases/(default)/documents/site_content/home`, "PATCH"],
    ["https://api.cloudinary.com/v1_1/x/image/upload", "POST"],
    ["https://dog-care.dogcare47.workers.dev/", "GET"],
    [`${origin}.example.com/`, "GET"],
    ["not a url", "GET"],
  ])
    assert.equal(isAllowed(url, method, origin), false, `${method} ${url}`);
  assert.equal(isAllowed(`${origin}/`, "GET", undefined), false, "closed when the address is unknown");
});

const db = "https://firestore.googleapis.com";
const database = (project) => `projects/${project}/databases/(default)`;
const auth = (action, key = TEST.apiKey) => `https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${key}`;
const commit = (project) => `${db}/v1/${database(project)}/documents:commit`;
const channel = (project) =>
  `${db}/google.firestore.v1.Firestore/Write/channel?VER=8&database=${encodeURIComponent(database(project))}&RID=1`;
const write = (path, project = TEST.projectId) =>
  JSON.stringify({ writes: [{ update: { name: `${database(project)}/documents/${path}`, fields: {} } }] });
const asAdmin = (url, body, method = "POST") => isAllowed(url, method, origin, { admin: true, body });

test("the guard knows the test project of the site", () => {
  assert.equal(TEST_PROJECT, TEST.projectId);
  assert.equal(TEST_API_KEY, TEST.apiKey);
});

test("a signed-in preview agent can save site content in the test project", () => {
  assert.ok(asAdmin(auth("signInWithPassword"), "{}"));
  assert.ok(asAdmin(auth("lookup"), "{}"));
  for (const key of ["site_content/home", "site_content_draft/contacts", "site_content_history/abc"]) {
    assert.ok(asAdmin(commit(TEST.projectId), write(key)), key);
    assert.ok(asAdmin(channel(TEST.projectId), "count=1&req0___data__=" + encodeURIComponent(write(key))), key);
  }
  assert.ok(asAdmin(commit(TEST.projectId), write("site_content_draft/home").replace("{}", '"100% + 5"')));
});

test("a signed-in preview agent can't touch the live project, admins, leads or uploads", () => {
  for (const [url, body] of [
    [auth("signInWithPassword", LIVE.apiKey), "{}"],
    [auth("signUp"), "{}"],
    [auth("update"), "{}"],
    [auth("delete"), "{}"],
    [auth("sendOobCode"), "{}"],
    [commit(LIVE.projectId), write("site_content/home", LIVE.projectId)],
    [commit(TEST.projectId), write("site_content/home", LIVE.projectId)],
    [channel(LIVE.projectId), write("site_content/home", LIVE.projectId)],
    [commit(TEST.projectId), write("admins/someone")],
    [commit(TEST.projectId), write("admins/someone").replaceAll("/", "\\/")],
    [commit(TEST.projectId), write("admins/someone").replace("admins", "\\u0061dmins")],
    [channel(TEST.projectId), "req0___data__=" + encodeURIComponent(write("admins/someone"))],
    [channel(TEST.projectId), "req0___data__=" + encodeURIComponent(write("admin_invites/a@b.co"))],
    [commit(TEST.projectId), write("meta/setup")],
    [commit(TEST.projectId), null],
    [`${origin}/api/send-telegram`, "{}"],
    [`${origin}/api/cloudinary-sign`, "{}"],
    ["https://api.cloudinary.com/v1_1/x/image/upload", "{}"],
  ])
    assert.equal(asAdmin(url, body), false, `${url} ${body}`);
});

test("the real account replaces only the placeholder login", () => {
  const account = { email: "real@example.com", password: "secret" };
  const sent = JSON.parse(realSignIn(JSON.stringify({ ...PLACEHOLDER, returnSecureToken: true }), account));
  assert.deepEqual(sent, { ...account, returnSecureToken: true });
  assert.equal(realSignIn(JSON.stringify({ email: "x@example.com", password: "qa-preview" }), account), null);
  assert.equal(realSignIn(null, account), null);
});

test("the real account never shows in the browser's list of requests", async () => {
  const env = { PREVIEW_ORIGIN: origin, QA_EMAIL: "real@example.com", QA_PASSWORD: "secret" };
  const before = { ...process.env };
  Object.assign(process.env, env);
  try {
    let guard;
    await init({
      page: { context: () => ({ route: async (_, fn) => (guard = fn), routeWebSocket: async () => {}, addInitScript: async () => {} }) },
    });
    const calls = [];
    await guard({
      request: () => ({ url: () => auth("signInWithPassword"), method: () => "POST", postData: () => JSON.stringify(PLACEHOLDER) }),
      fetch: async (o) => (calls.push(["fetch", JSON.parse(o.postData).password]), "response"),
      fulfill: async (o) => calls.push(["fulfill", o.response]),
      continue: async () => calls.push(["continue"]),
      abort: async () => calls.push(["abort"]),
    });
    assert.deepEqual(calls, [["fetch", "secret"], ["fulfill", "response"]]);
  } finally {
    for (const k of Object.keys(env)) before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]);
  }
});

const verdict = (cases, files = ["P1-desktop.png"]) =>
  report({ claims: cases && { cases, not_checked: [] }, files, preview: origin, runUrl: "https://example.test" });
const one = (result, screenshots = ["qa-preview-evidence/P1-desktop.png"]) => [
  { id: "P1", title: "404", result, saw: "текст", steps: ["Відкрити"], screenshots },
];

test("a preview case is green only with a screenshot that exists", () => {
  assert.match(verdict(one("ok")), /^## QA preview: ✅/);
  assert.match(verdict(one("ok"), []), /^## QA preview: ⚠️/);
  assert.match(verdict(one("ok", [])), /^## QA preview: ⚠️/);
  assert.match(verdict(one("unclear")), /^## QA preview: ⚠️/);
  assert.match(verdict([]), /^## QA preview: ⚠️/);
  assert.match(verdict(null), /^## QA preview: ⚠️/);
});

test("a problem is red and says how to repeat it", () => {
  const text = verdict(one("problem"), []);
  assert.match(text, /^## QA preview: ❌/);
  assert.match(text, /1\. Відкрити/);
});

test("the preview address comes only from Cloudflare's comment about this commit", () => {
  const bot = "cloudflare-workers-and-pages[bot]";
  const comment = (url, login = bot, commit_hash = "abc") => ({
    login,
    body: `[cloudflare-bot-data]: #${Buffer.from(JSON.stringify({ rows: [{ commit_hash, deployment_urls: [url] }] })).toString("base64")}\n\ntext`,
  });
  assert.equal(previewUrl([{ login: "someone", body: "hi" }, comment(origin)], "abc"), origin);
  assert.equal(previewUrl([], "abc"), "");
  assert.equal(previewUrl([comment(origin)], "def"), "", "another commit");
  assert.equal(previewUrl([comment(origin, "someone")], "abc"), "", "another author");
  assert.equal(previewUrl([{ login: bot, body: "[cloudflare-bot-data]: #e30=" }], "abc"), "", "no builds yet");
  for (const url of ["https://dog-care.dogcare47.workers.dev", "https://evil.example", `${origin}.evil.example`, `${origin}/x`])
    assert.equal(previewUrl([comment(url)], "abc"), "", url);
});

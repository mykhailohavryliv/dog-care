const test = require("node:test");
const assert = require("node:assert/strict");
const { isAllowed } = require("../.github/qa-preview/guard.js");
const { report } = require("../.github/qa-preview/report.js");

const origin = "https://dog-care-abc.vercel.app";

test("the preview agent can read the site and its content", () => {
  for (const [url, method] of [
    [`${origin}/grooming.html`, "GET"],
    ["https://unpkg.com/react@18.3.1/umd/react.production.min.js", "GET"],
    ["https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel?VER=8", "POST"],
  ])
    assert.equal(isAllowed(url, method, origin), true, url);
});

test("the preview agent can't send a lead, sign in, write or leave the preview", () => {
  const db = "https://firestore.googleapis.com";
  for (const [url, method] of [
    [`${origin}/api/send-telegram`, "POST"],
    [`${origin}/api/cloudinary-sign`, "POST"],
    ["https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword", "POST"],
    ["https://securetoken.googleapis.com/v1/token", "POST"],
    [`${db}/google.firestore.v1.Firestore/Write/channel?VER=8`, "POST"],
    [`${db}/v1/projects/p/databases/(default)/documents:commit`, "POST"],
    [`${db}/v1/projects/p/databases/(default)/documents/site_content/home`, "PATCH"],
    ["https://api.cloudinary.com/v1_1/x/image/upload", "POST"],
    ["https://dog-care.vercel.app/", "GET"],
    [`${origin}.example.com/`, "GET"],
    ["not a url", "GET"],
  ])
    assert.equal(isAllowed(url, method, origin), false, `${method} ${url}`);
  assert.equal(isAllowed(`${origin}/`, "GET", undefined), false, "closed when the address is unknown");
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

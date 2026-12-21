// node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/seo.js");

function call(file, host = "dogcare.example") {
  const res = {
    headers: {}, statusCode: 0, body: "",
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    send(b) { this.body = b; return this; },
  };
  handler({ query: { file }, headers: { host } }, res);
  return res;
}

test("robots.txt: admin closed, absolute sitemap URL from the host", () => {
  const r = call("robots");
  assert.equal(r.statusCode, 200);
  assert.match(r.headers["Content-Type"], /text\/plain/);
  assert.match(r.body, /^Disallow: \/admin\.html$/m);
  assert.match(r.body, /^Sitemap: https:\/\/dogcare\.example\/sitemap\.xml$/m);
});

test("sitemap.xml lists the public pages", () => {
  const r = call("sitemap");
  assert.match(r.headers["Content-Type"], /xml/);
  for (const p of ["/", "/grooming.html", "/privacy.html"])
    assert.ok(r.body.includes(`<loc>https://dogcare.example${p}</loc>`), p);
  assert.ok(!r.body.includes("admin"));
});

test("anything else → 404", () => {
  assert.equal(call("x").statusCode, 404);
});

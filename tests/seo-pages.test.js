// node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

for (const f of ["index.html", "grooming.html", "privacy.html"]) {
  test(`${f}: indexable, unique title, description and share card`, () => {
    const html = read(f);
    assert.doesNotMatch(html, /<meta[^>]+name="robots"[^>]+noindex/i);
    assert.match(html, /<title>[^<]{10,}<\/title>/);
    assert.match(html, /name="description"\s+content="[^"]{40,}"/);
    assert.match(html, /property="og:title"/);
    assert.match(html, /property="og:description"/);
  });
}

test("titles differ between public pages", () => {
  const titles = ["index.html", "grooming.html", "privacy.html"].map((f) => read(f).match(/<title>([^<]*)<\/title>/)[1]);
  assert.equal(new Set(titles).size, titles.length);
});

test("privacy.html sets a canonical link without query or hash", () => {
  assert.match(read("privacy.html"), /rel = "canonical"[\s\S]*location\.origin \+ location\.pathname/);
});

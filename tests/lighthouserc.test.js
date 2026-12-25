// Lighthouse targets from issue #39: they are written down in lighthouserc.json and only warn
// (not fail) until the heavy video is fixed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { ci } = require("../lighthouserc.json");

test("Lighthouse checks the home and grooming pages in mobile mode", () => {
  assert.equal(ci.collect.settings.formFactor, "mobile");
  assert.deepEqual(
    ci.collect.url.map((u) => new URL(u).pathname),
    ["/index.html", "/grooming.html"],
  );
});

test("Lighthouse targets are LCP 2.5 s, CLS 0.1, TBT 200 ms, accessibility and SEO 90", () => {
  const a = ci.assert.assertions;
  assert.equal(a["largest-contentful-paint"][1].maxNumericValue, 2500);
  assert.equal(a["cumulative-layout-shift"][1].maxNumericValue, 0.1);
  assert.equal(a["total-blocking-time"][1].maxNumericValue, 200);
  assert.equal(a["categories:accessibility"][1].minScore, 0.9);
  assert.equal(a["categories:seo"][1].minScore, 0.9);
});

test("the job log shows every measured value, not only the missed targets", () => {
  assert.equal(ci.assert.includePassedAssertions, true);
});

test("thresholds only warn, they don't block merging", () => {
  for (const [name, [level]] of Object.entries(ci.assert.assertions)) assert.equal(level, "warn", name);
});

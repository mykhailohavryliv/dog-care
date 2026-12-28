const test = require("node:test");
const assert = require("node:assert/strict");
const { report } = require("../.github/qa-auto/report.js");

const run = (title, status = "passed", ...more) => ({
  title,
  tests: [status, ...more].map((st, i) => ({
    projectName: i ? "mobile" : "desktop",
    status: { passed: "expected", failed: "unexpected", skipped: "skipped" }[st],
    results: [{ status: st }],
  })),
});
const full = (specs, ids = ["K1"]) =>
  report({
    claims: { criteria: ids.map((id) => ({ id, text: "текст" })), not_checked: [] },
    results: { suites: [{ specs }] },
    issue: 1,
    runUrl: "https://example.test",
  });
const verdict = (ids, specs) =>
  report({
    claims: ids && { criteria: ids.map((id) => ({ id, text: "текст" })), not_checked: [] },
    results: specs && { suites: [{ specs }] },
    issue: 1,
    runUrl: "https://example.test",
  }).split("\n")[0];

test("green only when every criterion has a passing test", () => {
  assert.match(verdict(["K1", "K2"], [run("K1: а"), run("K2: б")]), /✅/);
  assert.match(verdict(["K1", "K2"], [run("K1: а")]), /⚠️/);
  assert.match(verdict(["K1"], [run("K10: а")]), /⚠️/);
});

test("a failed test and a successful attack are problems", () => {
  assert.match(verdict(["K1"], [run("K1: а", "failed")]), /❌/);
  assert.match(verdict(["K1"], [run("K1: а", "passed", "failed")]), /❌/);
  assert.match(verdict(["K1"], [run("K1: а"), run("X: б", "failed")]), /❌/);
});

test("never green when the agent or the test run gave nothing", () => {
  assert.match(verdict(null, null), /⚠️/);
  assert.match(verdict(null, [run("K1: а")]), /⚠️/);
  assert.match(verdict(["K1"], null), /⚠️/);
});

test("text from the agent can't mention people or break the table", () => {
  const out = report({
    claims: { criteria: [{ id: "K1", text: "@someone <img> a | b\nc" }], not_checked: [] },
    results: { suites: [{ specs: [run("K1: а")] }] },
    issue: 1,
    runUrl: "https://example.test",
  });
  const row = out.split("\n").find((l) => l.startsWith("| K1."));
  assert.equal(row.split("|").length, 5);
  assert.doesNotMatch(row, /@|<img/);
});

test("skipped in one project and passed in another is a pass, not a failure", () => {
  const out = full([run("K1: а", "skipped", "passed"), run("X: б", "passed", "skipped")]);
  assert.match(out.split("\n")[0], /✅/);
  const row = out.split("\n").find((l) => l.startsWith("| K1."));
  assert.match(row, /\| ✅ \|/);
  assert.match(row, /desktop – , mobile ✓|desktop –, mobile ✓/);
  assert.doesNotMatch(out, /❌/);
});

test("a real failure in one project is still a failure", () => {
  const out = full([run("K1: а", "skipped", "failed")]);
  assert.match(out.split("\n")[0], /❌/);
  assert.match(out.split("\n").find((l) => l.startsWith("| K1.")), /\| ❌ \|/);
});

test("a criterion whose tests were all skipped is neither green nor red", () => {
  const out = full([run("K1: а", "skipped", "skipped")]);
  const row = out.split("\n").find((l) => l.startsWith("| K1."));
  assert.match(row, /не запускався/);
  assert.doesNotMatch(row, /✅|❌/);
  assert.match(out.split("\n")[0], /⚠️/);
});

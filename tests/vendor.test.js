// React is served by the site itself (assets/js/vendor), so the home page works when a CDN is down.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

for (const [pkg, file] of [
  ["react", "react.production.min.js"],
  ["react-dom", "react-dom.production.min.js"],
]) {
  test(`assets/js/vendor/${file} is the version from package.json`, () => {
    assert.equal(read(`assets/js/vendor/${file}`), read(`node_modules/${pkg}/umd/${file}`));
  });
}

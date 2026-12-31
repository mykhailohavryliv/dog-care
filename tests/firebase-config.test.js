// node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const { configFor } = require("../assets/js/firebase-config.js");

const project = (host) => configFor(host).projectId;

test("the live addresses use the live project", () => {
  for (const host of [
    "dog-care-sandy.vercel.app",
    "dog-care.mykhailo-havryliv-work.workers.dev",
    "dog-care.dogcare47.workers.dev",
    "dogcare.com.ua",
    "www.dogcare.com.ua",
    "DOG-CARE-SANDY.vercel.app",
    "dog-care-sandy.vercel.app:443",
  ])
    assert.equal(project(host), "dog-care-9aef2", host);
});

test("previews, localhost and unknown addresses use the test project", () => {
  for (const host of [
    "dog-care-r4lamxx6d-mykhailohavrylivs-projects.vercel.app",
    "dog-care-git-claude-issue-25-cb41aa-mykhailohavrylivs-projects.vercel.app",
    "e2e90bc8-dog-care.mykhailo-havryliv-work.workers.dev",
    "e2e90bc8-dog-care.dogcare47.workers.dev",
    "test.dogcare47.workers.dev",
    "test.dogcare.com.ua",
    "dogcare.com.ua.evil.example",
    "localhost:3000",
    "127.0.0.1",
    "dog-care-sandy.vercel.app.evil.example",
    "unknown.example",
    "",
    undefined,
  ])
    assert.equal(project(host), "dog-care-prewie", String(host));
});

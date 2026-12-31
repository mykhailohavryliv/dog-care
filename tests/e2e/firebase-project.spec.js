const { test, expect } = require("./fixtures");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "../..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

// Serves the repository's files under another address and returns the projectId the page starts with.
async function projectOn(page, origin, file) {
  await page.addInitScript(() => {
    window.firebase = { initializeApp: (config) => (window.__projectId = config.projectId) };
  });
  await page.route(origin + "/**", (route) => {
    const p = path.join(root, decodeURIComponent(new URL(route.request().url()).pathname));
    const contentType = TYPES[path.extname(p)];
    return contentType && fs.existsSync(p) ? route.fulfill({ path: p, contentType }) : route.abort();
  });
  await page.goto(origin + file, { waitUntil: "commit" });
  await page.waitForFunction(() => window.__projectId);
  return page.evaluate(() => window.__projectId);
}

for (const file of ["/index.html", "/grooming.html"]) {
  test(`${file} reads the live base on the live site and the test base on a preview`, async ({ page }) => {
    expect(await projectOn(page, "https://dog-care-sandy.vercel.app", file)).toBe("dog-care-9aef2");
    expect(await projectOn(page, "https://dog-care.dogcare47.workers.dev", file)).toBe("dog-care-9aef2");
    expect(await projectOn(page, "https://dogcare.com.ua", file)).toBe("dog-care-9aef2");
    expect(await projectOn(page, "https://www.dogcare.com.ua", file)).toBe("dog-care-9aef2");
    expect(await projectOn(page, "https://dog-care-abc123-team.vercel.app", file)).toBe("dog-care-prewie");
  });
}

// admin.html needs auth() right after start, so it gets a stub that has it.
test("admin.html works with the live base on the live site and with the test base on a preview", async ({ page }) => {
  await page.addInitScript(() => {
    const auth = { onAuthStateChanged() {} };
    const doc = { get: async () => ({ exists: true, data: () => ({}) }) };
    const stub = { auth: () => auth, firestore: () => ({ collection: () => ({ doc: () => doc }) }) };
    let current;
    Object.defineProperty(window, "firebase", {
      get: () => current,
      set: (v) => (current = { ...stub, ...v }),
    });
  });
  expect(await projectOn(page, "https://dog-care-sandy.vercel.app", "/admin.html")).toBe("dog-care-9aef2");
  expect(await projectOn(page, "https://dog-care.dogcare47.workers.dev", "/admin.html")).toBe("dog-care-9aef2");
  expect(await projectOn(page, "https://dogcare.com.ua", "/admin.html")).toBe("dog-care-9aef2");
  expect(await projectOn(page, "https://www.dogcare.com.ua", "/admin.html")).toBe("dog-care-9aef2");
  expect(await projectOn(page, "https://dog-care-abc123-team.vercel.app", "/admin.html")).toBe("dog-care-prewie");
});

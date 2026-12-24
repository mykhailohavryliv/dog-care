// The site in a closed box: nothing leaves the machine, so tests never create real leads
// and never depend on Firestore, Telegram or a CDN being up.
//  - CDN libraries come from node_modules. The browser still checks their SRI hashes, so a version
//    changed on the page but not in package.json (or a wrong hash) fails the tests.
//  - Firebase is a stub without Firestore: the pages render the defaults from site-content.js.
//  - /api/send-telegram is answered here; `leads` collects what the page posted.
const path = require("node:path");
const { test: base, expect } = require("@playwright/test");

const lib = (p) => path.join(__dirname, "../../node_modules", p);
const CDN = {
  "https://unpkg.com/react@18.3.1/umd/react.production.min.js": lib("react/umd/react.production.min.js"),
  "https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js": lib("react-dom/umd/react-dom.production.min.js"),
  "https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js": lib("gsap/dist/gsap.min.js"),
  "https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/ScrollTrigger.min.js": lib("gsap/dist/ScrollTrigger.min.js"),
};

const test = base.extend({
  // Set to an HTTP status to make the lead endpoint fail: test.use({ leadStatus: 500 })
  leadStatus: [200, { option: true }],

  // Hosts that are "down" for the test: any request to a URL containing one of these fails.
  // test.use({ blocked: ["unpkg.com"] })
  blocked: [[], { option: true }],

  // What the page gets instead of Firebase: "stub" (no Firestore, default), "failing" (Firestore
  // rejects every read) or "missing" (the SDK never loads, so there is no `firebase` at all).
  firebaseMode: ["stub", { option: true }],

  leads: [
    async ({ page, baseURL, leadStatus, blocked, firebaseMode }, use) => {
      const leads = [];
      await page.addInitScript((mode) => {
        if (mode === "missing") return;
        const failing = () => {
          const rejected = () => Promise.reject(new Error("firestore unavailable"));
          const ref = { get: rejected, orderBy: () => ref, where: () => ref, limit: () => ref };
          return { collection: () => ({ ...ref, doc: () => ({ get: rejected }) }) };
        };
        window.firebase = { initializeApp() {} };
        if (mode === "failing") window.firebase.firestore = failing;
      }, firebaseMode);
      await page.route("**/*", (route) => {
        const url = route.request().url();
        if (new URL(url).pathname === "/api/send-telegram") {
          leads.push(route.request().postDataJSON());
          return route.fulfill({ status: leadStatus, json: { ok: leadStatus === 200 } });
        }
        if (url.startsWith(baseURL)) return route.continue();
        if (blocked.some((h) => url.includes(h))) return route.abort();
        if (CDN[url])
          return route.fulfill({
            path: CDN[url],
            contentType: "text/javascript",
            headers: { "Access-Control-Allow-Origin": "*" },
          });
        return route.abort();
      });
      await use(leads);
    },
    { auto: true },
  ],

  // Every test also fails on an uncaught JavaScript error on the page.
  pageErrors: [
    async ({ page }, use) => {
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await use(errors);
      expect(errors, "uncaught errors on the page").toEqual([]);
    },
    { auto: true },
  ],
});

module.exports = { test, expect };

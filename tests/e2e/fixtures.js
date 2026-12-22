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

  leads: [
    async ({ page, baseURL, leadStatus }, use) => {
      const leads = [];
      await page.addInitScript(() => {
        window.firebase = { initializeApp() {} };
      });
      await page.route("**/*", (route) => {
        const url = route.request().url();
        if (new URL(url).pathname === "/api/send-telegram") {
          leads.push(route.request().postDataJSON());
          return route.fulfill({ status: leadStatus, json: { ok: leadStatus === 200 } });
        }
        if (url.startsWith(baseURL)) return route.continue();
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

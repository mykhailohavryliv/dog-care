// TC-23: axe finds no critical or serious accessibility problems on the public pages.
const { AxeBuilder } = require("@axe-core/playwright");
const { test, expect } = require("./fixtures");

// Problems that already have an issue. The fix removes its line here, and the test then guards it.
const KNOWN = [
  { issue: 76, page: "grooming.html", rule: "color-contrast", target: /^\.gp-c\d / },
  { issue: 75, page: "grooming.html", rule: "aria-hidden-focus", target: /^#booking-modal$/ },
  { issue: 77, page: "grooming.html", rule: "color-contrast", target: /\.dc-nav-(link|cta)/ },
  { issue: 78, page: "grooming.html", rule: "color-contrast", target: /^(#bk-|\.bk-|a\[href\$="privacy\.html"\]\[target)/ },
];

async function expectNoSeriousProblems(page, file) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found = violations
    .filter((v) => v.impact === "critical" || v.impact === "serious")
    .flatMap((v) => v.nodes.map((n) => ({ rule: v.id, target: n.target.join(" "), why: n.failureSummary })))
    .filter((f) => !KNOWN.some((k) => k.page === file && k.rule === f.rule && k.target.test(f.target)));
  expect(found, `critical and serious axe violations on ${file}`).toEqual([]);
}

// Sections appear while scrolling, axe doesn't check what is still transparent.
async function scrollToEnd(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  await page.waitForTimeout(1500); // the last transitions
}

for (const file of ["index.html", "grooming.html", "privacy.html"]) {
  test(`${file}: no critical or serious axe violations`, async ({ page }) => {
    await page.goto("/" + file);
    await expect(page.locator("h1")).toBeVisible();
    await page.waitForTimeout(1500); // the first screen fades in
    await expectNoSeriousProblems(page, file);
    await scrollToEnd(page);
    await expectNoSeriousProblems(page, file);
  });
}

test("grooming.html: no critical or serious axe violations in the open booking form", async ({ page }) => {
  await page.goto("/grooming.html");
  await page.locator(".foot-cta-btn:visible").first().click();
  await expect(page.locator("#bk-form")).toBeVisible();
  await page.locator("#bk-name").fill("Марія");
  await page.locator("#bk-phone").fill("06613");
  await page.locator(".bk-submit").click(); // the error message is checked too
  await expect(page.locator("#bk-phone-err")).toBeVisible();
  await page.waitForTimeout(500);
  await expectNoSeriousProblems(page, "grooming.html");
});

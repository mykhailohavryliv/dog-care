const { test, expect } = require("./fixtures");

// The Firebase SDK (gstatic) failed to load: the page must still show the defaults without errors.
test("grooming page works when the Firebase SDK is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    delete window.firebase;
  });
  await page.goto("/grooming.html");
  await expect(page.locator("h1")).toBeVisible();
  await page.locator(".foot-cta-btn:visible").first().click();
  await expect(page.locator("#bk-form")).toBeVisible();
  await expect(page.locator("a[href^='tel:']").first()).toBeAttached();
});

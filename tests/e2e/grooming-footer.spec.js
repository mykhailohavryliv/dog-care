const { test, expect } = require("./fixtures");

test("grooming footer has no link to the admin panel", async ({ page }) => {
  await page.goto("/grooming.html");
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.locator("footer a[href*='admin']")).toHaveCount(0);
  await expect(page.locator("footer").getByText("адмін", { exact: true })).toHaveCount(0);
  // the privacy link next to it stays
  await expect(page.locator("footer a[href='privacy.html']")).toHaveCount(1);
});

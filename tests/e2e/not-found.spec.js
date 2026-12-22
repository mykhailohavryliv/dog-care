const { test, expect } = require("./fixtures");

test("404 page links to the home page, is not indexed and fits the screen", async ({ page }) => {
  await page.goto("/404.html");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const link = page.getByRole("link", { name: "На головну" });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

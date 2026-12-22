const { test, expect } = require("./fixtures");

test.use({ viewport: { width: 390, height: 800 } });

test("mobile menu closes on Escape and focus returns to the burger", async ({ page }) => {
  await page.goto("/grooming.html");
  await expect(page.locator("h1")).toBeVisible();
  await page.locator("#burger").click();
  await expect(page.locator("#mobileMenu")).toHaveClass(/open/);

  await page.keyboard.press("Escape");

  await expect(page.locator("#mobileMenu")).not.toHaveClass(/open/);
  await expect(page.locator("#burger")).not.toHaveClass(/open/);
  await expect(page.locator("#burger")).toBeFocused();
});

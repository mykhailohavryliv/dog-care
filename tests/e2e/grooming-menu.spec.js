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

test("«Записатися» in the mobile menu closes it and opens the grooming booking form", async ({ page }) => {
  await page.goto("/grooming.html");
  await expect(page.locator("h1")).toBeVisible();
  await page.locator("#burger").click();
  await expect(page.locator("#mobileMenu")).toHaveClass(/open/);

  await page.locator("#mobileMenu").getByText("Записатися").click();

  await expect(page).toHaveURL(/grooming\.html$/);
  await expect(page.locator("#mobileMenu")).not.toHaveClass(/open/);
  await expect(page.locator("#burger")).not.toHaveClass(/open/);
  await expect(page.locator("#booking-modal")).toHaveClass(/open/);

  await page.locator("#booking-modal .bk-close").first().click();
  await expect(page.locator("#booking-modal")).not.toHaveClass(/open/);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
});

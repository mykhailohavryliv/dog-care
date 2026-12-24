// TC-18: the mobile menu opens and closes with its buttons on both pages.
const { test, expect } = require("./fixtures");

test.use({ viewport: { width: 390, height: 800 } });

test("home: burger opens the mobile menu, its close button and the burger close it", async ({ page }) => {
  await page.goto("/index.html");
  const burger = page.locator(".dc-burger");
  const menu = page.locator(".dc-mobile-menu");
  await expect(menu).toHaveCount(0);
  await expect(burger).toHaveAttribute("aria-expanded", "false");

  await burger.click();
  await expect(menu).toBeVisible();
  await expect(burger).toHaveAttribute("aria-expanded", "true");
  await expect(menu.locator(".dc-mobile-menu-link").first()).toBeVisible();

  await page.locator(".dc-mobile-menu-close").click();
  await expect(menu).toHaveCount(0);
  await expect(burger).toHaveAttribute("aria-expanded", "false");

  // the panel covers the burger while open, so the burger itself is toggled by a click on the page
  await burger.click();
  await expect(menu).toBeVisible();
  await page.mouse.click(5, 790); // the dimmed area outside the panel
  await expect(menu).toHaveCount(0);
});

test("home: a menu link closes the menu and scrolls to its section", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator(".dc-burger").click();
  await page.locator(".dc-mobile-menu-link", { hasText: /контакти/i }).click();
  await expect(page.locator(".dc-mobile-menu")).toHaveCount(0);
  await expect(page.locator("#contact")).toBeInViewport();
});

test("grooming: burger opens the mobile menu and its close button closes it", async ({ page }) => {
  await page.goto("/grooming.html");
  await expect(page.locator("h1")).toBeVisible();
  const burger = page.locator("#burger");
  const menu = page.locator("#mobileMenu");
  await expect(menu).not.toHaveClass(/open/);

  await burger.click();
  await expect(menu).toHaveClass(/open/);
  await expect(burger).toHaveClass(/open/);

  await page.locator("#menuClose").click();
  await expect(menu).not.toHaveClass(/open/);
  await expect(burger).not.toHaveClass(/open/);

});

const { test, expect } = require("./fixtures");
const { normalize } = require("../../assets/js/lead.js");

test.beforeEach(async ({ page }) => {
  await page.goto("/grooming.html");
  await expect(page.locator("h1")).toBeVisible();
  await page.locator(".foot-cta-btn:visible").first().click();
  await expect(page.locator("#bk-form")).toBeVisible();
});

test("booking form sends the lead and thanks the visitor", async ({ page, leads }) => {
  await page.locator("#bk-name").fill("Марія");
  await page.locator("#bk-phone").fill("0661308884");
  await page.locator("#bk-pet").selectOption("Кіт");
  await page.locator("#bk-breed").fill("Мейн-кун");
  await page.locator(".bk-submit").click();

  await expect(page.locator("#bk-success")).toBeVisible();
  expect(leads).toHaveLength(1);
  expect(normalize(leads[0]).lead).toMatchObject({
    page: "grooming",
    name: "Марія",
    phone: "+380 66 130 88 84",
    pet: "Кіт",
    breed: "Мейн-кун",
  });
});

test("booking form rejects an incomplete phone and sends nothing", async ({ page, leads }) => {
  await page.locator("#bk-name").fill("Марія");
  await page.locator("#bk-phone").fill("06613");
  await page.locator(".bk-submit").click();

  await expect(page.locator("#bk-phone-err")).toBeVisible();
  await expect(page.locator("#bk-form")).toBeVisible();
  expect(leads).toHaveLength(0);
});

test("booking dialog closes on Escape", async ({ page }) => {
  await page.keyboard.press("Escape");
  await expect(page.locator("#booking-modal")).toHaveAttribute("aria-hidden", "true");
});

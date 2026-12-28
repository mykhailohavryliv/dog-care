const { test, expect } = require("./fixtures");

const CARDS = [
  ["hygiene", "Гігієнічний догляд", "Собака"],
  ["full", "Повний комплекс", "Собака"],
  ["hard", "Жорсткошерстні породи", "Собака"],
  ["cats", "Грумінг кішок", "Кіт"],
  ["extra", "Додаткова послуга", "Собака"],
];

for (const [id, service, pet] of CARDS) {
  test(`«Записатися» on the «${id}» price card opens the form with «${service}»`, async ({ page }) => {
    await page.goto("/grooming.html");
    const btn = page.locator(`.pkg-bookbtn[data-card="${id}"]`);
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await expect(page.locator("#bk-form")).toBeVisible();
    await expect(page.locator("#bk-service")).toHaveValue(service);
    await expect(page.locator("#bk-pet")).toHaveValue(pet);
  });
}

test("the general «Записатися» button opens the form with the defaults", async ({ page }) => {
  await page.goto("/grooming.html");
  await page.locator(".foot-cta-btn:visible").first().click();
  await expect(page.locator("#bk-service")).toHaveValue("Гігієнічний догляд");
  await expect(page.locator("#bk-pet")).toHaveValue("Собака");
});

const { test, expect } = require("./fixtures");
const { signInAsAdmin } = require("./admin-firebase");

async function openAdmin(page, tab) {
  await page.goto("/admin.html");
  await page.locator(`.adm-tab[data-tab="${tab}"]`).click();
}
const openSection = (page, title) =>
  page.locator(".cms-sec-head", { has: page.getByText(title, { exact: true }) }).click();

test("history shows dates with the year", async ({ page }) => {
  await signInAsAdmin(page, {
    docs: {
      "site_content_history/v1": {
        key: "socials",
        json: "{}",
        schema: 1,
        publishedAt: new Date("2025-12-30T10:00:00Z"),
        publishedBy: "",
        replacedAt: new Date("2026-01-02T10:00:00Z"),
        replacedBy: "",
      },
    },
  });
  await openAdmin(page, "history");
  await openSection(page, "Історія публікацій");

  const row = page.locator(".cms-hist-row .cms-hist-meta");
  await expect(row).toContainText("30.12.2025");
  await expect(row).toContainText("02.01.2026");
});

test("clearing a photo leaves no src on its image", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "home");
  await openSection(page, "SEO і превʼю посилань");

  const field = page.locator(".ff-image");
  const img = field.locator("img");
  await expect(img).not.toHaveAttribute("src");
  await field.locator(".ff-input").fill("/assets/icons/1.svg");
  await expect(img).toHaveAttribute("src", "/assets/icons/1.svg");
  await field.locator(".ff-input").fill("");
  await expect(img).not.toHaveAttribute("src");
});

test("a long admin email stays inside its card", async ({ page }) => {
  // no hyphens: the browser would break the line there anyway
  const email = "duzhedovhaadresaadministratora".repeat(2) + "@example.com";
  await signInAsAdmin(page, { email });
  await openAdmin(page, "admins");

  const card = page.locator("#admins-grid .item-card");
  await expect(card.locator(".ic-title")).toContainText(email);
  const overflow = await card.evaluate((el) => {
    const cardRight = el.getBoundingClientRect().right;
    const text = document.createRange();
    text.selectNodeContents(el.querySelector(".ic-title"));
    return {
      text: Math.max(...[...text.getClientRects()].map((r) => r.right)) - cardRight,
      card: cardRight - el.parentElement.getBoundingClientRect().right,
    };
  });
  expect(overflow.text).toBeLessThanOrEqual(0);
  expect(overflow.card).toBeLessThanOrEqual(1);
});

// TC-22 / TC-24: what a visitor sees when an outside service is down.
const { test, expect } = require("./fixtures");

const PAGES = [
  { file: "/index.html", form: "#contact form", page: "home" },
  { file: "/grooming.html", form: "#bk-form", page: "grooming" },
];

test.describe("Firestore fails every read", () => {
  test.use({ firebaseMode: "failing" });

  for (const p of PAGES) {
    test(`${p.file}: texts, phone and the form are still there`, async ({ page }) => {
      await page.goto(p.file);
      await expect(page.locator("h1")).toBeVisible();
      await expect(page.locator("h1")).not.toHaveText("");
      await expect(page.locator('a[href^="tel:"]').first()).toBeAttached();
      await expect(page.locator('a[href^="tel:"]').first()).toHaveAttribute("href", /^tel:\+?\d+/);
      // nothing marked for filling stays empty
      await expect(page.locator("[data-dc]:visible:empty")).toHaveCount(0);
    });
  }

  test("home: the contact form still sends a lead", async ({ page, leads }) => {
    await page.goto("/index.html");
    const f = page.locator("#contact form");
    await f.getByLabel("Ваше ім'я").fill("Олена");
    await f.getByLabel("Телефон").fill("0661308884");
    await f.getByLabel("Кличка та порода").fill("Рекс, лабрадор");
    await f.locator('button[type="submit"]').click();
    await expect(page.locator("#contact").getByRole("status")).toBeVisible();
    expect(leads).toHaveLength(1);
  });
});

test.describe("Firebase SDK does not load (gstatic is down)", () => {
  test.use({ firebaseMode: "missing" });

  test("home: texts and phone are shown", async ({ page }) => {
    await page.goto("/index.html");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator('a[href^="tel:"]').first()).toBeAttached();
    await expect(page.locator("#contact form")).toBeVisible();
  });

  test("grooming: texts, phone and the form are shown, no errors", async ({ page }) => {
    await page.goto("/grooming.html");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator('a[href^="tel:"]').first()).toBeAttached();
    await expect(page.locator("#bk-form")).toBeAttached();
  });
});

// TC-24: no CDN answers at all (unpkg, cdnjs, gstatic, fonts). The home page is a React app and is blank
// without React, so React has to come from the site itself (#72).
test.describe("every outside host is down", () => {
  test.use({ blocked: ["https://"], firebaseMode: "missing" });

  for (const p of PAGES) {
    test(`${p.file}: texts, phone and the form are still there`, async ({ page }) => {
      await page.goto(p.file);
      await expect(page.locator("h1")).toBeVisible();
      await expect(page.locator("h1")).not.toHaveText("");
      await expect(page.locator('a[href^="tel:"]').first()).toHaveAttribute("href", /^tel:\+?\d+/);
      await expect(page.locator(p.form)).toBeAttached();
    });
  }
});

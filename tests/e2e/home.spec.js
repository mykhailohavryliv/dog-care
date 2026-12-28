const { test, expect } = require("./fixtures");
const { normalize } = require("../../assets/js/lead.js");

const form = (page) => page.locator("#contact form");

test.beforeEach(async ({ page }) => {
  await page.goto("/index.html");
});

test("home page renders its main sections", async ({ page }) => {
  await expect(page).toHaveTitle(/Dog Care/);
  await expect(page.locator("h1")).toBeVisible();
  for (const id of ["about", "services", "team", "pricing", "contact"])
    await expect(page.locator(`#${id}`), id).toBeVisible();
});

test("contact form sends the lead and thanks the visitor", async ({ page, leads }) => {
  const f = form(page);
  await f.getByLabel("Ваше ім'я").fill("Олена");
  await f.getByLabel("Телефон").fill("0661308884");
  await f.getByLabel("Кличка та порода").fill("Рекс, лабрадор");
  await f.locator('button[type="submit"]').click();

  await expect(page.locator("#contact").getByRole("status")).toBeVisible();
  expect(leads).toHaveLength(1);
  // the server's own validation accepts exactly what the page posted
  expect(normalize(leads[0]).lead).toMatchObject({
    page: "home",
    name: "Олена",
    phone: "+380 66 130 88 84",
    pet: "Рекс, лабрадор",
  });
});

test("contact form rejects an incomplete phone and sends nothing", async ({ page, leads }) => {
  const f = form(page);
  await f.getByLabel("Ваше ім'я").fill("Олена");
  await f.getByLabel("Телефон").fill("06613");
  await f.locator('button[type="submit"]').click();

  await expect(f.getByRole("alert")).toContainText("Перевірте номер");
  await expect(f.getByLabel("Телефон")).toBeFocused();
  expect(leads).toHaveLength(0);
});

test.describe("when the server fails", () => {
  test.use({ leadStatus: 500 });

  test("contact form shows an error and keeps what was typed", async ({ page }) => {
    const f = form(page);
    await f.getByLabel("Ваше ім'я").fill("Олена");
    await f.getByLabel("Телефон").fill("0661308884");
    await f.locator('button[type="submit"]').click();

    await expect(f.getByRole("alert")).toContainText("Не вдалося надіслати заявку");
    await expect(f.getByLabel("Ваше ім'я")).toHaveValue("Олена");
    await expect(f.locator('button[type="submit"]')).toBeEnabled();
  });
});

test.describe("with no services", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("dc_services", "[]");
      localStorage.setItem("dc_content_schema", "99");
    });
    await page.goto("/index.html");
  });

  test("the home page still renders the other sections", async ({ page }) => {
    await expect(page.locator("h1")).toBeVisible();
    for (const id of ["about", "team", "pricing", "contact"]) await expect(page.locator(`#${id}`), id).toBeVisible();
  });

  test("the contact form still sends a lead", async ({ page, leads }) => {
    const f = form(page);
    await f.getByLabel("Ваше ім'я").fill("Олена");
    await f.getByLabel("Телефон").fill("0661308884");
    await f.getByLabel("Кличка та порода").fill("Рекс, лабрадор");
    await f.locator('button[type="submit"]').click();
    await expect(page.locator("#contact").getByRole("status")).toBeVisible();
    expect(leads).toHaveLength(1);
  });
});

test("images whose size comes from the file reserve their space", async ({ page }) => {
  // the others sit in boxes with a fixed aspect-ratio / absolute fill
  for (const sel of [".dc-process-center", ".dc-about-dog"]) {
    const img = page.locator(sel);
    await expect(img, sel).toHaveAttribute("width", /^\d+$/);
    await expect(img, sel).toHaveAttribute("height", /^\d+$/);
  }
  // attributes don't stretch the photo: rendered ratio equals the file's
  const r = await page.locator(".dc-process-center").evaluate((i) => i.getBoundingClientRect());
  expect(r.width / r.height).toBeCloseTo(316 / 447, 1);
});

test("hero video: photo on phones without downloading the video, small video on desktop", async ({ page, isMobile }) => {
  const videos = [];
  page.on("request", (r) => /\.mp4($|\?)/.test(r.url()) && videos.push(r.url()));
  await page.goto("/index.html");
  const v = page.locator(".dc-hero-video");
  await expect(v).toHaveAttribute("poster", /hero-home\.webp$/);
  await page.waitForTimeout(500);
  if (isMobile) {
    expect(videos).toHaveLength(0);
    await expect(v).not.toHaveAttribute("src", /.+/);
  } else {
    await expect(v).toHaveAttribute("src", /hero-home\.mp4$/);
    expect(require("fs").statSync("assets/videos/hero-home.mp4").size).toBeLessThan(2 * 1024 * 1024);
  }
});

test("hero text has size-matched fallback fonts, so web fonts don't shift it (CLS)", async ({ page }) => {
  const sub = page.locator(".dc-hero-sub").first();
  const family = await sub.evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family).toContain("Manrope Fallback");
  const h1 = await page.locator("h1").evaluate((el) => getComputedStyle(el).fontFamily);
  expect(h1).toContain("Unbounded Fallback");
  const rules = await page.evaluate(() =>
    [...document.styleSheets]
      .flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } })
      .filter((r) => r.type === CSSRule.FONT_FACE_RULE && /Fallback/.test(r.style.fontFamily))
      .map((r) => r.style.getPropertyValue("size-adjust")),
  );
  expect(rules).toHaveLength(2);
  for (const v of rules) expect(v).toMatch(/%$/);
});

test("contacts next to the form are links: call, mail, map", async ({ page }) => {
  const side = page.locator("#contact .dc-form-side");
  await expect(side.locator('a[href^="tel:"]')).toHaveAttribute("href", "tel:+380661308884");
  await expect(side.locator('a[href^="mailto:"]')).toHaveAttribute("href", /^mailto:.+@.+/);
  await expect(side.locator('a[href^="https://maps.google.com/?q="]')).toContainText("Молодіжна");
});

test("footer Viber link encodes «+» as %2B, same as on the grooming page", async ({ page }) => {
  const home = await page.locator('.dc-footer a[href^="viber:"]').getAttribute("href");
  expect(home).toMatch(/^viber:\/\/chat\?number=%2B\d+$/);
  await page.goto("/grooming.html");
  await expect(page.locator("h1")).toBeVisible();
  const grooming = await page.locator('.dc-footer a[href^="viber:"]').first().getAttribute("href");
  expect(home).toBe(grooming);
});

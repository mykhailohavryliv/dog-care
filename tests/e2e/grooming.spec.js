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

test("booking form shows the site's own hints for an empty name and focuses it", async ({ page, leads }) => {
  await expect(page.locator("#bk-form")).toHaveAttribute("novalidate", "");
  await page.locator("#bk-name").fill("");
  await page.locator("#bk-phone").fill("06613");
  /* Enter submits the form; a tap on the button can miss when the blur hint moves it */
  await page.locator("#bk-phone").press("Enter");

  await expect(page.locator("#bk-name-err")).toBeVisible();
  await expect(page.locator("#bk-name-err")).toContainText("Введіть ваше ім'я");
  await expect(page.locator("#bk-phone-err")).toBeVisible();
  await expect(page.locator("#bk-name")).toBeFocused();
  expect(leads).toHaveLength(0);
});

function futureAt(time) {
  const d = new Date(Date.now() + 3 * 86400000);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${time}`;
}

async function fillRequired(page) {
  await page.locator("#bk-name").fill("Марія");
  await page.locator("#bk-phone").fill("0661308884");
}

test("booking form shows the opening hours for a time outside them and sends nothing", async ({ page, leads }) => {
  await fillRequired(page);
  await page.locator("#bk-datetime").fill(futureAt("03:00"));
  await page.locator(".bk-submit").click();

  await expect(page.locator("#bk-datetime-err")).toBeVisible();
  await expect(page.locator("#bk-datetime-err")).toContainText("8:00");
  await expect(page.locator("#bk-datetime-err")).toContainText("21:00");
  await expect(page.locator("#bk-form")).toBeVisible();
  expect(leads).toHaveLength(0);
});

test("booking form accepts a time within the opening hours without a hint", async ({ page, leads }) => {
  await fillRequired(page);
  await page.locator("#bk-datetime").fill(futureAt("10:30"));
  await expect(page.locator("#bk-datetime-err")).toBeHidden();
  await page.locator(".bk-submit").click();

  await expect(page.locator("#bk-success")).toBeVisible();
  expect(leads).toHaveLength(1);
});

test("booking form still treats the date as optional", async ({ page, leads }) => {
  await fillRequired(page);
  await page.locator(".bk-submit").click();

  await expect(page.locator("#bk-success")).toBeVisible();
  await expect(page.locator("#bk-datetime-err")).toBeHidden();
  expect(leads).toHaveLength(1);
});

test("booking form does not accept a past date", async ({ page, leads }) => {
  await fillRequired(page);
  await page.locator("#bk-datetime").fill("2020-01-01T10:00");
  await page.locator(".bk-submit").click();

  await expect(page.locator("#bk-success")).toBeHidden();
  expect(leads).toHaveLength(0);
});

test("booking dialog closes on Escape", async ({ page }) => {
  await page.keyboard.press("Escape");
  await expect(page.locator("#booking-modal")).toHaveAttribute("aria-hidden", "true");
});

test("closed booking dialog has nothing the keyboard can reach", async ({ page }) => {
  await page.keyboard.press("Escape");
  await expect(page.locator("#booking-modal")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#booking-modal")).toBeHidden();
  const focusable = await page.evaluate(() => {
    const modal = document.getElementById("booking-modal");
    modal.querySelector("#bk-name").focus();
    return modal.contains(document.activeElement);
  });
  expect(focusable).toBe(false);
});

test("closing the dialog right after opening does not move focus into it later", async ({ page }) => {
  await page.keyboard.press("Escape");
  await expect(page.locator("#booking-modal")).toBeHidden();
  await page.evaluate(() => {
    window.bkOpen();
    window.bkClose();
  });
  await page.waitForTimeout(200);
  const inside = await page.evaluate(() =>
    document.getElementById("booking-modal").contains(document.activeElement)
  );
  expect(inside).toBe(false);
});

test("booking dialog opens again after closing",async ({ page }) => {
  await page.keyboard.press("Escape");
  await expect(page.locator("#booking-modal")).toBeHidden();
  await page.locator(".foot-cta-btn:visible").first().click();
  await expect(page.locator("#bk-form")).toBeVisible();
  await expect(page.locator("#booking-modal")).toHaveClass(/open/);
});

test("closing the dialog without sending keeps what was typed", async ({ page }) => {
  await page.locator("#bk-name").fill("Марія");
  await page.locator("#bk-phone").fill("0661308884");
  await page.locator("#booking-modal").click({ position: { x: 2, y: 2 } });
  await expect(page.locator("#booking-modal")).toBeHidden();
  await page.locator(".foot-cta-btn:visible").first().click();
  await expect(page.locator("#bk-form")).toBeVisible();
  await expect(page.locator("#bk-name")).toHaveValue("Марія");
  await expect(page.locator("#bk-phone")).toHaveValue("+380 66 130 88 84");
});

test("after a sent lead the new form is empty", async ({ page, leads }) => {
  await page.locator("#bk-name").fill("Марія");
  await page.locator("#bk-phone").fill("0661308884");
  await page.locator("#bk-pet").selectOption("Кіт");
  await page.locator("#bk-breed").fill("Мейн-кун");
  await page.locator("#bk-comment").fill("Боїться фена");
  await page.locator(".bk-submit").click();
  await expect(page.locator("#bk-success")).toBeVisible();
  expect(leads).toHaveLength(1);
  await page.evaluate(() => {
    window.bkClose();
    window.bkOpen();
  });
  await expect(page.locator("#bk-form")).toBeVisible();
  await expect(page.locator("#bk-name")).toHaveValue("");
  await expect(page.locator("#bk-phone")).toHaveValue("+380 ");
  await expect(page.locator("#bk-breed")).toHaveValue("");
  await expect(page.locator("#bk-comment")).toHaveValue("");
  await expect(page.locator("#bk-datetime")).toHaveValue("");
});

test("hero video: photo on phones without downloading the video, small video on desktop", async ({ page, isMobile }) => {
  const videos = [];
  page.on("request", (r) => /\.mp4($|\?)/.test(r.url()) && videos.push(r.url()));
  await page.goto("/grooming.html");
  const v = page.locator(".dc-hero-video");
  await expect(v).toHaveAttribute("poster", /hero-grooming\.webp$/);
  await page.waitForTimeout(500);
  if (isMobile) {
    expect(videos).toHaveLength(0);
    await expect(v).not.toHaveAttribute("src", /.+/);
  } else {
    await expect(v).toHaveAttribute("src", /hero-grooming\.mp4$/);
    expect(require("fs").statSync("assets/videos/hero-grooming.mp4").size).toBeLessThan(2 * 1024 * 1024);
  }
});

test.describe("process cards", () => {
  test("cards not reached yet stay fully opaque and unblurred", async ({ page }) => {
    await page.goto("/grooming.html");
    const journey = page.locator(".gp-journey");
    await expect(journey).toHaveClass(/is-ready/);
    const styles = await page.locator(".gp-journey .gp-card").evaluateAll((els) =>
      els.map((e) => ({ opacity: getComputedStyle(e).opacity, filter: getComputedStyle(e).filter })),
    );
    expect(styles).toHaveLength(5);
    for (const s of styles) expect(s).toEqual({ opacity: "1", filter: "none" });
  });

  test("with reduced motion every card is in place", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/grooming.html");
    const transforms = await page.locator(".gp-journey .gp-card").evaluateAll((els) =>
      els.map((e) => ({ opacity: getComputedStyle(e).opacity, lift: getComputedStyle(e).getPropertyValue("--lift").trim() })),
    );
    for (const t of transforms) expect(t).toEqual({ opacity: "1", lift: "0px" });
  });
});

test("booking dialog reopened after a lead is not closed by the old timer", async ({ page }) => {
  await page.clock.install();
  await fillRequired(page);
  await page.locator(".bk-submit").click();
  await expect(page.locator("#bk-success")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.locator("#booking-modal")).toHaveAttribute("aria-hidden", "true");
  await page.locator(".foot-cta-btn:visible").first().click();
  await page.locator("#bk-name").fill("Олена");

  await page.clock.runFor(5000);
  await expect(page.locator("#booking-modal")).toHaveAttribute("aria-hidden", "false");
  await expect(page.locator("#bk-name")).toHaveValue("Олена");
});

test("booking dialog does not pull focus back once a field is already focused", async ({ page }) => {
  await page.goto("/grooming.html");
  await page.evaluate(() => {
    window.bkOpen();
    document.getElementById("bk-phone").focus();
  });
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.activeElement.id)).toBe("bk-phone");
});

test("booking dialog still closes by itself after a lead", async ({ page }) => {
  await page.clock.install();
  await fillRequired(page);
  await page.locator(".bk-submit").click();
  await expect(page.locator("#bk-success")).toBeVisible();

  await page.clock.runFor(4500);
  await expect(page.locator("#booking-modal")).toHaveAttribute("aria-hidden", "true");
});

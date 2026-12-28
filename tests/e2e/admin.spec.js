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

test("an admin id with quotes and tags is shown safely and removed by its exact id", async ({ page }) => {
  const id = `x'"><img src=x onerror="window.__xss=1">`;
  await signInAsAdmin(page, { docs: { [`admins/${id}`]: { email: "other@example.com", addedBy: "admin@example.com" } } });
  await openAdmin(page, "admins");

  const cards = page.locator("#admins-grid .item-card");
  await expect(cards).toHaveCount(2);
  // own account has no button; the other one has exactly one, and no injected element
  const own = cards.filter({ hasText: "це ви" });
  await expect(own.locator(".btn-del")).toHaveCount(0);
  await expect(page.locator("#admins-grid img")).toHaveCount(0);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();

  const other = cards.filter({ hasText: "other@example.com" });
  await expect(other.locator(".btn-del")).toHaveAttribute("data-uid", id);
  page.once("dialog", (d) => d.accept());
  await other.locator(".btn-del").click();
  await expect(cards).toHaveCount(1);
  expect(await page.evaluate(() => [...window.__store.keys()].filter((k) => k.startsWith("admins/")))).toEqual([
    "admins/admin-1",
  ]);
});

test("an empty services list is not published",async ({ page }) => {
  const published = JSON.stringify([{ id: "a", tab: "A", title: "A", features: [] }]);
  await signInAsAdmin(page, {
    docs: {
      "site_content/services": { json: published, schema: 4, updatedAt: new Date("2026-01-01T10:00:00Z"), publishedBy: "" },
      "site_content_draft/services": { json: "[]", schema: 4, baseUpdatedAt: new Date("2026-01-01T10:00:00Z"), updatedAt: new Date("2026-01-02T10:00:00Z"), savedBy: "" },
    },
  });
  await page.goto("/admin.html");
  const dialogs = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    d.accept();
  });
  await page.locator("#btn-publish").click();
  await page.locator(".pub-go").click();

  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0]).toContain("порожній");
  expect(await page.evaluate(() => window.__store.get("site_content/services").json)).toBe(published);
});

test("text typed while a draft is being saved stays and keeps the unsaved bar", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "home");
  await openSection(page, "SEO і превʼю посилань");

  const title = page.locator(".ff-input").first();
  const bar = page.locator("#save-bar");
  await title.fill("Перший");
  await expect(bar).toBeVisible();

  // slow network: the write only finishes when the test lets it
  await page.evaluate(() => {
    const db = window.firebase.firestore();
    const run = db.runTransaction;
    window.__release = null;
    db.runTransaction = async (fn) => {
      await new Promise((r) => (window.__release = r));
      return run(fn);
    };
  });
  await page.locator(".sb-save").click();
  await page.waitForFunction(() => window.__release);
  await title.press("End");
  await title.pressSequentially(" і більше");
  await page.evaluate(() => window.__release());

  await expect(page.locator(".sb-save")).toBeEnabled();
  await expect(title).toHaveValue("Перший і більше");
  await expect(bar).toBeVisible();

  // second save writes all the text
  await page.evaluate(() => {
    const db = window.firebase.firestore();
    db.runTransaction = (fn) => fn({ get: (r) => r.get(), set: (r, d) => window.__store.set(r.path, d), delete: (r) => window.__store.delete(r.path) });
  });
  await page.locator(".sb-save").click();
  await expect(bar).toBeHidden();
  const saved = await page.evaluate(() => JSON.parse(window.__store.get("site_content_draft/home").json).seo.title);
  expect(saved).toBe("Перший і більше");
});

test("nothing typed during a save hides the unsaved bar", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "home");
  await openSection(page, "SEO і превʼю посилань");
  await page.locator(".ff-input").first().fill("Назва");
  await page.locator(".sb-save").click();
  await expect(page.locator("#save-bar")).toBeHidden();
});

test("«Скасувати» не відкидає зміни, поки фото вантажиться", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "home");
  await openSection(page, "SEO і превʼю посилань");
  const title = page.locator(".ff-input").first();
  await title.fill("Нова назва");
  const dialogs = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    d.dismiss();
  });
  await page.evaluate(() => {
    window.DCAdmin.Store.pendingUploads = 1;
    window.DCAdmin.refreshChrome();
  });
  await expect(page.locator(".sb-cancel")).toHaveAttribute("aria-disabled", "true");
  await page.locator(".sb-cancel").click({ force: true });
  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0]).toContain("Зачекайте");
  await expect(title).toHaveValue("Нова назва");

  // upload finished (or failed): cancel works again
  await page.evaluate(() => {
    window.DCAdmin.Store.pendingUploads = 0;
    window.DCAdmin.refreshChrome();
  });
  await expect(page.locator(".sb-cancel")).toHaveAttribute("aria-disabled", "false");
  page.removeAllListeners("dialog");
  page.on("dialog", (d) => d.accept());
  await page.locator(".sb-cancel").click();
  await expect(page.locator("#save-bar")).toBeHidden();
});

async function importFile(page, data) {
  await signInAsAdmin(page);
  await openAdmin(page, "history");
  await openSection(page, "Резервна копія (JSON)");
  const dialogs = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    d.dismiss();
  });
  await page.locator('.cms-backup input[type="file"]').setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect.poll(() => dialogs.length).toBe(1);
  return dialogs[0];
}

test("import rejects a section with a wrong nested field type and names it", async ({ page }) => {
  const msg = await importFile(page, { app: "dog-care", docs: { home: { hero: { title: 5 } } } });
  expect(msg).toContain("Головна");
  expect(msg).toContain("hero.title");
  expect(msg).not.toContain("Імпортувати як чернетки");
});

test("import accepts a section with correct types and without newer optional fields", async ({ page }) => {
  const msg = await importFile(page, { app: "dog-care", docs: { home: { hero: { title: "Привіт" } } } });
  expect(msg).toContain("Імпортувати як чернетки");
  expect(msg).not.toContain("хибний тип");
});

test("import accepts a service with an empty price (a cleared number field)", async ({ page }) => {
  const msg = await importFile(page, { app: "dog-care", docs: { services: [{ id: "kinology", price: "" }] } });
  expect(msg).toContain("Імпортувати як чернетки");
  expect(msg).not.toContain("хибний тип");
});

test("import accepts a trainer with empty stats.years", async ({ page }) => {
  const msg = await importFile(page, { app: "dog-care", docs: { trainers: [{ name: "Вікторія", stats: { years: "" } }] } });
  expect(msg).toContain("Імпортувати як чернетки");
  expect(msg).not.toContain("хибний тип");
});

test("import rejects a service with a non-numeric price", async ({ page }) => {
  const msg = await importFile(page, { app: "dog-care", docs: { services: [{ id: "kinology", price: "abc" }] } });
  expect(msg).toContain("хибний тип");
  expect(msg).toContain("price");
  expect(msg).not.toContain("Імпортувати як чернетки");
});

test("inviting the same email again resends the email and keeps the invite", async ({ page }) => {
  const invite = { email: "vet@example.com", addedBy: "admin@example.com" };
  await signInAsAdmin(page, { accounts: ["vet@example.com"] });
  await openAdmin(page, "admins");
  const dialogs = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    d.accept();
  });

  // first invite works as before
  await page.locator("#adm-new-email").fill("vet@example.com");
  await page.locator("#btn-add-admin").click();
  await expect(page.locator("#admins-grid")).toContainText("Запрошення");
  const first = await page.evaluate(() => ({ ...window.__store.get("admin_invites/vet@example.com") }));
  expect(first.email).toBe(invite.email);
  expect(await page.evaluate(() => window.__resetEmails)).toEqual(["vet@example.com"]);

  // second one only resends the email
  await page.locator("#adm-new-email").fill("vet@example.com");
  await page.locator("#btn-add-admin").click();
  await expect.poll(() => page.evaluate(() => window.__resetEmails.length)).toBe(2);
  expect(dialogs).toEqual([]);
  expect(await page.evaluate(() => [...window.__store.keys()].filter((k) => k.startsWith("admin_invites/")))).toEqual([
    "admin_invites/vet@example.com",
  ]);
  expect(await page.evaluate(() => ({ ...window.__store.get("admin_invites/vet@example.com") }))).toEqual(first);
});

// ── validation of typed fields before a draft is saved ──
const draftWritten = (page, key) => page.evaluate((k) => window.__store.has("site_content_draft/" + k), key);
async function saveDraft(page) {
  const dialogs = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    d.accept();
  });
  await page.locator(".sb-save").click();
  return dialogs;
}

test("a wrong email and link are flagged at the field and the draft is not saved", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "contacts");
  await openSection(page, "Адреса і email");
  const email = page.locator(".ff", { has: page.getByText("Email", { exact: true }) });
  const map = page.locator(".ff", { has: page.getByText("Посилання на мапу", { exact: true }) });
  await email.locator("input").fill("не-email");
  await map.locator("input").fill("javascript:alert(1)");

  const dialogs = await saveDraft(page);
  await expect(email.locator(".ff-warn")).toBeVisible();
  await expect(email.locator(".ff-warn")).toContainText("email");
  await expect(map.locator(".ff-warn")).toBeVisible();
  await expect.poll(() => dialogs.length).toBe(1);
  expect(await draftWritten(page, "contacts")).toBe(false);
});

test("a wrong phone is flagged and the error goes away once it is fixed", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "contacts");
  await openSection(page, "Школа (головна сторінка)");
  const phone = page.locator(".ff", { has: page.getByText("Телефон", { exact: true }) });
  await phone.locator("input").fill("abc");

  const dialogs = await saveDraft(page);
  await expect(phone.locator(".ff-warn")).toBeVisible();
  expect(await draftWritten(page, "contacts")).toBe(false);

  await phone.locator("input").fill("+380 66 130 88 84");
  await expect(phone.locator(".ff-warn")).toBeHidden();
  await page.locator(".sb-save").click();
  await expect.poll(() => draftWritten(page, "contacts")).toBe(true);
  expect(dialogs.length).toBe(1);
});

test("an empty optional field is saved", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "contacts");
  await openSection(page, "Адреса і email");
  await page.locator(".ff", { has: page.getByText("Email", { exact: true }) }).locator("input").fill("");
  await page.locator(".ff", { has: page.getByText("Посилання на мапу", { exact: true }) }).locator("input").fill("");
  await page.locator(".sb-save").click();
  await expect.poll(() => draftWritten(page, "contacts")).toBe(true);
});

test("a negative number is flagged and not saved", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "services");
  await page.locator(".ff-rep-head").first().click();
  const input = page.locator('input[type="number"]').first();
  const price = page.locator(".ff", { has: input }).last();
  await input.fill("-50");
  const dialogs = await saveDraft(page);
  await expect(price.locator(".ff-warn")).toContainText("від'ємн");
  await expect.poll(() => dialogs.length).toBe(1);
  expect(await draftWritten(page, "services")).toBe(false);
});

test("a new service without a tab name and a title is not saved, a filled one is", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "services");
  await page.getByRole("button", { name: /Додати послугу/ }).click();
  const tab = page.locator(".ff", { has: page.getByText("Назва вкладки", { exact: true }) }).last();
  const title = page.locator(".ff", { has: page.getByText("Заголовок", { exact: true }) }).last();

  const dialogs = await saveDraft(page);
  await expect(tab.locator(".ff-warn")).toContainText("назву вкладки");
  await expect(title.locator(".ff-warn")).toContainText("заголовок");
  await expect.poll(() => dialogs.length).toBe(1);
  expect(await draftWritten(page, "services")).toBe(false);

  await tab.locator("input").fill("Нова");
  await title.locator("input").fill("Нова послуга");
  await expect(tab.locator(".ff-warn")).toBeHidden();
  await page.locator(".sb-save").click();
  await expect.poll(() => draftWritten(page, "services")).toBe(true);
});

test("published services pass the required-field check", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "services");
  const errors = await page.evaluate(() => {
    const d = DCContent.defaults("services");
    const tab = { key: "tab", required: true };
    const title = { key: "title", required: true };
    return d.flatMap((s) => [DCForms.fieldError(tab, s.tab), DCForms.fieldError(title, s.title)]).filter(Boolean);
  });
  expect(errors).toEqual([]);
});

test("price text: a range and an approximate price are fine, a negative or a word is not", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "contacts");
  const check = (v) => page.evaluate((x) => DCForms.fieldError({ type: "price" }, x), v);
  for (const ok of ["~900 ₴", "650–750 ₴", "від 900 ₴", "650-750 ₴", "17 550 ₴", "180 €/міс", ""]) expect(await check(ok)).toBe("");
  for (const bad of ["-50", "-50 ₴", "від -50 ₴", "abc"]) expect(await check(bad)).not.toBe("");
});

test.describe("logout", () => {
  async function typeTitle(page) {
    await openAdmin(page, "home");
    await openSection(page, "SEO і превʼю посилань");
    await page.locator(".ff-input").first().fill("Нова назва");
    await expect(page.locator("#save-bar")).toBeVisible();
  }
  const signedOut = (page) => page.evaluate(() => sessionStorage.getItem("__signedOut"));

  test("with unsaved changes it asks first and staying keeps the session", async ({ page }) => {
    await signInAsAdmin(page);
    await typeTitle(page);
    const dialogs = [];
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      d.dismiss();
    });
    await page.getByRole("button", { name: "Вийти" }).click();

    await expect.poll(() => dialogs.length).toBe(1);
    expect(await signedOut(page)).toBeNull();
    await expect(page.locator(".ff-input").first()).toHaveValue("Нова назва");
    await expect(page.locator("#save-bar")).toBeVisible();
  });

  test("with unsaved changes, confirming signs out", async ({ page }) => {
    await signInAsAdmin(page);
    await typeTitle(page);
    const dialogs = [];
    page.on("dialog", (d) => {
      dialogs.push(d.type());
      d.accept();
    });
    await page.getByRole("button", { name: "Вийти" }).click();
    await expect.poll(() => signedOut(page)).toBe("1");
    // the reload after sign-out must not raise a second (beforeunload) dialog
    await page.waitForTimeout(500);
    expect(dialogs).toEqual(["confirm"]);
  });

  test("without changes it signs out with no question", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/admin.html");
    const dialogs = [];
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      d.accept();
    });
    await page.getByRole("button", { name: "Вийти" }).click();
    await expect.poll(() => signedOut(page)).toBe("1");
    expect(dialogs).toEqual([]);
  });
});

test("admin field labels are tied to their fields and ids are unique", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "home");
  await openSection(page, "SEO і превʼю посилань");

  const bad = await page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    const orphan = [...document.querySelectorAll("label.ff-label[for]")]
      .filter((l) => !document.getElementById(l.htmlFor))
      .map((l) => l.textContent);
    return { dup, orphan, count: document.querySelectorAll("label.ff-label[for]").length };
  });
  expect(bad.count).toBeGreaterThan(0);
  expect(bad.dup).toEqual([]);
  expect(bad.orphan).toEqual([]);

  const label = page.locator("label.ff-label[for]").first();
  const name = (await label.textContent()).trim();
  await expect(page.getByRole("textbox", { name, exact: true }).first()).toBeVisible();
  await label.click();
  await expect(page.locator("#" + (await label.getAttribute("for")))).toBeFocused();
});

test("publish dialog takes focus and gives it back to the button", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "home");
  const btn = page.locator("#btn-publish");
  await btn.focus();
  await btn.click();
  const modal = page.locator("#pub-modal");
  await expect(modal).toBeVisible();
  await expect(modal.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await expect(btn).toBeFocused();
});

test("admins tab field has an accessible name", async ({ page }) => {
  await signInAsAdmin(page);
  await openAdmin(page, "admins");
  await expect(page.getByRole("textbox", { name: "Email нового адміна" })).toBeVisible();
  await page.getByText("Email нового адміна").click();
  await expect(page.locator("#adm-new-email")).toBeFocused();
});

for (const width of [979, 390]) {
  test(`сповіщення не перекриває панель незбережених змін (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signInAsAdmin(page);
    await openAdmin(page, "home");
    await openSection(page, "SEO і превʼю посилань");
    await page.locator(".ff-input").first().fill("Назва");
    await expect(page.locator("#save-bar")).toBeVisible();
    await page.evaluate(() => {
      const t = document.getElementById("toast");
      t.textContent = "Чернетку видалено";
      t.classList.add("show");
      t.style.transition = "none";
    });
    const toast = await page.locator("#toast").boundingBox();
    for (const sel of [".sb-cancel", ".sb-save"]) {
      const b = await page.locator(sel).boundingBox();
      const overlap = toast.x < b.x + b.width && toast.x + toast.width > b.x && toast.y < b.y + b.height && toast.y + toast.height > b.y;
      expect(overlap, sel).toBe(false);
    }
  });
}

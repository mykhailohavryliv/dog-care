// Admin: saving a draft, publishing, conflicts with another admin, history, export/import.
// Firebase is the in-memory stub from admin-firebase.js; "another admin" is a direct write to window.__store.
const fs = require("fs");
const { test, expect } = require("./fixtures");
const { signInAsAdmin } = require("./admin-firebase");

const T0 = new Date("2026-01-01T10:00:00Z");
const T1 = new Date("2026-01-02T10:00:00Z");
const T2 = new Date("2026-01-03T10:00:00Z");
const SCHEMA = 4;

const published = (value, at = T0, by = "first@example.com") => ({ json: JSON.stringify(value), schema: SCHEMA, updatedAt: at, publishedBy: by });
const draft = (value, base = T0, at = T1, by = "first@example.com") => ({ json: JSON.stringify(value), schema: SCHEMA, baseUpdatedAt: base, updatedAt: at, savedBy: by });

// What another admin does behind this page's back. Dates are given in ms.
function otherAdminWrites(page, path, data) {
  return page.evaluate(
    ({ path, data }) => {
      const ts = (millis) => ({ toMillis: () => millis, toDate: () => new Date(millis) });
      const out = { ...data };
      for (const f of ["updatedAt", "baseUpdatedAt"]) if (out[f] != null) out[f] = ts(out[f]);
      window.__store.set(path, out);
    },
    { path, data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v instanceof Date ? v.getTime() : v])) },
  );
}
const stored = (page, path) => page.evaluate((p) => (window.__store.has(p) ? { ...window.__store.get(p) } : null), path);
const storedJson = async (page, path) => {
  const d = await stored(page, path);
  return d && JSON.parse(d.json);
};
const keysOf = (page, collection) => page.evaluate((c) => [...window.__store.keys()].filter((k) => k.startsWith(c + "/")), collection);

async function openAdmin(page, tab) {
  await page.goto("/admin.html");
  await page.locator(`.adm-tab[data-tab="${tab}"]`).click();
}
const openSection = (page, title) => page.locator(".cms-sec-head", { has: page.getByText(title, { exact: true }) }).click();
const seoTitle = (page) => page.locator(".ff-input").first();
async function openSeo(page) {
  await openAdmin(page, "home");
  await openSection(page, "SEO і превʼю посилань");
}
// Records every dialog and answers it with accept (true) or dismiss (false).
function answerDialogs(page, accept) {
  const messages = [];
  page.on("dialog", (d) => {
    messages.push(d.message());
    return accept ? d.accept() : d.dismiss();
  });
  return messages;
}
async function publishAll(page) {
  await page.locator("#btn-publish").click();
  await page.locator(".pub-go").click();
  await expect(page.locator("#pub-modal")).toBeHidden();
}

test("a saved draft stays out of the published version until «Опублікувати», then the draft is gone", async ({ page }) => {
  await signInAsAdmin(page, { docs: { "site_content/home": published({ seo: { title: "Стара назва" } }) } });
  await openSeo(page);
  await expect(seoTitle(page)).toHaveValue("Стара назва");
  await seoTitle(page).fill("Нова назва");
  await page.locator(".sb-save").click();
  await expect(page.locator("#save-bar")).toBeHidden();

  // saved as a draft; the live document is untouched
  expect((await storedJson(page, "site_content_draft/home")).seo.title).toBe("Нова назва");
  expect((await storedJson(page, "site_content/home")).seo.title).toBe("Стара назва");

  await publishAll(page);
  expect((await storedJson(page, "site_content/home")).seo.title).toBe("Нова назва");
  expect(await stored(page, "site_content_draft/home")).toBeNull();
  // the replaced version went to the history
  const history = await keysOf(page, "site_content_history");
  expect(history).toHaveLength(1);
  expect(await page.evaluate((k) => JSON.parse(window.__store.get(k).json).seo.title, history[0])).toBe("Стара назва");
  // nothing left to publish
  await page.locator("#btn-publish").click();
  await expect(page.locator(".pub-empty")).toBeVisible();
});

test.describe("another admin changed the draft while this one was editing", () => {
  const seed = {
    "site_content/home": published({ seo: { title: "Опубліковано" } }),
    "site_content_draft/home": draft({ seo: { title: "Чернетка 1" } }),
  };
  const theirDraft = { ...draft({ seo: { title: "Чернетка колеги" } }, T0, T2, "colleague@example.com") };

  test("OK overwrites their draft with this admin's text", async ({ page }) => {
    await signInAsAdmin(page, { docs: seed });
    await openSeo(page);
    await seoTitle(page).fill("Моя назва");
    await otherAdminWrites(page, "site_content_draft/home", theirDraft);
    const dialogs = answerDialogs(page, true);
    await page.locator(".sb-save").click();

    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toContain("colleague@example.com");
    await expect(page.locator("#save-bar")).toBeHidden();
    expect((await storedJson(page, "site_content_draft/home")).seo.title).toBe("Моя назва");
    await expect(seoTitle(page)).toHaveValue("Моя назва");
  });

  test("Cancel loads their version and drops this admin's unsaved text", async ({ page }) => {
    await signInAsAdmin(page, { docs: seed });
    await openSeo(page);
    await seoTitle(page).fill("Моя назва");
    await otherAdminWrites(page, "site_content_draft/home", theirDraft);
    const dialogs = answerDialogs(page, false);
    await page.locator(".sb-save").click();

    await expect.poll(() => dialogs.length).toBe(1);
    await expect(seoTitle(page)).toHaveValue("Чернетка колеги");
    await expect(page.locator("#save-bar")).toBeHidden();
    expect((await storedJson(page, "site_content_draft/home")).seo.title).toBe("Чернетка колеги");
  });
});

test.describe("another admin published the section while this draft was open", () => {
  const seed = {
    "site_content/home": published({ seo: { title: "Версія 0" } }),
    "site_content_draft/home": draft({ seo: { title: "Моя чернетка" } }),
  };
  const theirs = published({ seo: { title: "Версія колеги" } }, T2, "colleague@example.com");

  test("OK publishes the draft anyway and keeps their version in the history", async ({ page }) => {
    await signInAsAdmin(page, { docs: seed });
    await page.goto("/admin.html");
    await otherAdminWrites(page, "site_content/home", theirs);
    const dialogs = answerDialogs(page, true);
    await page.locator("#btn-publish").click();
    await page.locator(".pub-go").click();

    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toContain("colleague@example.com");
    await expect(page.locator("#pub-modal")).toBeHidden();
    expect((await storedJson(page, "site_content/home")).seo.title).toBe("Моя чернетка");
    expect(await stored(page, "site_content_draft/home")).toBeNull();
    const history = await keysOf(page, "site_content_history");
    expect(history).toHaveLength(1);
    expect(await page.evaluate((k) => JSON.parse(window.__store.get(k).json).seo.title, history[0])).toBe("Версія колеги");
  });

  test("Cancel leaves their version published and the draft in place", async ({ page }) => {
    await signInAsAdmin(page, { docs: seed });
    await page.goto("/admin.html");
    await otherAdminWrites(page, "site_content/home", theirs);
    const dialogs = answerDialogs(page, false);
    await page.locator("#btn-publish").click();
    await page.locator(".pub-go").click();

    await expect.poll(() => dialogs.length).toBe(1);
    await expect(page.locator("#pub-modal")).toBeHidden();
    expect((await storedJson(page, "site_content/home")).seo.title).toBe("Версія колеги");
    expect((await storedJson(page, "site_content_draft/home")).seo.title).toBe("Моя чернетка");
    expect(await keysOf(page, "site_content_history")).toEqual([]);
  });
});

test("an old version from the history is restored as a draft, published, and the replaced one appears in the history", async ({ page }) => {
  await signInAsAdmin(page, {
    docs: {
      "site_content/home": published({ seo: { title: "Поточна" } }, T1),
      "site_content_history/old": {
        key: "home",
        json: JSON.stringify({ seo: { title: "Стара" } }),
        schema: SCHEMA,
        publishedAt: T0,
        publishedBy: "first@example.com",
        replacedAt: T1,
        replacedBy: "first@example.com",
      },
    },
  });
  await openAdmin(page, "history");
  await openSection(page, "Історія публікацій");
  const rows = page.locator(".cms-hist-row:not(.current)");
  await expect(rows).toHaveCount(1);

  const dialogs = answerDialogs(page, true);
  await rows.first().getByRole("button", { name: "Відновити як чернетку" }).click();
  await expect.poll(() => draftTitle(page)).toBe("Стара");
  expect(dialogs[0]).toContain("Відновити цю версію");
  // restoring only makes a draft
  expect((await storedJson(page, "site_content/home")).seo.title).toBe("Поточна");

  await publishAll(page);
  expect((await storedJson(page, "site_content/home")).seo.title).toBe("Стара");
  expect(await stored(page, "site_content_draft/home")).toBeNull();

  // the version that was just replaced is in the history, next to the one restored
  const titles = await page.evaluate(() =>
    [...window.__store.entries()].filter(([k]) => k.startsWith("site_content_history/")).map(([, v]) => JSON.parse(v.json).seo.title).sort(),
  );
  expect(titles).toEqual(["Поточна", "Стара"]);
  await page.getByRole("button", { name: "↻ Оновити" }).click();
  await expect(page.locator(".cms-hist-row:not(.current)")).toHaveCount(2);
});
const draftTitle = (page) => page.evaluate(() => (window.__store.has("site_content_draft/home") ? JSON.parse(window.__store.get("site_content_draft/home").json).seo.title : null));

test("exported JSON imports back without changes", async ({ page }, testInfo) => {
  await signInAsAdmin(page, {
    docs: {
      "site_content/home": published({ seo: { title: "Експортована назва" } }),
      "site_content/contacts": published({ address: "вул. Тестова 1" }),
    },
  });
  await openAdmin(page, "history");
  await openSection(page, "Резервна копія (JSON)");

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "⬇ Завантажити JSON" }).click()]);
  const file = testInfo.outputPath("backup.json");
  await download.saveAs(file);
  const exported = JSON.parse(fs.readFileSync(file, "utf8"));
  expect(exported.docs.home.seo.title).toBe("Експортована назва");
  expect(exported.docs.contacts.address).toBe("вул. Тестова 1");

  // importing the same file: nothing differs, no drafts are written
  const dialogs = answerDialogs(page, true);
  await page.locator('.cms-backup input[type="file"]').setInputFiles(file);
  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0]).toContain("збігається з поточним");
  expect(await keysOf(page, "site_content_draft")).toEqual([]);

  // after the published content changed, importing the file brings it back exactly
  await otherAdminWrites(page, "site_content/home", published({ seo: { title: "Інша назва" } }, T2));
  await otherAdminWrites(page, "site_content/contacts", published({ address: "інша адреса" }, T2));
  await page.evaluate(() => window.DCAdmin.start()); // load the content again, as after a page reload
  await page.locator('.adm-tab[data-tab="history"]').click();
  await openSection(page, "Резервна копія (JSON)");
  await page.locator('.cms-backup input[type="file"]').setInputFiles(file);
  await expect.poll(() => dialogs.length).toBe(2);
  expect(dialogs[1]).toContain("Імпортувати як чернетки");
  await expect.poll(() => keysOf(page, "site_content_draft")).toEqual(expect.arrayContaining(["site_content_draft/home", "site_content_draft/contacts"]));
  await publishAll(page);

  // publishing redraws the tab: the section is collapsed again
  await openSection(page, "Резервна копія (JSON)");
  const [download2] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "⬇ Завантажити JSON" }).click()]);
  const file2 = testInfo.outputPath("backup-again.json");
  await download2.saveAs(file2);
  expect(JSON.parse(fs.readFileSync(file2, "utf8")).docs).toEqual(exported.docs);
});

test("when the second section is rejected, the first is published and the second stays a draft", async ({ page }) => {
  // «Контакти» comes before «Головна» in the list, so «Головна» is the second one
  await signInAsAdmin(page, {
    docs: {
      "site_content/contacts": published({ address: "Адреса 0" }),
      "site_content_draft/contacts": draft({ address: "Адреса з чернетки" }),
      "site_content/home": published({ seo: { title: "Версія 0" } }),
      "site_content_draft/home": draft({ seo: { title: "Чернетка головної" } }),
    },
  });
  await page.goto("/admin.html");
  await otherAdminWrites(page, "site_content/home", published({ seo: { title: "Версія колеги" } }, T2, "colleague@example.com"));
  const dialogs = answerDialogs(page, false);
  await page.locator("#btn-publish").click();
  await expect(page.locator(".pub-check input")).toHaveCount(2);
  await page.locator(".pub-go").click();

  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0]).toContain("Головна");
  await expect(page.locator("#pub-modal")).toBeHidden();
  // first: published, draft gone
  expect((await storedJson(page, "site_content/contacts")).address).toBe("Адреса з чернетки");
  expect(await stored(page, "site_content_draft/contacts")).toBeNull();
  // second: published version is the colleague's, the draft is still there
  expect((await storedJson(page, "site_content/home")).seo.title).toBe("Версія колеги");
  expect((await storedJson(page, "site_content_draft/home")).seo.title).toBe("Чернетка головної");
  expect(await keysOf(page, "site_content_history")).toHaveLength(1);
});

// TC-20: every internal link of the menus and footers leads to an existing section or page.
const fs = require("node:fs");
const { test, expect } = require("./fixtures");

const PAGES = [
  { file: "index.html", ready: "h1", nav: ".dc-nav-links a", footer: ".dc-footer a" },
  { file: "grooming.html", ready: "h1", nav: ".dc-nav-links a, #mobileMenu a", footer: ".dc-footer a" },
];

for (const p of PAGES) {
  test(`${p.file}: internal menu and footer links lead to existing targets`, async ({ page }) => {
    await page.goto("/" + p.file);
    await expect(page.locator(p.ready)).toBeVisible();
    const hrefs = await page.locator(`${p.nav}, ${p.footer}`).evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    const internal = [...new Set(hrefs.filter((h) => h && !/^(https?:|tel:|mailto:|viber:|tg:)/i.test(h)))];
    expect(internal.length, "internal links found").toBeGreaterThan(3);

    for (const href of internal) {
      expect(href, "a placeholder link").not.toBe("#");
      const [file, hash] = href.split("#");
      const target = file || p.file;
      expect(fs.existsSync(target), `${href}: file ${target}`).toBe(true);
      if (!hash) continue;
      const id = decodeURIComponent(hash);
      // a section of the other page is checked in the browser: the home sections are rendered by React
      if (target !== p.file) await page.goto("/" + target);
      await expect(page.locator(`[id="${id}"]`), href).toHaveCount(1);
      if (target !== p.file) await page.goto("/" + p.file);
    }
  });
}

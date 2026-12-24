const { test, expect } = require("./fixtures");
const { signInAsAdmin } = require("./admin-firebase");
const { hideEmails } = require("../../.github/qa-preview/guard.js");

// The parser gives the page to the observer in parts, so the code of a script arrives as text nodes too.
test("the preview agent's guard hides emails in texts and leaves the code of the page alone", async ({ page }) => {
  await page.addInitScript(hideEmails);
  await signInAsAdmin(page);
  await page.goto("/admin.html");
  const result = await page.evaluate(async () => {
    const add = (tag) => {
      const el = document.createElement(tag);
      if (tag === "script") el.type = "text/plain";
      document.body.append(el);
      return el;
    };
    const wait = () => new Promise((resolve) => setTimeout(resolve));
    const code = "/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/ // admin@example.com";
    const out = {};
    for (const tag of ["p", "script", "style", "textarea"]) {
      const el = add(tag);
      await wait();
      el.append(code.slice(0, 5));
      await wait();
      el.append(code.slice(5));
      await wait();
      el.lastChild.data += " b@example.com";
      await wait();
      out[tag] = el.textContent;
    }
    return { out, expected: code + " b@example.com" };
  });
  for (const tag of ["script", "style", "textarea"]) expect(result.out[tag], tag).toBe(result.expected);
  expect(result.out.p).not.toContain("admin@example.com");
  expect(result.out.p).not.toContain("b@example.com");
});

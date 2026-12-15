// node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../assets/js/lead.js");

test("formatPhone: what people type into a field that starts with +380", () => {
  const cases = {
    "+380 0661308884": "+380 66 130 88 84", // FUNC-1: national format after the prefix
    "0661308884": "+380 66 130 88 84",
    "+380 661308884": "+380 66 130 88 84",
    "+380661308884": "+380 66 130 88 84",
    "+380 +380661308884": "+380 66 130 88 84", // pasted full number after the prefix
    "+380 380661308884": "+380 66 130 88 84",
    "+380 (66) 130-88-84": "+380 66 130 88 84",
    "+380 66130888499999": "+380 66 130 88 84", // extra digits are dropped
    "+380 ": "+380",
    "": "+380",
    "+380 6": "+380 6",
    "+380 661": "+380 66 1",
  };
  for (const [input, want] of Object.entries(cases))
    assert.equal(L.formatPhone(input), want, JSON.stringify(input));
});

test("isValidPhone", () => {
  assert.ok(L.isValidPhone("+380 66 130 88 84"));
  assert.ok(L.isValidPhone("+380661308884"));
  assert.ok(!L.isValidPhone("+380 06 613 08 88"), "mangled 066… number");
  assert.ok(!L.isValidPhone("+380 66 130 88 8"));
  assert.ok(!L.isValidPhone("+380"));
  assert.ok(!L.isValidPhone("0661308884"));
  assert.ok(!L.isValidPhone(null));
});

test("normalize: required fields", () => {
  assert.equal(L.normalize(null).error, "invalid");
  assert.equal(L.normalize({ name: "А", phone: "+380661308884" }).error, "name");
  assert.equal(L.normalize({ name: "Анна", phone: "+380 06 613 08 88" }).error, "phone");
  const { lead } = L.normalize({ name: "  Анна ", phone: "+380661308884" });
  assert.equal(lead.name, "Анна");
  assert.equal(lead.phone, "+380 66 130 88 84");
  assert.equal(lead.page, "home");
});

test("normalize: long text is cut, not rejected (FUNC-5)", () => {
  const { lead, error } = L.normalize({
    name: "Анна",
    phone: "+380661308884",
    message: "<".repeat(5000),
    service: "x".repeat(500),
  });
  assert.equal(error, undefined);
  assert.equal(lead.message.length, L.LIMITS.message);
  assert.equal(lead.service.length, L.LIMITS.service);
  // must fit into one Telegram message: 4096 chars counted after entity parsing
  const parsed = L.buildMessage(lead)
    .replace(/<\/?b>/g, "")
    .replace(/&lt;|&gt;|&amp;/g, "_");
  assert.ok(parsed.length < 4096, String(parsed.length));
});

test("normalize: unknown fields and bad values are dropped", () => {
  const { lead } = L.normalize({
    name: "Анна",
    phone: "+380661308884",
    text: "<a href='https://evil.example'>x</a>",
    parseMode: "HTML",
    page: "evil",
    date: "tomorrow",
  });
  assert.equal(lead.text, undefined);
  assert.equal(lead.page, "home");
  assert.equal(lead.date, "");
});

test("buildMessage escapes every value (SEC-3)", () => {
  const { lead } = L.normalize({
    page: "grooming",
    name: '<a href="https://evil.example/login">Підтвердьте оплату</a>',
    phone: "+380661308884",
    pet: "Собака",
    breed: "<b>x</b>",
    service: "Гігієна & стрижка",
    date: "2026-12-20T14:30",
    message: "line1\nline2",
  });
  const msg = L.buildMessage(lead);
  assert.ok(!msg.includes("<a "), msg);
  assert.ok(msg.includes("&lt;a href="));
  assert.ok(msg.includes("Собака (&lt;b&gt;x&lt;/b&gt;)"));
  assert.ok(msg.includes("Гігієна &amp; стрижка"));
  assert.ok(msg.includes("20.12.2026 14:30"));
  assert.ok(msg.startsWith("✂️ <b>Нова заявка на грумінг"));
  // only the tags the server itself adds
  const tags = msg.match(/<\/?[a-z]+/g).filter((t) => !/^<\/?b$/.test(t));
  assert.deepEqual(tags, []);
});

test("buildMessage: home lead has no date line", () => {
  const { lead } = L.normalize({ name: "Анна", phone: "+380661308884", service: "Грумінг" });
  const msg = L.buildMessage(lead);
  assert.ok(!msg.includes("Бажана дата"));
  assert.ok(msg.includes("💬 <b>Повідомлення:</b> —"));
});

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
    "00380661308884": "+380 66 130 88 84",
    "+380 ": "+380",
    "": "+380",
    "+380 6": "+380 6",
    "+380 661": "+380 66 1",
    "+380 66 130 88 84+": "+380 66 130 88 84", // a stray plus doesn't wipe the number
  };
  for (const [input, want] of Object.entries(cases))
    assert.equal(L.formatPhone(input), want, JSON.stringify(input));
});

test("extra digits stay visible and fail validation (D-02)", () => {
  const cases = {
    "06612345678": "+380 66 123 45 678",
    "+380 06612345678": "+380 66 123 45 678",
    "+380 66130888499999": "+380 66 130 88 8499999",
    "+380 48123456789": "+380 48 123 45 6789", // foreign number without its "+"
  };
  for (const [input, want] of Object.entries(cases)) {
    assert.equal(L.formatPhone(input), want, JSON.stringify(input));
    assert.ok(!L.isValidPhone(want), want);
  }
});

test("foreign numbers are kept (D-01)", () => {
  const cases = {
    "+48123456789": "+48123456789",
    "+48 123 456 789": "+48123456789",
    "+380 +48123456789": "+48123456789", // pasted after the prefix
    "0048123456789": "+48123456789",
    "+380 0048123456789": "+48123456789",
    "+1 (202) 555-0123": "+12025550123",
  };
  for (const [input, want] of Object.entries(cases)) {
    assert.equal(L.formatPhone(input), want, JSON.stringify(input));
    assert.ok(L.isValidPhone(want), want);
  }
});

test("typing key by key gives the same number as pasting", () => {
  const type = (start, keys) => [...keys].reduce((v, k) => L.formatPhone(v + k), start);
  assert.equal(type("+380 ", "0661308884"), "+380 66 130 88 84");
  assert.equal(type("+380 ", "+380661308884"), "+380 66 130 88 84");
  assert.equal(type("+380 ", "06612345678"), "+380 66 123 45 678");
  assert.equal(type("+380 ", "+48123456789"), "+48123456789");
  // the prefix can be erased with Backspace to type another country code
  let v = "+380 ";
  const seen = [];
  while (v !== "+" && seen.length < 10) seen.push((v = L.formatPhone(v.slice(0, -1))));
  assert.deepEqual(seen, ["+380", "+38", "+3", "+"]);
  assert.equal(type(v, "48123456789"), "+48123456789");
});

test("isValidPhone", () => {
  assert.ok(L.isValidPhone("+380 66 130 88 84"));
  assert.ok(L.isValidPhone("+380661308884"));
  assert.ok(!L.isValidPhone("+380 06 613 08 88"), "mangled 066… number");
  assert.ok(!L.isValidPhone("+380 66 130 88 8"));
  assert.ok(!L.isValidPhone("+380"));
  assert.ok(!L.isValidPhone("0661308884"));
  assert.ok(!L.isValidPhone(null));
  assert.ok(!L.isValidPhone("+380 66 130 88 845"), "extra digit");
  assert.ok(L.isValidPhone("+48 123 456 789"));
  assert.ok(!L.isValidPhone("+48"));
  assert.ok(!L.isValidPhone("+4812345"), "too short");
  assert.ok(!L.isValidPhone("+4812345678901234"), "over 15 digits");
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

test("normalize: foreign phone is kept, an over-long one is rejected, not cut", () => {
  const phone = (p) => L.normalize({ name: "Анна", phone: p });
  assert.equal(phone("+48 123 456 789").lead.phone, "+48123456789");
  assert.equal(phone("+380 66 130 88 845").error, "phone");
  // the first 20 characters alone would be a valid number
  assert.equal(phone("+380 (66) 130-88-84 99").error, "phone");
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

test("send gives up when the server doesn't answer (D-24)", async () => {
  const realFetch = global.fetch;
  global.fetch = (url, opts) =>
    new Promise((_, reject) => {
      opts.signal.addEventListener("abort", () => reject(new Error("aborted")));
    });
  try {
    assert.equal(L.SEND_TIMEOUT_MS, 15000);
    await assert.rejects(L.send({ name: "Анна" }, 50), /timeout/);
  } finally {
    global.fetch = realFetch;
  }
});

test("send resolves when the server answers in time", async () => {
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: true, status: 200 });
  try {
    await L.send({ name: "Анна" }, 50);
  } finally {
    global.fetch = realFetch;
  }
});

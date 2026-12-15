// Booking leads: one implementation for index.html, grooming.html and api/send-telegram.js.
// The pages format/validate the phone as the user types and post the raw fields; the server
// validates them again, builds the Telegram message itself and escapes every value, so a client
// can't send arbitrary text or markup to the chat.
//
// Loaded as a plain <script> in the browser (window.DCLead) and with require() on the server.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DCLead = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const ENDPOINT = "/api/send-telegram";

  // Max length of each field, enforced by the inputs (maxlength) and again by the server.
  const LIMITS = {
    name: 80,
    phone: 20,
    pet: 80,
    breed: 80,
    service: 120,
    date: 16,
    message: 1000,
  };

  const PAGES = {
    home: "🐾 <b>Нова заявка — Dog Care</b>",
    grooming: "✂️ <b>Нова заявка на грумінг — Dog Care</b>",
  };

  // "+380 66 130 88 84" from whatever the user typed or pasted into a field that starts
  // with "+380 ": "0661308884", "+380 0661308884", "+380 +380661308884", "380661308884"…
  function formatPhone(raw) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (digits.startsWith("380")) digits = digits.slice(3);
    // a full number pasted after the "+380 " prefix
    if (digits.startsWith("380") && digits.length > 9) digits = digits.slice(3);
    // the national trunk zero: 066… → 66…
    if (digits.startsWith("0")) digits = digits.slice(1);
    digits = digits.slice(0, 9);
    let out = "+380";
    if (digits.length > 0) out += " " + digits.slice(0, 2);
    if (digits.length > 2) out += " " + digits.slice(2, 5);
    if (digits.length > 5) out += " " + digits.slice(5, 7);
    if (digits.length > 7) out += " " + digits.slice(7, 9);
    return out;
  }

  // A complete Ukrainian number in the shape formatPhone produces. An operator code can't
  // start with 0, so "+380 06 613 08 88" (a mangled 066… number) is rejected.
  function isValidPhone(raw) {
    const s = String(raw || "").replace(/[\s\-()]/g, "");
    return /^\+380[1-9]\d{8}$/.test(s);
  }

  function escapeHtml(v) {
    return String(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function clean(v, max) {
    if (v == null) return "";
    return String(v)
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
      .trim()
      .slice(0, max);
  }

  // Server-side check of a posted lead. Returns { lead } or { error } (a short code).
  // Over-long free-text fields are cut, not rejected, so a long comment never loses the lead.
  function normalize(body) {
    if (!body || typeof body !== "object") return { error: "invalid" };
    const page = body.page === "grooming" ? "grooming" : "home";
    const lead = { page };
    for (const k of Object.keys(LIMITS)) lead[k] = clean(body[k], LIMITS[k]);
    lead.message = clean(body.message, LIMITS.message).replace(/\n{3,}/g, "\n\n");
    if (lead.name.length < 2) return { error: "name" };
    if (!isValidPhone(lead.phone)) return { error: "phone" };
    lead.phone = formatPhone(lead.phone);
    if (lead.date && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(lead.date)) lead.date = "";
    return { lead };
  }

  // "2026-12-20T14:30" → "20.12.2026 14:30" (the value of <input type="datetime-local">).
  function formatDate(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v || "");
    return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : "";
  }

  // Telegram message (parse_mode HTML) from a normalized lead. Every value is escaped.
  function buildMessage(lead) {
    const e = (v) => escapeHtml(v || "—");
    const pet = lead.breed ? `${lead.pet || "—"} (${lead.breed})` : lead.pet;
    const lines = [
      PAGES[lead.page] || PAGES.home,
      "",
      `👤 <b>Ім'я:</b> ${e(lead.name)}`,
      `📞 <b>Телефон:</b> ${e(lead.phone)}`,
      `🐕 <b>Вихованець:</b> ${e(pet)}`,
      `📋 <b>Послуга:</b> ${e(lead.service)}`,
    ];
    if (lead.page === "grooming")
      lines.push(`📅 <b>Бажана дата:</b> ${e(formatDate(lead.date) || "не вказано")}`);
    lines.push(`💬 <b>Повідомлення:</b> ${e(lead.message)}`);
    return lines.join("\n");
  }

  // Browser: post a lead. Resolves on success, throws otherwise (callers show their own
  // friendly message; the error text is for the console only).
  async function send(lead) {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lead),
    });
    if (!res.ok) throw new Error("Lead not sent: HTTP " + res.status);
  }

  return {
    ENDPOINT,
    LIMITS,
    formatPhone,
    isValidPhone,
    escapeHtml,
    normalize,
    formatDate,
    buildMessage,
    send,
  };
});

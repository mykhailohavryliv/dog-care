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

  // What the phone field shows for whatever the user typed or pasted. The field starts with "+380 ".
  //  - Ukrainian: "0661308884", "+380 0661308884", "+380 +380661308884"… → "+380 66 130 88 84"
  //  - foreign, i.e. "+" or "00" and another country code: "+48 123 456 789" → "+48123456789",
  //    also when pasted after the prefix ("+380 +48123456789")
  // Digits are never cut: a number with an extra digit stays visible and fails isValidPhone.
  function formatPhone(raw) {
    let s = String(raw || "");
    // a full number typed or pasted after the "+380 " prefix replaces the prefix
    const plus = s.lastIndexOf("+");
    if (plus > 0 && /^(380)?$/.test(s.slice(0, plus).replace(/\D/g, ""))) s = s.slice(plus);
    const hasPlus = /^\D*\+/.test(s);
    let digits = s.replace(/\D/g, "");
    const ukrainian = digits.startsWith("380");
    if (ukrainian) digits = digits.slice(3);
    // "00" is the other way to write "+"
    if (digits.startsWith("00")) return formatPhone("+" + digits.slice(2));
    // another country code, or one still being typed ("+", "+3", "+38")
    if (hasPlus && !ukrainian && !digits.startsWith("0")) return "+" + digits;
    // a full number pasted after the "+380 " prefix
    if (digits.startsWith("380") && digits.length > 9) digits = digits.slice(3);
    // the national trunk zero: 066… → 66…
    if (digits.startsWith("0")) digits = digits.slice(1);
    let out = "+380";
    if (digits.length > 0) out += " " + digits.slice(0, 2);
    if (digits.length > 2) out += " " + digits.slice(2, 5);
    if (digits.length > 5) out += " " + digits.slice(5, 7);
    if (digits.length > 7) out += " " + digits.slice(7);
    return out;
  }

  // A complete number in the shape formatPhone produces.
  // Ukrainian: exactly 9 digits after +380. An operator code can't start with 0, so
  // "+380 06 613 08 88" (a mangled 066… number) is rejected.
  // Foreign: 8–15 digits with the country code (15 is the E.164 maximum).
  function isValidPhone(raw) {
    const s = String(raw || "").replace(/[\s\-()]/g, "");
    if (s.startsWith("+380")) return /^\+380[1-9]\d{8}$/.test(s);
    return /^\+[1-9]\d{7,14}$/.test(s);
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
  // An over-long phone is rejected: cutting it could turn it into a different valid number.
  function normalize(body) {
    if (!body || typeof body !== "object") return { error: "invalid" };
    const page = body.page === "grooming" ? "grooming" : "home";
    const lead = { page };
    for (const k of Object.keys(LIMITS)) lead[k] = clean(body[k], LIMITS[k]);
    lead.message = clean(body.message, LIMITS.message).replace(/\n{3,}/g, "\n\n");
    if (lead.name.length < 2) return { error: "name" };
    const phone = clean(body.phone, Infinity);
    if (phone.length > LIMITS.phone || !isValidPhone(phone)) return { error: "phone" };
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

  // How long the browser waits for the server before giving up.
  const SEND_TIMEOUT_MS = 15000;

  // Browser: post a lead. Resolves on success, throws otherwise (callers show their own
  // friendly message; the error text is for the console only). A server that doesn't answer
  // within `timeoutMs` counts as a failure, so the form can show the error and be resubmitted.
  async function send(lead, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || SEND_TIMEOUT_MS);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(lead),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error("Lead not sent: HTTP " + res.status);
    } catch (err) {
      if (ctrl.signal.aborted) throw new Error("Lead not sent: timeout");
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ENDPOINT,
    LIMITS,
    SEND_TIMEOUT_MS,
    formatPhone,
    isValidPhone,
    escapeHtml,
    normalize,
    formatDate,
    buildMessage,
    send,
  };
});

/* Dog Care admin — schema-driven form engine (no build step, plain DOM).
   A form is a list of field definitions bound to an object; every edit writes straight into that
   object and calls ctx.onChange(). Values are only ever put into the DOM via textContent/value,
   so nothing typed in the admin is interpreted as HTML here (the icon picker's innerHTML is the
   constant SVG set from site-content.js, never admin input).

   Field types: text, url, email, phone, number, price (free text with a non-negative number), textarea, title, select, checkbox, info,
                list (strings), repeater (objects), group (nested object), inline (collapsible block
                of fields on the same object), image, icon.
   Common props: key, label, hint, placeholder, half (two per row), rows (textarea).
   repeater: fields, newItem(), summary(item, i), min, max, addLabel, itemLabel
   group:    fields, collapsible, collapsed
   select:   options [{value,label}] or options(obj) → same; a saved value missing from the list is kept
   icon:     icons { key: {label, svg} | {label, src} }, defaultFrom (key of obj shown as selected
             while nothing is saved)
   list:     max, addLabel, multiline (textareas, rows)
   image:    aspect (CSS aspect-ratio of the preview), maxSize (px, longest side),
             transparent (keep PNG/WebP alpha instead of converting to JPEG)
   ctx: { onChange(), uploadImage(file, maxSize, {transparent}) → Promise<url>, defaultAt(path) → value|undefined,
          readOnly } */
(function () {
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props)
      for (const k in props) {
        const v = props[k];
        if (v === undefined || v === null || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
        else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
        else if (k in el && k !== "list") el[k] = v;
        else el.setAttribute(k, v === true ? "" : v);
      }
    children.flat().forEach((c) => {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return el;
  }

  // like el.replaceChildren(), but skips null/false (optional buttons)
  function replaceKids(el, ...kids) {
    el.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  }
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  // Repeater items stay open across re-renders (keyed by the item object itself)
  const openItems = new WeakSet();

  // Unique across the whole page: repeater items hold the same fields many times
  let uid = 0;
  const nextId = (p) => "ff-" + p + "-" + ++uid;

  function label(f, id) {
    if (!f.label) return null;
    return h("label", { class: "ff-label", text: f.label, id: id ? id : undefined });
  }
  function hint(f, extra) {
    const t = [f.hint, extra].filter(Boolean).join(" ");
    return t ? h("div", { class: "ff-hint", text: t }) : null;
  }

  // `target` = the real form control the label belongs to (default: control itself when it is one).
  // Composite controls (list, repeater, icons) are named through aria-labelledby instead.
  function wrap(f, control, extraHint, target) {
    target = target || control;
    const labelable = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
    const lab = label(f, labelable ? "" : nextId("lbl"));
    if (lab) {
      if (labelable) {
        if (!target.id) target.id = nextId("in");
        lab.htmlFor = target.id;
      } else {
        control.setAttribute("aria-labelledby", lab.id);
        if (!control.getAttribute("role")) control.setAttribute("role", "group");
      }
    }
    return h(
      "div",
      { class: "ff" + (f.half ? " ff-half" : "") + (f.wide ? " ff-wide" : "") },
      lab,
      control,
      hint(f, extraHint),
    );
  }

  const RICH_HINT = "*слово* — виділення, **слово** — жирний, Enter — новий рядок.";

  // Why a typed field's value can't be saved ("" = fine). Empty values are always fine: every field is optional.
  const PRICE_NEGATIVE = /(^|[^\d\s])\s*[-−]\s*\d/;
  // A field with `required: true` (or `required: "message"`) is the exception: it can't be empty.
  function fieldError(f, value) {
    if (f.required && (value === undefined || value === null || !String(value).trim())) {
      return typeof f.required === "string" ? f.required : "Заповніть це поле.";
    }
    if (value === undefined || value === null) return "";
    if (f.type === "number") {
      if (value === "") return "";
      const n = Number(value);
      if (!isFinite(n)) return "Введіть число.";
      return n < 0 ? "Значення не може бути від'ємним." : "";
    }
    const v = String(value).trim();
    if (!v) return "";
    switch (f.type) {
      case "price":
        // free text ("~900 ₴", "650–750 ₴", "від 900 ₴"), but it must hold a number and not a negative one
        if (PRICE_NEGATIVE.test(v)) return "Ціна не може бути від'ємною.";
        return /\d/.test(v) ? "" : "Вкажіть ціну цифрами, наприклад 900 ₴ або 650–750 ₴.";
      case "phone":
        return window.DCLead && DCLead.isValidPhone(v) ? "" : "Невірний телефон. Приклад: +380 66 130 88 84.";
      case "email":
        return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "Невірний email. Приклад: name@example.com.";
      case "url":
        return DCContent.safeUrl(v) === "#" && v !== "#" || /\s/.test(v)
          ? "Таке посилання не підтримується: почніть з https://, mailto:, tel: або вкажіть шлях на сайті."
          : "";
      default:
        return "";
    }
  }

  // Every typed field of `fields` bound to `obj`, nested ones included (also in collapsed or never opened
  // items). Returns [{ label, message, chain }]; chain = the repeater items that hold the field, outermost first.
  function validateFields(fields, obj, chain, out) {
    out = out || [];
    chain = chain || [];
    fields.forEach((f) => {
      if (f.when && !f.when(obj)) return;
      if (f.type === "inline") return validateFields(f.fields, obj, chain, out);
      const inner = obj[f.key];
      if (f.type === "group") {
        if (inner && typeof inner === "object") validateFields(f.fields, inner, chain, out);
        return;
      }
      if (f.type === "repeater") {
        (Array.isArray(inner) ? inner : []).forEach((item) => item && typeof item === "object" && validateFields(f.fields, item, chain.concat([item]), out));
        return;
      }
      const message = fieldError(f, inner);
      if (message) out.push({ label: f.label || f.key, message, chain });
    });
    return out;
  }

  function inputField(f, obj, ctx) {
    const type = { url: "url", email: "email", phone: "tel", number: "number", price: "text" }[f.type] || "text";
    const cur = obj[f.key];
    const inp = h("input", {
      class: "ff-input",
      type: type === "url" ? "text" : type,
      placeholder: f.placeholder || "",
      value: cur === undefined || cur === null ? "" : String(cur),
      readOnly: !!ctx.readOnly,
    });
    const warn = h("div", { class: "ff-warn hidden" });
    const check = () => {
      const msg = fieldError(f, obj[f.key]);
      warn.textContent = msg;
      warn.classList.toggle("hidden", !msg);
      inp.setAttribute("aria-invalid", msg ? "true" : "false");
    };
    inp.addEventListener("input", () => {
      let v = inp.value;
      if (f.type === "number") v = v === "" ? "" : Number(v);
      obj[f.key] = v;
      check();
      ctx.onChange();
    });
    inp.addEventListener("blur", () => {
      if (f.type === "number" || typeof obj[f.key] !== "string") return;
      let v = obj[f.key].trim();
      // "instagram.com/x" → "https://instagram.com/x" (otherwise it would be a relative link)
      if (f.type === "url" && /^[\w-]+(\.[\w-]+)+(\/|$)/.test(v) && !/\.html?($|[?#])/i.test(v)) v = "https://" + v;
      if (v !== obj[f.key]) {
        obj[f.key] = v;
        inp.value = v;
        check();
        ctx.onChange();
      }
    });
    check();
    const el = wrap(f, inp);
    el.appendChild(warn);
    return el;
  }

  function textareaField(f, obj, ctx) {
    const ta = h("textarea", {
      class: "ff-input ff-textarea",
      rows: f.rows || (f.type === "title" ? 2 : 3),
      placeholder: f.placeholder || "",
      value: obj[f.key] == null ? "" : String(obj[f.key]),
      readOnly: !!ctx.readOnly,
    });
    ta.addEventListener("input", () => {
      obj[f.key] = ta.value;
      ctx.onChange();
    });
    return wrap(f, ta, f.type === "title" ? RICH_HINT : "");
  }

  function selectField(f, obj, ctx) {
    const opts = (typeof f.options === "function" ? f.options(obj) : f.options || []).slice();
    const cur = obj[f.key];
    // Keep a saved value the list no longer has instead of silently switching it
    if (cur != null && !opts.some((o) => o.value === cur)) opts.push({ value: cur, label: cur + " (немає у списку)" });
    const sel = h(
      "select",
      { class: "ff-input", disabled: !!ctx.readOnly },
      opts.map((o) => h("option", { value: o.value, text: o.label })),
    );
    sel.value = cur == null ? (opts[0] || {}).value : cur;
    sel.addEventListener("change", () => {
      obj[f.key] = sel.value;
      ctx.onChange();
    });
    return wrap(f, sel);
  }

  // Visual picker over f.icons = { key: { label, svg } | { label, src } } (constant markup from our own
  // code). Nothing saved yet → the key in obj[f.defaultFrom] counts as selected (e.g. the item id).
  function iconField(f, obj, ctx) {
    const box = h("div", { class: "ff-icons", role: "radiogroup" });
    const cur = () => (obj[f.key] != null ? obj[f.key] : f.defaultFrom ? obj[f.defaultFrom] : undefined);
    const draw = () =>
      replaceKids(
        box,
        Object.keys(f.icons).map((k) => {
          const b = h("button", {
            type: "button",
            class: "ff-icon" + (cur() === k ? " on" : ""),
            title: f.icons[k].label,
            role: "radio",
            "aria-checked": String(cur() === k),
            "aria-label": f.icons[k].label,
            disabled: !!ctx.readOnly,
            onclick: () => {
              obj[f.key] = k;
              draw();
              ctx.onChange();
            },
          });
          if (f.icons[k].src) b.appendChild(h("img", { src: f.icons[k].src, alt: "", width: 26, height: 26 }));
          else
            b.innerHTML =
              '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
              f.icons[k].svg +
              "</svg>";
          return b;
        }),
      );
    draw();
    return wrap(f, box);
  }

  function checkboxField(f, obj, ctx) {
    const cb = h("input", { type: "checkbox", checked: obj[f.key] !== false, disabled: !!ctx.readOnly });
    cb.addEventListener("change", () => {
      obj[f.key] = cb.checked;
      ctx.onChange();
    });
    return h(
      "div",
      { class: "ff ff-check" + (f.half ? " ff-half" : "") },
      h("label", { class: "ff-check-label" }, cb, h("span", { text: f.label || "" })),
      hint(f),
    );
  }

  function moveBtns(arr, i, rerender, ctx) {
    const mk = (txt, title, fn, disabled) =>
      h("button", {
        type: "button",
        class: "ff-ibtn",
        title,
        "aria-label": title,
        text: txt,
        disabled: disabled || ctx.readOnly,
        onclick: (e) => {
          e.stopPropagation();
          fn();
          ctx.onChange();
          rerender();
        },
      });
    return [
      mk("↑", "Вище", () => arr.splice(i - 1, 0, arr.splice(i, 1)[0]), i === 0),
      mk("↓", "Нижче", () => arr.splice(i + 1, 0, arr.splice(i, 1)[0]), i === arr.length - 1),
    ];
  }

  function listField(f, obj, ctx) {
    if (!Array.isArray(obj[f.key])) obj[f.key] = [];
    const box = h("div", { class: "ff-list" });
    const render = () => {
      const arr = obj[f.key];
      replaceKids(box, 
        ...arr.map((v, i) => {
          const inp = h(f.multiline ? "textarea" : "input", {
            class: "ff-input" + (f.multiline ? " ff-textarea" : ""),
            type: f.multiline ? undefined : "text",
            rows: f.multiline ? f.rows || 3 : undefined,
            value: v == null ? "" : String(v),
            placeholder: f.placeholder || "",
            readOnly: !!ctx.readOnly,
            "aria-label": f.label ? f.label + " " + (i + 1) : undefined,
          });
          inp.addEventListener("input", () => {
            arr[i] = inp.value;
            ctx.onChange();
          });
          return h(
            "div",
            { class: "ff-list-row" },
            inp,
            ...moveBtns(arr, i, render, ctx),
            h("button", {
              type: "button",
              class: "ff-ibtn ff-del",
              title: "Видалити",
              "aria-label": "Видалити",
              text: "×",
              disabled: ctx.readOnly,
              onclick: () => {
                arr.splice(i, 1);
                ctx.onChange();
                render();
              },
            }),
          );
        }),
        f.max && arr.length >= f.max
          ? null
          : h("button", {
              type: "button",
              class: "ff-add",
              text: "+ " + (f.addLabel || "Додати"),
              disabled: ctx.readOnly,
              onclick: () => {
                arr.push("");
                ctx.onChange();
                render();
                const inputs = box.querySelectorAll("input");
                if (inputs.length) inputs[inputs.length - 1].focus();
              },
            }),
      );
    };
    render();
    return wrap(f, box);
  }

  function repeaterField(f, obj, ctx, path) {
    if (!Array.isArray(obj[f.key])) obj[f.key] = [];
    const box = h("div", { class: "ff-rep" });
    const render = () => {
      const arr = obj[f.key];
      const items = arr.map((item, i) => {
        const summary = (f.summary ? f.summary(item, i) : "") || (f.itemLabel || "Елемент") + " " + (i + 1);
        const isOpen = openItems.has(item);
        const body = h("div", { class: "ff-rep-body" + (isOpen ? "" : " hidden") });
        if (isOpen) body.appendChild(renderFields(f.fields, item, ctx, path.concat(f.key, i)));
        const title = h("span", { class: "ff-rep-title", text: summary });
        const head = h(
          "div",
          {
            class: "ff-rep-head",
            role: "button",
            tabIndex: 0,
            "aria-expanded": String(isOpen),
            onclick: () => {
              const open = !openItems.has(item);
              if (open) openItems.add(item);
              else openItems.delete(item);
              render();
            },
            onkeydown: (e) => {
              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                e.currentTarget.click();
              }
            },
          },
          h("span", { class: "ff-rep-caret", text: isOpen ? "▾" : "▸" }),
          f.thumb ? f.thumb(item) : null,
          title,
          ...moveBtns(arr, i, render, ctx),
          f.noDuplicate
            ? null
            : h("button", {
                type: "button",
                class: "ff-ibtn",
                title: "Дублювати",
                "aria-label": "Дублювати",
                text: "⧉",
                disabled: ctx.readOnly || (f.max && arr.length >= f.max),
                onclick: (e) => {
                  e.stopPropagation();
                  const copy = clone(item);
                  if (f.onDuplicate) f.onDuplicate(copy);
                  arr.splice(i + 1, 0, copy);
                  openItems.add(copy);
                  ctx.onChange();
                  render();
                },
              }),
          h("button", {
            type: "button",
            class: "ff-ibtn ff-del",
            title: "Видалити",
            "aria-label": "Видалити",
            text: "×",
            disabled: ctx.readOnly || (f.min && arr.length <= f.min),
            onclick: (e) => {
              e.stopPropagation();
              if (!confirm("Видалити «" + summary + "»?")) return;
              arr.splice(i, 1);
              ctx.onChange();
              render();
            },
          }),
        );
        // live title while typing in the item
        body.addEventListener("input", () => {
          title.textContent = (f.summary ? f.summary(item, i) : "") || (f.itemLabel || "Елемент") + " " + (i + 1);
        });
        return h("div", { class: "ff-rep-item" + (isOpen ? " open" : "") }, head, body);
      });
      replaceKids(box, 
        ...items,
        f.max && arr.length >= f.max
          ? null
          : h("button", {
              type: "button",
              class: "ff-add",
              text: "+ " + (f.addLabel || "Додати"),
              disabled: ctx.readOnly,
              onclick: () => {
                const item = f.newItem ? f.newItem() : {};
                arr.push(item);
                openItems.add(item);
                ctx.onChange();
                render();
              },
            }),
      );
    };
    render();
    return wrap(f, box);
  }

  function groupField(f, obj, ctx, path) {
    if (!obj[f.key] || typeof obj[f.key] !== "object") obj[f.key] = {};
    const inner = renderFields(f.fields, obj[f.key], ctx, path.concat(f.key));
    if (!f.collapsible) {
      return h("div", { class: "ff ff-wide ff-group" }, f.label ? h("div", { class: "ff-group-title", text: f.label }) : null, hint(f), inner);
    }
    const det = h("details", { class: "ff ff-wide ff-group ff-details", open: !f.collapsed });
    det.appendChild(h("summary", { text: f.label || "" }));
    const hn = hint(f);
    if (hn) det.appendChild(hn);
    det.appendChild(inner);
    return det;
  }

  function imageField(f, obj, ctx, path) {
    const def = ctx.defaultAt ? ctx.defaultAt(path.concat(f.key)) : undefined;
    const shown = () => obj[f.key] || def || "";
    const img = h("img", { class: "ff-img", alt: "" });
    const empty = h("div", { class: "ff-img-empty", text: "Немає фото" });
    const status = h("div", { class: "ff-hint" });
    const url = h("input", {
      class: "ff-input",
      type: "text",
      placeholder: "або вставте посилання на зображення",
      value: obj[f.key] || "",
      readOnly: !!ctx.readOnly,
    });
    const refresh = () => {
      const src = shown();
      img.classList.toggle("hidden", !src);
      empty.classList.toggle("hidden", !!src);
      if (src) img.src = src;
      else img.removeAttribute("src");
      reset.classList.toggle("hidden", !(def && obj[f.key] && obj[f.key] !== def));
    };
    url.addEventListener("input", () => {
      obj[f.key] = url.value.trim();
      refresh();
      ctx.onChange();
    });
    const file = h("input", { type: "file", accept: "image/*", class: "hidden" });
    file.addEventListener("change", async () => {
      const fl = file.files[0];
      file.value = "";
      if (!fl) return;
      if (fl.size > 20 * 1024 * 1024) return alert("Файл завеликий (максимум 20 МБ)");
      status.textContent = "⏳ Завантаження…";
      try {
        const u = await ctx.uploadImage(fl, f.maxSize || 1400, { transparent: !!f.transparent });
        obj[f.key] = u;
        url.value = u;
        status.textContent = "✓ Завантажено. Не забудьте зберегти чернетку.";
        refresh();
        ctx.onChange();
      } catch (e) {
        status.textContent = "";
        alert(e.message || String(e));
      }
    });
    const reset = h("button", {
      type: "button",
      class: "ff-btn-light hidden",
      text: "Повернути стандартне",
      disabled: ctx.readOnly,
      onclick: () => {
        obj[f.key] = def;
        url.value = def || "";
        refresh();
        ctx.onChange();
      },
    });
    const preview = h("div", { class: "ff-img-box", style: { aspectRatio: f.aspect || "4 / 3" } }, img, empty);
    const box = h(
      "div",
      { class: "ff-image" },
      preview,
      h(
        "div",
        { class: "ff-image-side" },
        h(
          "div",
          { class: "ff-image-btns" },
          h("button", {
            type: "button",
            class: "ff-btn",
            text: "Завантажити фото",
            disabled: ctx.readOnly,
            onclick: () => file.click(),
          }),
          reset,
        ),
        url,
        status,
        file,
      ),
    );
    refresh();
    return wrap(f, box, "", url);
  }

  function renderField(f, obj, ctx, path) {
    if (f.when && !f.when(obj)) return null;
    switch (f.type) {
      case "info":
        return h("div", { class: "ff ff-wide ff-info", text: f.text });
      case "textarea":
      case "title":
        return textareaField(f, obj, ctx);
      case "select":
        return selectField(f, obj, ctx);
      case "icon":
        return iconField(f, obj, ctx);
      case "checkbox":
        return checkboxField(f, obj, ctx);
      case "list":
        return listField(f, obj, ctx);
      case "repeater":
        return repeaterField(f, obj, ctx, path);
      case "group":
        return groupField(f, obj, ctx, path);
      case "image":
        return imageField(f, obj, ctx, path);
      case "inline": {
        // collapsible block of fields that live on the same object
        const det = h("details", { class: "ff ff-wide ff-group ff-details", open: !!f.open });
        det.appendChild(h("summary", { text: f.label || "" }));
        const hn = hint(f);
        if (hn) det.appendChild(hn);
        det.appendChild(renderFields(f.fields, obj, ctx, path));
        return det;
      }
      default:
        return inputField(f, obj, ctx);
    }
  }

  function renderFields(fields, obj, ctx, path) {
    const box = h("div", { class: "ff-grid" });
    fields.forEach((f) => {
      const el = renderField(f, obj, ctx, path || []);
      if (el) box.appendChild(el);
    });
    return box;
  }

  window.DCForms = { h, renderFields, openItems, fieldError, validateFields };
})();

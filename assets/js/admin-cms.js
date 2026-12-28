/* Dog Care admin — content store, drafts, publishing and the content tabs.
   Loaded by admin.html after site-content.js (DCContent) and admin-forms.js (DCForms).

   Firestore layout (see firestore.rules and CLAUDE.md):
     site_content/{key}          published doc { json, schema, updatedAt, publishedBy }
     site_content_draft/{key}    draft        { json, schema, baseUpdatedAt, updatedAt, savedBy }
     site_content_history/{id}   replaced published versions { key, json, schema, publishedAt,
                                 publishedBy, replacedAt, replacedBy }
   Editing never touches site_content directly: "Зберегти" writes a draft, "Опублікувати" moves the
   draft into site_content in a transaction (old version → history). */
(function () {
  const { h, renderFields } = DCForms;
  const KEYS = DCContent.KEYS;
  const db = () => firebase.firestore();
  const pubCol = () => db().collection("site_content");
  const draftCol = () => db().collection("site_content_draft");
  const histCol = () => db().collection("site_content_history");
  const serverTs = () => firebase.firestore.FieldValue.serverTimestamp();
  const ms = (ts) => (ts && typeof ts.toMillis === "function" ? ts.toMillis() : null);
  const json = (v) => JSON.stringify(v);
  const me = () => (firebase.auth().currentUser && firebase.auth().currentUser.email) || "";
  const fmtTime = (m) =>
    m ? new Date(m).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

  const Store = {
    pub: {}, //    key → { value, schema, updatedAt(ms|null), publishedBy }
    draft: {}, //  key → { value, schema, baseUpdatedAt(ms|null), updatedAt(ms|null), savedBy } | null
    pubMerged: {}, // key → JSON of the published version merged with defaults
    base: {}, //   key → JSON of the last saved state (draft or published) — dirty check
    work: {}, //   key → object being edited
    readOnly: false,
    loaded: false,
    pendingUploads: 0,
  };

  // ═══════════════════ LOAD ═══════════════════
  function readSnap(snap) {
    const d = snap.exists ? snap.data() : null;
    if (!d || typeof d.json !== "string") return null;
    return { value: JSON.parse(d.json), schema: d.schema, data: d };
  }

  async function loadKey(key) {
    const [p, d] = await Promise.all([pubCol().doc(key).get(), draftCol().doc(key).get()]);
    setKey(key, readSnap(p), readSnap(d));
  }

  function setKey(key, p, d) {
    Store.pub[key] = p
      ? { value: p.value, schema: p.schema, updatedAt: ms(p.data.updatedAt), publishedBy: p.data.publishedBy || "" }
      : { value: null, schema: DCContent.SCHEMA, updatedAt: null, publishedBy: "" };
    Store.draft[key] = d
      ? {
          value: d.value,
          schema: d.schema,
          baseUpdatedAt: ms(d.data.baseUpdatedAt),
          updatedAt: ms(d.data.updatedAt),
          savedBy: d.data.savedBy || "",
        }
      : null;
    const pubMerged = DCContent.mergeDoc(key, Store.pub[key].value, Store.pub[key].schema);
    Store.pubMerged[key] = json(pubMerged);
    Store.work[key] = d ? DCContent.mergeDoc(key, d.value, d.schema) : pubMerged;
    // Until a gallery is published the site reads the old grm_photos collection: start the list from it.
    // It counts as loaded state (not an edit), so nothing is saved until the admin changes something.
    if (key === "grooming_page" && !Array.isArray(Store.work[key].gallery) && Store.legacyGallery)
      Store.work[key].gallery = JSON.parse(json(Store.legacyGallery));
    Store.base[key] = json(Store.work[key]);
  }

  // grm_photos → [{url, path, alt}] in the page's order; null if it can't be read (the list then stays
  // locked, so a publish can't replace the live photos with an empty list)
  async function loadLegacyGallery() {
    try {
      const snap = await db().collection("grm_photos").orderBy("createdAt").get();
      return snap.docs.map((d) => ({ url: d.data().url || "", path: d.data().path || "", alt: "" })).filter((p) => p.url);
    } catch (e) {
      console.warn("grm_photos read failed", e);
      return null;
    }
  }

  async function load() {
    // Published docs are public; drafts need an admin and the new rules.
    let pubSnaps;
    Store.legacyGallery = await loadLegacyGallery();
    try {
      pubSnaps = await Promise.all(KEYS.map((k) => pubCol().doc(k).get()));
    } catch (e) {
      KEYS.forEach((k) => setKey(k, null, null));
      return setReadOnly("Не вдалося завантажити контент із сервера (" + e.message + "). Показано стандартні дані.");
    }
    let draftSnaps;
    try {
      draftSnaps = await Promise.all(KEYS.map((k) => draftCol().doc(k).get()));
    } catch (e) {
      KEYS.forEach((k, i) => setKey(k, readSnap(pubSnaps[i]), null));
      return setReadOnly(
        e.code === "permission-denied"
          ? "Немає доступу до чернеток: опублікуйте оновлені правила з firestore.rules у Firebase Console (Firestore → Rules), потім оновіть сторінку."
          : "Не вдалося завантажити чернетки (" + e.message + ").",
      );
    }
    KEYS.forEach((k, i) => setKey(k, readSnap(pubSnaps[i]), readSnap(draftSnaps[i])));
  }

  function setReadOnly(msg) {
    Store.readOnly = true;
    const bar = document.getElementById("readonly-bar");
    bar.querySelector(".ro-msg").textContent = msg + " Редагування вимкнено, щоб не затерти актуальні дані.";
    bar.classList.remove("hidden");
  }

  // ═══════════════════ DIRTY STATE ═══════════════════
  const dirtyKeys = () => KEYS.filter((k) => Store.loaded && json(Store.work[k]) !== Store.base[k]);
  const draftKeys = () => KEYS.filter((k) => Store.draft[k]);

  function onDocChange() {
    refreshChrome();
  }

  // Set once the admin has confirmed leaving (sign-out), so the browser doesn't ask a second time.
  let leaveConfirmed = false;
  window.addEventListener("beforeunload", (e) => {
    if (!leaveConfirmed && dirtyKeys().length) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  // ═══════════════════ SAVE DRAFT ═══════════════════
  // One transaction per doc. If somebody else saved this draft since we loaded it, ask first.
  async function saveDraft(key, force) {
    const ref = draftCol().doc(key);
    const known = Store.draft[key] ? Store.draft[key].updatedAt : null;
    // Snapshot now: the admin can keep typing into Store.work[key] while the transaction runs,
    // and what becomes the saved baseline must be what was actually written.
    const written = json(Store.work[key]);
    const sameAsPublished = written === Store.pubMerged[key];
    let conflict = null;
    await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists ? snap.data() : null;
      const curMs = cur ? ms(cur.updatedAt) : null;
      if (!force && curMs !== known) {
        conflict = { by: (cur && cur.savedBy) || "", at: curMs };
        return;
      }
      if (sameAsPublished) {
        // edits were undone — no draft needed
        if (snap.exists) tx.delete(ref);
        return;
      }
      const base = cur ? cur.baseUpdatedAt || null : Store.pub[key].updatedAt ? firebase.firestore.Timestamp.fromMillis(Store.pub[key].updatedAt) : null;
      tx.set(ref, {
        json: written,
        schema: DCContent.SCHEMA,
        baseUpdatedAt: base,
        savedBy: me(),
        updatedAt: serverTs(),
      });
    });
    if (conflict) {
      const who = conflict.at ? (conflict.by || "інший адмін") + ", " + fmtTime(conflict.at) : "інший адмін (чернетку видалено або опубліковано)";
      if (
        confirm(
          "«" + DCContent.DOC_LABELS[key] + "»: чернетку щойно змінив " + who + ".\n\nOK — перезаписати своїми змінами.\nСкасувати — завантажити їхню версію (ваші незбережені зміни в цьому розділі буде втрачено).",
        )
      )
        return saveDraft(key, true);
      await loadKey(key);
      return "reloaded";
    }
    const d = readSnap(await ref.get());
    Store.draft[key] = d
      ? {
          value: d.value,
          schema: d.schema,
          baseUpdatedAt: ms(d.data.baseUpdatedAt),
          updatedAt: ms(d.data.updatedAt),
          savedBy: d.data.savedBy || "",
        }
      : null;
    Store.base[key] = written;
    return "saved";
  }

  // Typed fields (price, phone, email, link, number) of the given docs that hold a value the site must not show.
  // Looks at every section, opened or not; each error knows its tab, section and the repeater items around it.
  function validateDocs(keys) {
    const errors = [];
    TABS.forEach((tab) =>
      (tab.sections || []).forEach((sec, idx) => {
        if (!sec.fields || sec.custom || !keys.includes(sec.doc)) return;
        let obj = sec.root ? Store.work : Store.work[sec.doc];
        (sec.path ? sec.path.split(".") : []).forEach((p) => (obj = obj && obj[p]));
        if (!obj || typeof obj !== "object") return;
        DCForms.validateFields(sec.fields, obj).forEach((e) => errors.push({ ...e, tab, sectionId: tab.id + ":" + (sec.id || idx) }));
      }),
    );
    return errors;
  }

  // Shows the errors: opens their sections and items, switches to the first one's tab, scrolls to the first message.
  function showErrors(errors) {
    errors.forEach((e) => {
      openSections.add(e.sectionId);
      e.chain.forEach((item) => DCForms.openItems.add(item));
    });
    rememberOpen();
    if (errors[0].tab.id !== currentTab) showTab(errors[0].tab.id);
    else renderTab(currentTab, true);
    setTimeout(() => {
      const w = document.querySelector(".ff-warn:not(.hidden)");
      if (w) w.scrollIntoView({ block: "center" });
    }, 0);
    const list = errors.slice(0, 5).map((e) => "• " + e.label + ": " + e.message);
    if (errors.length > 5) list.push("… і ще " + (errors.length - 5));
    alert("Чернетку не збережено. Виправте помилки (вони підписані біля полів):\n\n" + list.join("\n"));
  }

  async function saveAll() {
    if (Store.readOnly) return alert("Редагування вимкнено: дані не завантажились. Оновіть сторінку.");
    if (Store.pendingUploads) return alert("Зачекайте, фото ще завантажується.");
    const keys = dirtyKeys();
    if (!keys.length) return true;
    const errors = validateDocs(keys);
    if (errors.length) {
      showErrors(errors);
      return false;
    }
    setBusy(true);
    let reloaded = false;
    try {
      for (const k of keys) {
        const hook = DOC_HOOKS[k] && DOC_HOOKS[k].beforeSave;
        if (hook) hook(Store.work[k]);
        if ((await saveDraft(k)) === "reloaded") reloaded = true;
      }
      toast(reloaded ? "Частину розділів оновлено з сервера" : "✅ Чернетку збережено. Відвідувачі побачать зміни після публікації.");
      return true;
    } catch (e) {
      console.error("saveDraft error", e);
      alert("Не вдалося зберегти чернетку: " + e.message + (e.code === "permission-denied" ? "\n\nНемає прав на запис (перевірте правила Firestore)." : ""));
      return false;
    } finally {
      setBusy(false);
      renderTab(currentTab, true);
      refreshChrome();
    }
  }

  function discardChanges() {
    if (Store.pendingUploads) return alert("Зачекайте, фото ще завантажується.");
    const keys = dirtyKeys();
    if (!keys.length) return;
    if (!confirm("Скасувати незбережені зміни (" + keys.map((k) => DCContent.DOC_LABELS[k]).join(", ") + ")?")) return;
    keys.forEach((k) => (Store.work[k] = JSON.parse(Store.base[k])));
    renderTab(currentTab);
    refreshChrome();
  }

  // ═══════════════════ PUBLISH ═══════════════════
  function isEmptyList(json) {
    try {
      const v = JSON.parse(json);
      return Array.isArray(v) && !v.filter(Boolean).length;
    } catch (e) {
      return false;
    }
  }

  async function publishKey(key, force) {
    const pubRef = pubCol().doc(key);
    const dRef = draftCol().doc(key);
    let problem = null;
    await db().runTransaction(async (tx) => {
      const p = await tx.get(pubRef);
      const d = await tx.get(dRef);
      if (!d.exists) {
        problem = "nodraft";
        return;
      }
      const dd = d.data();
      const pd = p.exists ? p.data() : null;
      if (key === "services" && isEmptyList(dd.json)) {
        problem = "empty";
        return;
      }
      if (!force && ms(pd && pd.updatedAt) !== ms(dd.baseUpdatedAt)) {
        problem = { by: (pd && pd.publishedBy) || "", at: ms(pd && pd.updatedAt) };
        return;
      }
      if (pd)
        tx.set(histCol().doc(), {
          key,
          json: pd.json,
          schema: pd.schema == null ? null : pd.schema,
          publishedAt: pd.updatedAt || null,
          publishedBy: pd.publishedBy || "",
          replacedAt: serverTs(),
          replacedBy: me(),
        });
      tx.set(pubRef, { json: dd.json, schema: dd.schema, updatedAt: serverTs(), publishedBy: me() });
      tx.delete(dRef);
    });
    if (problem === "nodraft") {
      await loadKey(key);
      return "nodraft";
    }
    if (problem === "empty") {
      alert(
        "«" + DCContent.DOC_LABELS[key] + "»: список порожній, тому його не опубліковано. Додайте хоча б одну послугу й збережіть чернетку. Опублікована версія не змінилась.",
      );
      return "skipped";
    }
    if (problem) {
      if (
        confirm(
          "«" + DCContent.DOC_LABELS[key] + "»: опубліковану версію змінив " + (problem.by || "інший адмін") + (problem.at ? ", " + fmtTime(problem.at) : "") +
            " вже після того, як почали цю чернетку.\n\nOK — все одно опублікувати чернетку (їхні зміни буде замінено, стара версія збережеться в історії).\nСкасувати — не публікувати.",
        )
      )
        return publishKey(key, true);
      return "skipped";
    }
    await loadKey(key);
    return "published";
  }

  async function discardDraft(key) {
    if (!confirm("Видалити чернетку «" + DCContent.DOC_LABELS[key] + "»? Повернеться опублікована версія.")) return;
    try {
      await draftCol().doc(key).delete();
      await loadKey(key);
      toast("🗑 Чернетку видалено");
    } catch (e) {
      alert("Помилка: " + e.message);
    }
    renderTab(currentTab);
    refreshChrome();
    if (!document.getElementById("pub-modal").classList.contains("hidden")) openPublish();
  }

  // Short description of what a draft changes, for the publish dialog
  // What differs between two versions of a doc (default: published → what's in the editor)
  function describeChanges(key, before = JSON.parse(Store.pubMerged[key]), after = Store.work[key]) {
    const kind = DCContent.DOCS[key].kind;
    if (Array.isArray(before) && Array.isArray(after)) {
      const idOf = (x) => (key === "trainers" ? x.name : x.id);
      const name = DOC_HOOKS[key] && DOC_HOOKS[key].itemName ? DOC_HOOKS[key].itemName : (x) => x.title || x.label || x.name || x.id;
      const bm = new Map(before.map((x) => [idOf(x), x]));
      const am = new Map(after.map((x) => [idOf(x), x]));
      const out = [];
      after.forEach((x) => {
        if (!bm.has(idOf(x))) out.push("додано: " + name(x));
        else if (json(bm.get(idOf(x))) !== json(x)) out.push("змінено: " + name(x));
      });
      before.forEach((x) => {
        if (!am.has(idOf(x))) out.push("видалено: " + name(x));
      });
      const order = (arr) => json(arr.map(idOf).filter((i) => bm.has(i) && am.has(i)));
      if (!out.length || order(before) !== order(after)) {
        if (order(before) !== order(after)) out.push("змінено порядок");
      }
      return out.length ? out : ["без змін"];
    }
    if (kind === "object" || kind === "meta") {
      const labels = (DOC_HOOKS[key] && DOC_HOOKS[key].sectionLabels) || {};
      const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
      const out = [];
      keys.forEach((k) => {
        if (json(before[k]) !== json(after[k])) out.push(labels[k] || k);
      });
      return out.length ? ["змінено: " + out.join(", ")] : ["без змін"];
    }
    return ["змінено"];
  }

  async function openPublish() {
    if (dirtyKeys().length) {
      if (!confirm("Є незбережені зміни. Зберегти їх у чернетку перед публікацією?")) return;
      if (!(await saveAll())) return;
    }
    const keys = draftKeys();
    const modal = document.getElementById("pub-modal");
    const list = modal.querySelector(".pub-list");
    const btn = modal.querySelector(".pub-go");
    if (!keys.length) {
      list.replaceChildren(h("p", { class: "pub-empty", text: "Чернеток немає — усе опубліковано." }));
      btn.disabled = true;
    } else {
      btn.disabled = Store.readOnly;
      list.replaceChildren(
        ...keys.map((k) => {
          const d = Store.draft[k];
          const page = DOC_HOOKS[k] && DOC_HOOKS[k].page;
          return h(
            "div",
            { class: "pub-item" },
            h(
              "label",
              { class: "pub-check" },
              h("input", { type: "checkbox", checked: true, value: k }),
              h("span", { class: "pub-title", text: DCContent.DOC_LABELS[k] }),
            ),
            h("div", { class: "pub-meta", text: "Чернетка: " + [d.savedBy, fmtTime(d.updatedAt)].filter(Boolean).join(", ") }),
            h("ul", { class: "pub-changes" }, describeChanges(k).map((t) => h("li", { text: t }))),
            h(
              "div",
              { class: "pub-actions" },
              page ? h("a", { href: page + "?preview=1", target: "_blank", rel: "noopener", class: "ff-btn-light", text: "👁 Переглянути" }) : null,
              h("button", { type: "button", class: "ff-btn-light ff-danger", text: "Видалити чернетку", disabled: Store.readOnly, onclick: () => discardDraft(k) }),
            ),
          );
        }),
      );
    }
    // remember what had focus (the publish button) only on the first open; the dialog re-opens itself
    // after a draft is discarded
    if (modal.classList.contains("hidden")) modal._opener = document.activeElement;
    modal.classList.remove("hidden");
    const first = modal.querySelector(".pub-check input") || modal.querySelector(".modal-close");
    modal.querySelector(".modal").setAttribute("tabindex", "-1");
    (first || modal.querySelector(".modal")).focus();
  }

  async function publishSelected() {
    const modal = document.getElementById("pub-modal");
    const keys = [...modal.querySelectorAll(".pub-check input:checked")].map((i) => i.value);
    if (!keys.length) return;
    setBusy(true);
    const res = [];
    try {
      for (const k of keys) res.push([k, await publishKey(k)]);
    } catch (e) {
      console.error("publish error", e);
      alert("Не вдалося опублікувати: " + e.message + (e.code === "permission-denied" ? "\n\nПеревірте правила Firestore." : ""));
    } finally {
      setBusy(false);
    }
    const done = res.filter((r) => r[1] === "published").map((r) => DCContent.DOC_LABELS[r[0]]);
    if (done.length) toast("🚀 Опубліковано: " + done.join(", "));
    modal.classList.add("hidden");
    if (modal._opener && modal._opener.focus) modal._opener.focus();
    renderTab(currentTab);
    refreshChrome();
  }

  // ═══════════════════ UPLOADS ═══════════════════
  // Uploads are signed by /api/cloudinary-sign (admins only, secret stays on the server).

  // Downscale + re-encode in the browser before upload
  // type: output format; "image/png" keeps transparency (cut-out photos)
  async function resizeToJpeg(file, max, quality, type) {
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.src = objUrl;
    await new Promise((r, j) => {
      img.onload = r;
      img.onerror = () => j(new Error("Не вдалось прочитати файл " + file.name));
    });
    let w = img.width,
      hh = img.height;
    if (w > hh) {
      if (w > max) {
        hh = Math.round((hh * max) / w);
        w = max;
      }
    } else if (hh > max) {
      w = Math.round((w * max) / hh);
      hh = max;
    }
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = hh;
    canvas.getContext("2d").drawImage(img, 0, 0, w, hh);
    URL.revokeObjectURL(objUrl);
    return new Promise((r) => canvas.toBlob(r, type || "image/jpeg", quality));
  }

  // Signature for one upload from /api/cloudinary-sign; the server checks that we are an admin.
  async function cloudinarySignature() {
    const user = firebase.auth().currentUser;
    if (!user) throw new Error("Увійдіть знову, щоб завантажувати фото.");
    const resp = await fetch("/api/cloudinary-sign", {
      method: "POST",
      headers: { Authorization: "Bearer " + (await user.getIdToken()) },
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok) return data;
    if (data.error === "not-configured")
      throw new Error("Завантаження фото не налаштоване: додайте CLOUDINARY_API_KEY і CLOUDINARY_API_SECRET у налаштуваннях хостингу.");
    if (resp.status === 401) throw new Error("Немає прав завантажувати фото (потрібен обліковий запис адміна).");
    throw new Error("Не вдалося підготувати завантаження (" + (data.error || "HTTP " + resp.status) + ").");
  }

  // → Cloudinary (signed upload); resolves to { secure_url, public_id, ... }
  async function uploadToCloudinary(blob) {
    const sig = await cloudinarySignature();
    const fd = new FormData();
    fd.append("file", blob);
    ["api_key", "timestamp", "folder", "allowed_formats", "signature"].forEach((k) =>
      fd.append(k, k === "api_key" ? sig.apiKey : sig[k]),
    );
    const resp = await fetch("https://api.cloudinary.com/v1_1/" + sig.cloudName + "/image/upload", { method: "POST", body: fd });
    const data = await resp.json();
    if (!data.secure_url) throw new Error("Помилка Cloudinary: " + ((data.error && data.error.message) || "HTTP " + resp.status));
    return data;
  }

  async function uploadImage(file, max, opts) {
    Store.pendingUploads++;
    refreshChrome();
    // Fields marked transparent keep PNG/WebP alpha; everything else becomes JPEG
    const type = opts && opts.transparent && /^image\/(png|webp)$/.test(file.type) ? "image/png" : "image/jpeg";
    try {
      return (await uploadToCloudinary(await resizeToJpeg(file, max || 1400, 0.85, type))).secure_url;
    } finally {
      Store.pendingUploads--;
      refreshChrome();
    }
  }

  // ═══════════════════ DEFAULTS LOOKUP (for "Повернути стандартне") ═══════════════════
  function defaultAt(doc, path, isRoot) {
    let def = DCContent.defaults(doc);
    let cur = Store.work[doc];
    const p = isRoot ? path.slice(1) : path;
    for (let i = 0; i < p.length; i++) {
      const seg = p[i];
      if (def == null) return undefined;
      if (typeof seg === "number") {
        const item = Array.isArray(cur) ? cur[seg] : undefined;
        if (i === 0 && isRoot && DCContent.DOCS[doc].kind === "list")
          def = Array.isArray(def) ? def.find((x) => item && (doc === "trainers" ? x.name === item.name : x.id === item.id)) : undefined;
        else def = Array.isArray(def) ? def[seg] : undefined;
        cur = item;
      } else {
        def = def[seg];
        cur = cur ? cur[seg] : undefined;
      }
    }
    return typeof def === "string" && def ? def : undefined;
  }

  // ═══════════════════ UI CHROME ═══════════════════
  let currentTab = null;

  function toast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 3200);
  }

  function setBusy(on) {
    document.querySelectorAll(".cms-busy-btn").forEach((b) => (b.disabled = on));
    document.body.classList.toggle("cms-busy", on);
  }

  const at = (obj, path) => (path ? path.split(".") : []).reduce((o, k) => (o == null ? undefined : o[k]), obj);

  // Status of the part of a doc a section edits: path ("" = whole doc), optionally only some keys
  function docStatus(key, path, keys) {
    const part = (obj) => {
      const v = at(obj, path);
      if (!keys || !v || typeof v !== "object") return v;
      const o = {};
      keys.forEach((k) => (o[k] = v[k]));
      return o;
    };
    const work = part(Store.work[key]);
    if (json(work) !== json(part(JSON.parse(Store.base[key])))) return { cls: "dirty", text: "Є незбережені зміни" };
    const d = Store.draft[key];
    if (d && json(work) !== json(part(JSON.parse(Store.pubMerged[key]))))
      return { cls: "draft", text: "Чернетка · " + [d.savedBy, fmtTime(d.updatedAt)].filter(Boolean).join(", ") };
    const p = Store.pub[key];
    return { cls: "pub", text: p && p.updatedAt ? "Опубліковано · " + fmtTime(p.updatedAt) : "Стандартний вміст" };
  }

  function refreshChrome() {
    const dirty = dirtyKeys();
    const drafts = draftKeys();
    const bar = document.getElementById("save-bar");
    bar.classList.toggle("hidden", !dirty.length);
    bar.querySelector(".sb-msg").textContent = Store.pendingUploads
      ? "⏳ Завантажується фото…"
      : "Незбережені зміни: " + dirty.map((k) => DCContent.DOC_LABELS[k]).join(", ");
    const cancel = bar.querySelector(".sb-cancel");
    cancel.setAttribute("aria-disabled", Store.pendingUploads ? "true" : "false");
    cancel.title = Store.pendingUploads ? "Зачекайте, фото ще завантажується" : "";
    const pub = document.getElementById("btn-publish");
    pub.querySelector(".pub-count").textContent = drafts.length ? String(drafts.length) : "";
    pub.classList.toggle("has-drafts", drafts.length > 0);
    // tab markers
    document.querySelectorAll(".adm-tab[data-tab]").forEach((b) => {
      const tab = TABS.find((t) => t.id === b.dataset.tab);
      if (!tab || !tab.sections) return;
      const docs = tab.sections.map((s) => s.doc).filter(Boolean);
      const mark = docs.some((d) => dirty.includes(d)) ? "dirty" : docs.some((d) => drafts.includes(d)) ? "draft" : "";
      b.dataset.mark = mark;
    });
    document.querySelectorAll(".cms-chip[data-doc]").forEach((c) => {
      const st = docStatus(c.dataset.doc, c.dataset.path || "", c.dataset.keys ? c.dataset.keys.split(",") : null);
      c.className = "cms-chip " + st.cls;
      c.textContent = st.text;
    });
  }

  // ═══════════════════ TABS ═══════════════════
  const openSections = new Set(JSON.parse(sessionStorage.getItem("dc_open_sections") || "[]"));
  const rememberOpen = () => sessionStorage.setItem("dc_open_sections", json([...openSections]));

  function renderSection(tab, sec, idx) {
    const id = tab.id + ":" + (sec.id || idx);
    const single = tab.sections.length === 1;
    const isOpen = single || openSections.has(id);
    const body = h("div", { class: "cms-sec-body" + (isOpen ? "" : " hidden") });
    const fill = () => {
      if (body.dataset.filled) return;
      body.dataset.filled = "1";
      if (sec.custom) return body.appendChild(sec.custom());
      const isRoot = !!sec.root;
      // sec.path: the section edits one part of an object doc ("hero", "school"…)
      const prefix = sec.path ? sec.path.split(".") : [];
      let obj = isRoot ? Store.work : Store.work[sec.doc];
      prefix.forEach((p) => {
        if (!obj[p] || typeof obj[p] !== "object") obj[p] = {};
        obj = obj[p];
      });
      const ctx = {
        onChange: onDocChange,
        uploadImage,
        readOnly: Store.readOnly,
        defaultAt: (path) => defaultAt(sec.doc, prefix.concat(path), isRoot),
      };
      body.appendChild(renderFields(sec.fields, obj, ctx, []));
    };
    if (isOpen) fill();
    const head = h(
      "div",
      {
        class: "cms-sec-head" + (single ? " single" : ""),
        role: single ? null : "button",
        tabIndex: single ? null : 0,
        "aria-expanded": String(isOpen),
        onclick: (e) => {
          if (single || e.target.closest("a,button")) return;
          const open = body.classList.contains("hidden");
          body.classList.toggle("hidden", !open);
          head.setAttribute("aria-expanded", String(open));
          head.querySelector(".cms-caret").textContent = open ? "▾" : "▸";
          if (open) {
            openSections.add(id);
            fill();
          } else openSections.delete(id);
          rememberOpen();
        },
        onkeydown: (e) => {
          if (!single && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            e.currentTarget.click();
          }
        },
      },
      single ? null : h("span", { class: "cms-caret", text: isOpen ? "▾" : "▸" }),
      h("div", { class: "cms-sec-text" }, h("div", { class: "cms-sec-title", text: sec.title }), sec.desc ? h("div", { class: "cms-sec-desc", text: sec.desc }) : null),
      sec.doc ? h("span", { class: "cms-chip", "data-doc": sec.doc, "data-path": sec.path || "", "data-keys": sectionKeys(sec) }) : null,
      sec.preview ? h("a", { class: "cms-sec-link", href: sec.preview, target: "_blank", rel: "noopener", title: "Переглянути на сайті з чернетками", text: "👁" }) : null,
    );
    return h("section", { class: "cms-sec" + (single ? " single" : "") }, head, body);
  }

  // Sections that edit the root of an object doc alongside other sections: track only their own keys
  function sectionKeys(sec) {
    if (sec.root || sec.path || !sec.fields) return null;
    const tab = TABS.find((t) => t.sections && t.sections.includes(sec));
    const shared = tab && tab.sections.some((o) => o !== sec && o.doc === sec.doc);
    if (!shared) return null;
    const keys = [];
    const walk = (fs) => fs.forEach((f) => (f.type === "inline" ? walk(f.fields) : f.key && keys.push(f.key)));
    walk(sec.fields);
    return keys.join(",");
  }

  function renderTab(id, keepScroll) {
    const tab = TABS.find((t) => t.id === id);
    if (!tab || !tab.sections) return;
    const host = document.getElementById("cms-tab-body");
    const scroll = document.querySelector(".adm-body").scrollTop;
    host.replaceChildren(
      h(
        "div",
        { class: "sec-header" },
        h("div", null, h("h2", { text: tab.title }), tab.desc ? h("p", { text: tab.desc }) : null),
        tab.page ? h("a", { class: "btn-add", href: tab.page + "?preview=1", target: "_blank", rel: "noopener", text: "👁 Переглянути сторінку" }) : null,
      ),
      ...tab.sections.map((s, i) => renderSection(tab, s, i)),
    );
    if (keepScroll) document.querySelector(".adm-body").scrollTop = scroll;
    refreshChrome();
  }

  function showTab(id) {
    currentTab = id;
    sessionStorage.setItem("dc_tab", id);
    document.querySelectorAll(".adm-tab[data-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
    const tab = TABS.find((t) => t.id === id);
    document.getElementById("cms-tab-body").classList.toggle("hidden", !tab.sections);
    document.getElementById("tab-admins").classList.toggle("hidden", id !== "admins");
    if (tab.sections) renderTab(id);
    if (id === "admins") window.renderAdmins();
  }

  function buildNav() {
    const nav = document.getElementById("adm-tabs");
    nav.replaceChildren(
      ...TABS.map((t) =>
        h("button", { type: "button", class: "adm-tab", "data-tab": t.id, text: t.label, onclick: () => showTab(t.id) }),
      ),
    );
  }

  async function start() {
    buildNav();
    document.getElementById("cms-tab-body").replaceChildren(h("p", { class: "cms-loading", text: "Завантаження…" }));
    await load();
    Store.loaded = true;
    const saved = sessionStorage.getItem("dc_tab");
    showTab(TABS.some((t) => t.id === saved) ? saved : TABS[0].id);
  }

  // ═══════════════════ HISTORY, BACKUP ═══════════════════
  // Puts the given versions into the editor and saves them as drafts in one go (nothing goes live
  // until "Опублікувати"). values: { key: savedJsonValue }, schema of those values.
  async function loadAsDrafts(values, schema, what) {
    if (Store.readOnly) return alert("Редагування вимкнено: дані не завантажились. Оновіть сторінку.");
    const keys = Object.keys(values);
    const unsaved = keys.filter((k) => dirtyKeys().includes(k));
    if (unsaved.length && !confirm("Незбережені зміни в «" + unsaved.map((k) => DCContent.DOC_LABELS[k]).join("», «") + "» буде замінено. Продовжити?")) return;
    setBusy(true);
    try {
      for (const k of keys) {
        Store.work[k] = DCContent.mergeDoc(k, values[k], schema);
        const hook = DOC_HOOKS[k] && DOC_HOOKS[k].beforeSave;
        if (hook) hook(Store.work[k]);
        await saveDraft(k);
      }
      toast("✅ " + what + " збережено як чернетку. Перевірте й опублікуйте.");
    } catch (e) {
      console.error("loadAsDrafts", e);
      alert("Не вдалося зберегти чернетку: " + e.message);
    } finally {
      setBusy(false);
      refreshChrome();
    }
  }

  let historyCache = null;
  function renderHistory() {
    const sel = h(
      "select",
      { class: "ff-input cms-hist-filter", "aria-label": "Розділ" },
      h("option", { value: "", text: "Усі розділи" }),
      KEYS.map((k) => h("option", { value: k, text: DCContent.DOC_LABELS[k] })),
    );
    const list = h("div", { class: "cms-hist-list" });
    const refresh = h("button", { type: "button", class: "btn-add", text: "↻ Оновити", onclick: () => ((historyCache = null), draw()) });
    sel.addEventListener("change", () => draw());
    const who = (by) => (by ? " · " + by : "");

    async function draw() {
      list.replaceChildren(h("p", { class: "cms-loading", text: "Завантаження…" }));
      if (!historyCache) {
        try {
          // newest first; filtered here so no composite index is needed
          const snap = await histCol().orderBy("replacedAt", "desc").limit(300).get();
          historyCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        } catch (e) {
          list.replaceChildren(
            h("p", { class: "cms-hist-err", text: "Не вдалося завантажити історію: " + e.message + (e.code === "permission-denied" ? " (опублікуйте правила з firestore.rules)" : "") }),
          );
          return;
        }
      }
      const key = sel.value;
      const rows = historyCache.filter((r) => KEYS.includes(r.key) && (!key || r.key === key));
      // the live version as the top line, when one section is picked
      const current = key && Store.pub[key].updatedAt ? [key] : [];
      if (!rows.length && !current.length)
        return list.replaceChildren(h("p", { class: "cms-hist-empty", text: "Історія порожня: попередні версії з'являються тут після публікацій." }));
      list.replaceChildren(
        ...current.map((k) =>
          h(
            "div",
            { class: "cms-hist-row current" },
            h(
              "div",
              { class: "cms-hist-text" },
              h("div", { class: "cms-hist-title", text: DCContent.DOC_LABELS[k] }),
              h("div", { class: "cms-hist-meta", text: "Зараз на сайті · опубліковано " + fmtTime(Store.pub[k].updatedAt) + who(Store.pub[k].publishedBy) }),
            ),
          ),
        ),
        ...rows.map((r) => {
          let value = null;
          try {
            value = JSON.parse(r.json);
          } catch (e) {}
          const changes = value != null ? describeChanges(r.key, DCContent.mergeDoc(r.key, value, r.schema), JSON.parse(Store.pubMerged[r.key])) : [];
          return h(
            "div",
            { class: "cms-hist-row" },
            h(
              "div",
              { class: "cms-hist-text" },
              h("div", { class: "cms-hist-title", text: DCContent.DOC_LABELS[r.key] }),
              h(
                "div",
                { class: "cms-hist-meta" },
                "Версія від " + (fmtTime(ms(r.publishedAt)) || "до появи історії") + who(r.publishedBy) + "; замінена " + fmtTime(ms(r.replacedAt)) + who(r.replacedBy),
              ),
              h("div", { class: "cms-hist-diff", text: "Відрізняється від поточної: " + changes.join("; ") }),
            ),
            h("button", {
              type: "button",
              class: "btn-add",
              text: "Відновити як чернетку",
              disabled: value == null || Store.readOnly,
              onclick: () =>
                confirm("Відновити цю версію «" + DCContent.DOC_LABELS[r.key] + "» як чернетку? Сайт зміниться лише після публікації.") &&
                loadAsDrafts({ [r.key]: value }, r.schema, "«" + DCContent.DOC_LABELS[r.key] + "»").then(draw),
            }),
          );
        }),
      );
    }
    draw();
    return h("div", null, h("div", { class: "cms-hist-bar" }, sel, refresh), list);
  }

  // Backup file: { app, exportedAt, schema, docs: { key: value } } with the published content
  function exportJson() {
    const docs = {};
    KEYS.forEach((k) => (docs[k] = JSON.parse(Store.pubMerged[k])));
    // not published yet: the live gallery is still grm_photos — keep it in the backup
    const gp = docs.grooming_page;
    if (!Array.isArray(gp.gallery) && Store.legacyGallery) gp.gallery = Store.legacyGallery;
    const data = { app: "dog-care", exportedAt: new Date().toISOString(), schema: DCContent.SCHEMA, docs };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = h("a", { href: url, download: "dog-care-content-" + new Date().toISOString().slice(0, 10) + ".json" });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // First nested field whose type differs from the default's, as a path ("hero.title", "items[2].price"), or "".
  // Fields the defaults don't have (optional ones, the gallery) are not checked.
  function badField(saved, def, path) {
    const kind = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
    if (def == null) return "";
    // the editor stores a cleared number field as ""
    if (kind(def) === "number" && saved === "") return "";
    if (kind(saved) !== kind(def)) return path || "(весь розділ)";
    if (Array.isArray(def)) {
      for (let i = 0; i < saved.length; i++) {
        const el = saved[i];
        const at = path + "[" + i + "]";
        if (kind(def[0]) !== "object") {
          const bad = def.length ? badField(el, def[0], at) : "";
          if (bad) return bad;
          continue;
        }
        if (kind(el) !== "object") return at;
        for (const f of Object.keys(el)) {
          const tpl = def.find((d) => d && f in d);
          const bad = tpl ? badField(el[f], tpl[f], at + "." + f) : "";
          if (bad) return bad;
        }
      }
      return "";
    }
    if (kind(def) === "object") {
      for (const f of Object.keys(saved)) {
        const bad = badField(saved[f], def[f], path ? path + "." + f : f);
        if (bad) return bad;
      }
    }
    return "";
  }

  // → { docs, errors }: only known keys with the right shape are taken
  function validateImport(data) {
    const errors = [];
    const docs = {};
    const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
    if (!isObj(data) || !isObj(data.docs)) return { docs, errors: ["Це не файл резервної копії Dog Care (немає розділу docs)."] };
    if (data.schema != null && !(typeof data.schema === "number" && data.schema <= DCContent.SCHEMA))
      errors.push("Файл з новішої версії адмінки (schema " + data.schema + ") — оновіть сторінку.");
    Object.keys(data.docs).forEach((k) => {
      const v = data.docs[k];
      if (!KEYS.includes(k)) return errors.push("Невідомий розділ «" + k + "» — пропущено.");
      const kind = DCContent.DOCS[k].kind;
      const ok = kind === "list" || kind === "grooming" ? Array.isArray(v) && v.every(isObj) : isObj(v);
      if (!ok) return errors.push("«" + DCContent.DOC_LABELS[k] + "»: неправильна структура — пропущено.");
      const bad = badField(v, DCContent.defaults(k), "");
      if (bad) return errors.push("«" + DCContent.DOC_LABELS[k] + "»: хибний тип поля «" + bad + "» — розділ пропущено.");
      docs[k] = v;
    });
    return { docs, errors };
  }

  function renderBackup() {
    const file = h("input", { type: "file", accept: "application/json,.json", class: "hidden" });
    file.addEventListener("change", async () => {
      const f = file.files[0];
      file.value = "";
      if (!f) return;
      let data;
      try {
        data = JSON.parse(await f.text());
      } catch (e) {
        return alert("Не вдалося прочитати файл: " + e.message);
      }
      const { docs, errors } = validateImport(data);
      const schema = data.schema == null ? DCContent.SCHEMA : data.schema;
      if (!Object.keys(docs).length || errors.some((e) => e.startsWith("Файл з новішої")))
        return alert(errors.length ? errors.join("\n") : "У файлі немає розділів для імпорту.");
      // only sections that differ from what the editor holds now
      const keys = Object.keys(docs).filter((k) => json(DCContent.mergeDoc(k, docs[k], schema)) !== json(Store.work[k]));
      if (!keys.length) return alert("Вміст файлу збігається з поточним — імпортувати нічого." + (errors.length ? "\n\n" + errors.join("\n") : ""));
      const msg =
        "Імпортувати як чернетки:\n• " + keys.map((k) => DCContent.DOC_LABELS[k]).join("\n• ") +
        (errors.length ? "\n\nПопередження:\n" + errors.join("\n") : "") +
        "\n\nНа сайті нічого не зміниться до публікації.";
      if (confirm(msg)) loadAsDrafts(Object.fromEntries(keys.map((k) => [k, docs[k]])), schema, "Імпорт");
    });
    return h(
      "div",
      { class: "cms-backup" },
      h("p", { class: "cms-sec-desc", text: "Експорт зберігає опубліковану версію всіх розділів в один JSON-файл. Імпорт записує файл у чернетки — перевірте їх у перегляді й опублікуйте." }),
      h(
        "div",
        { class: "cms-hist-bar" },
        h("button", { type: "button", class: "btn-add", text: "⬇ Завантажити JSON", onclick: exportJson }),
        h("button", { type: "button", class: "btn-add", text: "⬆ Імпортувати JSON", disabled: Store.readOnly, onclick: () => file.click() }),
        file,
      ),
    );
  }

  // ═══════════════════ FIELD SETS ═══════════════════
  const uid = (p) => p + "_" + Date.now().toString(36);
  const thumb = (src) => (item) =>
    item[src] ? h("img", { class: "ff-thumb", src: item[src], alt: "" }) : h("span", { class: "ff-thumb ff-thumb-empty" });

  const PRICE_ROW = [
    { key: "service", label: "Послуга", half: true },
    { key: "price", type: "price", label: "Ціна", placeholder: "500 ₴", half: true },
    { key: "duration", label: "Тривалість / деталі", half: true },
    { key: "note", label: "Примітка під ціною", half: true },
  ];

  // «Послуга в заявці»: which option the lead modal preselects; options follow the live lead list
  const LEAD_SERVICE = {
    key: "leadService",
    type: "select",
    label: "Послуга у формі заявки",
    half: true,
    hint: "Список — у «Головна → Спливаюче вікно заявки».",
    options: () =>
      [{ value: "", label: "— перша у списку —" }].concat(
        ((Store.work.home && Store.work.home.lead && Store.work.home.lead.services) || []).filter(Boolean).map((s) => ({ value: s, label: s })),
      ),
  };

  const SERVICE_FIELDS = [
    { key: "tab", label: "Назва вкладки", half: true, required: "Вкажіть назву вкладки: без неї послуга буде порожньою вкладкою на сайті." },
    { key: "icon", label: "Іконка (емодзі)", half: true, placeholder: "🐾" },
    { key: "title", label: "Заголовок", required: "Вкажіть заголовок послуги." },
    { key: "desc", type: "textarea", label: "Опис" },
    { key: "features", type: "list", label: "Пункти списку", addLabel: "Додати пункт" },
    { key: "price", type: "number", label: "Ціна «від»", half: true },
    { key: "unit", label: "Одиниця", half: true, placeholder: "₴ / година" },
    { key: "src", type: "image", label: "Фото", aspect: "4 / 3" },
    LEAD_SERVICE,
  ];

  const TRAINER_FIELDS = [
    { key: "name", label: "Ім'я", half: true },
    { key: "role", label: "Роль", half: true },
    { key: "desc", type: "textarea", label: "Короткий опис на картці" },
    { key: "src", type: "image", label: "Фото", aspect: "3 / 4", maxSize: 1000 },
  ];
  // Shown in a collapsed block: the fields live on the trainer itself, the site doesn't show them
  const TRAINER_HIDDEN = [
    { key: "badge", label: "Бейдж", half: true },
    { key: "spec", label: "Спеціалізація", half: true },
    { key: "bio", type: "textarea", label: "Біографія", rows: 4 },
    { key: "education", type: "list", label: "Освіта і досвід" },
    { key: "skills", type: "list", label: "Навички" },
    { key: "favorite", label: "Улюблена порода", half: true },
    { key: "quote", label: "Цитата", half: true },
    { key: "languages", type: "list", label: "Мови" },
    {
      key: "stats",
      type: "group",
      label: "Статистика",
      fields: [
        { key: "years", type: "number", label: "Років досвіду", half: true },
        { key: "dogs", type: "number", label: "Собак", half: true },
        { key: "satisf", label: "Задоволених", half: true },
      ],
    },
  ];

  // A "group" without its own sub-object: renders fields on the parent object
  function inlineGroup(label, hint, fields) {
    return { type: "inline", label, hint, fields };
  }

  const PRICING_FIELDS = [
    { key: "label", label: "Назва групи" },
    { key: "iconKey", type: "icon", label: "Іконка", icons: DCContent.ICONS },
    { key: "desc", type: "textarea", label: "Опис" },
    { key: "includes", type: "list", label: "Що входить", addLabel: "Додати пункт" },
    {
      key: "rows",
      type: "repeater",
      label: "Ціни",
      itemLabel: "Рядок",
      addLabel: "Додати рядок",
      summary: (r) => [r.service, r.price].filter(Boolean).join(" — "),
      newItem: () => ({ service: "", duration: "", price: "" }),
      fields: PRICE_ROW,
      when: (g) => !g.weightTabs,
    },
    {
      key: "weightTabs",
      type: "repeater",
      label: "Вагові категорії",
      itemLabel: "Категорія",
      addLabel: "Додати категорію",
      summary: (w) => w.label,
      newItem: () => ({ label: "", rows: [] }),
      when: (g) => !!g.weightTabs,
      fields: [
        { key: "label", label: "Назва категорії", placeholder: "до 10 кг" },
        {
          key: "rows",
          type: "repeater",
          label: "Ціни",
          itemLabel: "Рядок",
          addLabel: "Додати рядок",
          summary: (r) => [r.service, r.price].filter(Boolean).join(" — "),
          newItem: () => ({ service: "", price: "" }),
          fields: [
            { key: "service", label: "Послуга", half: true },
            { key: "price", type: "price", label: "Ціна", half: true },
          ],
        },
      ],
    },
    { key: "footnote", type: "textarea", label: "Примітка внизу картки", rows: 2 },
    LEAD_SERVICE,
  ];

  const FOOTER_LINK = [
    { key: "label", label: "Текст", half: true },
    { key: "href", type: "url", label: "Посилання", half: true, placeholder: "#services або https://…", hint: "#services, #team, #pricing, #contact — секції головної; grooming.html — грумінг." },
  ];

  const GRM_FOOTER_LINK = [
    { key: "label", label: "Текст", half: true },
    { key: "href", type: "url", label: "Посилання", half: true, placeholder: "#послуги або https://…", hint: "#послуги, #процес, #галерея, #faq, #контакти — секції грумінгу; index.html — головна." },
  ];

  const GRM_ROW = [
    { key: "name", label: "Порода / послуга", half: true },
    { key: "price", type: "price", label: "Ціна", half: true, placeholder: "800 ₴" },
  ];
  const GROOMING_FIELDS = [
    { key: "label", label: "Назва категорії" },
    { key: "desc", type: "textarea", label: "Опис", rows: 2 },
    { key: "includes", type: "list", label: "Що входить", addLabel: "Додати пункт" },
    {
      key: "groups",
      type: "repeater",
      label: "Підгрупи цін (з заголовком)",
      itemLabel: "Підгрупа",
      addLabel: "Додати підгрупу",
      summary: (g) => g.title,
      newItem: () => ({ title: "", note: "", rows: [] }),
      fields: [
        { key: "title", label: "Заголовок", half: true },
        { key: "note", label: "Примітка", half: true },
        {
          key: "rows",
          type: "repeater",
          label: "Ціни",
          itemLabel: "Рядок",
          addLabel: "Додати рядок",
          summary: (r) => [r.name, r.price].filter(Boolean).join(" — "),
          newItem: () => ({ name: "", price: "" }),
          fields: GRM_ROW,
        },
      ],
    },
    {
      key: "rows",
      type: "repeater",
      label: "Ціни",
      hint: "Якщо є підгрупи, ці рядки показуються окремим блоком «Окремі послуги».",
      itemLabel: "Рядок",
      addLabel: "Додати рядок",
      summary: (r) => [r.name, r.price].filter(Boolean).join(" — "),
      newItem: () => ({ name: "", price: "" }),
      fields: GRM_ROW,
    },
    { key: "note", type: "textarea", label: "Примітка внизу картки", rows: 2 },
  ];

  // ═══════════════════ TABS CONFIG ═══════════════════
  const TABS = [
    {
      id: "home",
      label: "🏠 Головна",
      title: "Головна сторінка",
      desc: "Тексти, фото й кнопки секцій index.html. Послуги, команда і ціни — в окремих вкладках.",
      page: "index.html",
      sections: [
        {
          id: "hero",
          title: "Hero: перший екран",
          doc: "home",
          path: "hero",
          preview: "index.html?preview=1",
          fields: [
            { key: "title", type: "title", label: "Заголовок" },
            { key: "subtitle", type: "textarea", label: "Підзаголовок", rows: 3 },
            { key: "ctaPrimary", label: "Головна кнопка", half: true, hint: "Веде до форми заявки." },
            { key: "ctaSecondary", label: "Друга кнопка", half: true, hint: "Прокручує до послуг." },
            {
              key: "stats",
              type: "repeater",
              label: "Статистика",
              max: 4,
              itemLabel: "Показник",
              addLabel: "Додати показник",
              summary: (s) => [s.num, s.label].filter(Boolean).join(" "),
              newItem: () => ({ num: "", label: "" }),
              fields: [
                { key: "num", label: "Число", half: true, placeholder: "300+" },
                { key: "label", label: "Підпис", half: true },
              ],
            },
          ],
        },
        {
          id: "about",
          title: "Про школу",
          doc: "home",
          path: "about",
          preview: "index.html?preview=1#about",
          fields: [
            { key: "eyebrow", label: "Надзаголовок", half: true },
            { key: "title", type: "title", label: "Заголовок" },
            { key: "lead", type: "textarea", label: "Текст", rows: 3 },
            {
              key: "bullets",
              type: "repeater",
              label: "Переваги",
              hint: "Іконки чергуються: серце, лапка.",
              max: 4,
              itemLabel: "Перевага",
              addLabel: "Додати перевагу",
              summary: (b) => b.title,
              newItem: () => ({ title: "", sub: "" }),
              fields: [
                { key: "title", label: "Заголовок", half: true },
                { key: "sub", label: "Підпис", half: true },
              ],
            },
            { key: "img", type: "image", label: "Фото", aspect: "1 / 1", transparent: true, hint: "Найкраще PNG з прозорим фоном." },
            { key: "imgAlt", label: "Опис фото (alt)", hint: "Для пошуковиків і екранних читалок." },
          ],
        },
        {
          id: "heads",
          title: "Заголовки секцій «Послуги», «Команда», «Прайс»",
          desc: "Самі послуги, люди й ціни — у своїх вкладках",
          doc: "home",
          preview: "index.html?preview=1#services",
          fields: [
            {
              key: "services",
              type: "group",
              label: "Послуги",
              fields: [
                { key: "eyebrow", label: "Надзаголовок", half: true },
                { key: "cta", label: "Кнопка під послугою", half: true },
                { key: "title", type: "title", label: "Заголовок" },
                { key: "subtitle", type: "textarea", label: "Підзаголовок", rows: 2 },
              ],
            },
            {
              key: "team",
              type: "group",
              label: "Команда",
              fields: [
                { key: "eyebrow", label: "Надзаголовок", half: true },
                { key: "title", type: "title", label: "Заголовок" },
                { key: "subtitle", type: "textarea", label: "Підзаголовок", rows: 2 },
              ],
            },
            {
              key: "pricing",
              type: "group",
              label: "Прайс",
              fields: [
                { key: "badge", label: "Бейдж", half: true },
                { key: "cta", label: "Кнопка на картці", half: true },
                { key: "title", type: "title", label: "Заголовок" },
                { key: "desc", type: "textarea", label: "Опис", rows: 2 },
              ],
            },
          ],
        },
        {
          id: "process",
          title: "Як ми працюємо",
          doc: "home",
          path: "process",
          preview: "index.html?preview=1#process",
          fields: [
            { key: "eyebrow", label: "Надзаголовок", half: true },
            { key: "title", type: "title", label: "Заголовок" },
            {
              key: "steps",
              type: "repeater",
              label: "Кроки",
              hint: "Нумерація «Крок 01…» ставиться автоматично. Макет розрахований на 6 кроків навколо фото.",
              max: 6,
              itemLabel: "Крок",
              addLabel: "Додати крок",
              summary: (s) => [s.icon, s.title].filter(Boolean).join(" "),
              newItem: () => ({ icon: "🐾", title: "" }),
              fields: [
                { key: "icon", label: "Іконка (емодзі)", half: true },
                { key: "title", label: "Назва", half: true },
              ],
            },
            { key: "img", type: "image", label: "Фото в центрі", aspect: "1 / 1", transparent: true, hint: "Найкраще PNG з прозорим фоном." },
          ],
        },
        {
          id: "kinolog",
          title: "Кінолог на виїзд",
          doc: "home",
          path: "kinolog",
          preview: "index.html?preview=1#kinolog",
          fields: [
            { key: "eyebrow", label: "Надзаголовок", half: true },
            { key: "title", type: "title", label: "Заголовок" },
            { key: "desc", type: "textarea", label: "Опис", rows: 3 },
            { key: "features", type: "list", label: "Пункти списку", addLabel: "Додати пункт" },
            { key: "priceFrom", label: "Перед ціною", half: true, placeholder: "від" },
            { key: "price", type: "price", label: "Ціна", half: true, placeholder: "~900" },
            { key: "unit", label: "Одиниця", half: true, placeholder: "₴ / година" },
            { key: "cta", label: "Кнопка", half: true },
            { key: "leadService", label: "Послуга у формі заявки", hint: "Яка послуга буде вибрана, коли натиснуть кнопку." },
            { key: "img", type: "image", label: "Фото", aspect: "4 / 5" },
            { key: "imgAlt", label: "Опис фото (alt)" },
            {
              key: "facts",
              type: "repeater",
              label: "Факти під фото",
              max: 3,
              itemLabel: "Факт",
              addLabel: "Додати факт",
              summary: (s) => [s.num, s.label].filter(Boolean).join(" "),
              newItem: () => ({ num: "", label: "" }),
              fields: [
                { key: "num", label: "Число", half: true },
                { key: "label", label: "Підпис", half: true },
              ],
            },
          ],
        },
        {
          id: "marquee",
          title: "Бігучий рядок",
          doc: "home",
          path: "marquee",
          preview: "index.html?preview=1#kinolog",
          fields: [
            { key: "enabled", type: "checkbox", label: "Показувати бігучий рядок" },
            { key: "items", type: "list", label: "Слова", addLabel: "Додати слово" },
          ],
        },
        {
          id: "testimonials",
          title: "Відгуки і відео",
          doc: "home",
          path: "testimonials",
          preview: "index.html?preview=1#testimonials",
          fields: [
            { key: "eyebrow", label: "Надзаголовок", half: true },
            { key: "title", type: "title", label: "Заголовок" },
            {
              key: "items",
              type: "repeater",
              label: "Відгуки",
              itemLabel: "Відгук",
              addLabel: "Додати відгук",
              summary: (t) => [t.name, t.pet].filter(Boolean).join(" "),
              newItem: () => ({ quote: "", name: "", pet: "", initials: "" }),
              fields: [
                { key: "quote", type: "textarea", label: "Текст відгуку", rows: 3, hint: "Без лапок — «…» додаються автоматично." },
                { key: "name", label: "Ім'я", half: true },
                { key: "pet", label: "Про тварину", half: true, placeholder: "та Рекс (3 р., лабрадор)" },
                { key: "initials", label: "Ініціали на аватарці", half: true, placeholder: "ІР", hint: "Порожньо — з імені автоматично." },
              ],
            },
            { key: "videosTitle", label: "Заголовок блоку відео" },
            {
              key: "videos",
              type: "repeater",
              label: "Відео YouTube",
              hint: "Якщо відео немає, блок не показується.",
              itemLabel: "Відео",
              addLabel: "Додати відео",
              summary: (v) => v.title || v.id,
              thumb: (v) => {
                const id = DCContent.youtubeId(v.id);
                return id ? h("img", { class: "ff-thumb", src: "https://img.youtube.com/vi/" + id + "/default.jpg", alt: "" }) : h("span", { class: "ff-thumb ff-thumb-empty" });
              },
              newItem: () => ({ id: "", title: "" }),
              fields: [
                { key: "id", label: "Посилання або ID відео", placeholder: "https://youtu.be/…", hint: "Вставте посилання з YouTube — збережеться лише ID." },
                { key: "title", label: "Назва" },
              ],
            },
          ],
        },
        {
          id: "contact",
          title: "Форма «Запишіть свого хвостика»",
          desc: "Телефон, email, адреса й години — у вкладці «Контакти»",
          doc: "home",
          path: "contact",
          preview: "index.html?preview=1#contact",
          fields: [
            { key: "title", type: "title", label: "Заголовок" },
            { key: "text", type: "textarea", label: "Текст", rows: 2 },
            { key: "services", type: "list", label: "Варіанти «Що цікавить»", addLabel: "Додати варіант", hint: "Перший вибраний за замовчуванням." },
            { key: "submit", label: "Кнопка відправки", half: true },
            { key: "successTitle", label: "Заголовок після відправки", half: true },
            { key: "successText", type: "textarea", label: "Текст після відправки", rows: 2, hint: "{name} — ім'я, {phone} — телефон із заявки." },
          ],
        },
        {
          id: "lead",
          title: "Спливаюче вікно заявки",
          desc: "Відкривається кнопками «Записатися» на картках послуг і цін",
          doc: "home",
          path: "lead",
          preview: "index.html?preview=1",
          fields: [
            { key: "title", label: "Заголовок", half: true },
            { key: "submit", label: "Кнопка відправки", half: true },
            { key: "text", type: "textarea", label: "Текст", rows: 2 },
            { key: "services", type: "list", label: "Варіанти «Що цікавить»", addLabel: "Додати варіант", hint: "Кнопки на картках вибирають варіант за назвою — якщо перейменуєте тут, оновіть і там." },
            { key: "successTitle", label: "Заголовок після відправки", half: true },
            { key: "successText", type: "textarea", label: "Текст після відправки", rows: 2, hint: "{name} — ім'я, {phone} — телефон із заявки." },
          ],
        },
        {
          id: "nav",
          title: "Меню",
          doc: "home",
          path: "nav",
          preview: "index.html?preview=1",
          fields: [
            { type: "info", text: "Порожня назва ховає пункт меню." },
            { key: "services", label: "Послуги", half: true },
            { key: "grooming", label: "Грумінг", half: true },
            { key: "team", label: "Команда", half: true },
            { key: "pricing", label: "Ціни", half: true },
            { key: "contact", label: "Контакти", half: true },
            { key: "cta", label: "Кнопка в меню", half: true },
          ],
        },
        {
          id: "seo",
          title: "SEO і превʼю посилань",
          desc: "Назва вкладки браузера, опис для пошуковиків, картинка для соцмереж",
          doc: "home",
          path: "seo",
          preview: "index.html?preview=1",
          fields: [
            { type: "info", text: "Google бачить ці поля після публікації. Превʼю посилань у Telegram / Facebook бере статичні значення з HTML-коду сторінки — щоб змінити їх там, потрібна правка коду." },
            { key: "title", label: "Заголовок сторінки", hint: "До ~60 символів." },
            { key: "description", type: "textarea", label: "Опис", rows: 3, hint: "До ~160 символів." },
            { key: "ogImage", type: "image", label: "Картинка для соцмереж", aspect: "1.91 / 1", maxSize: 1200, hint: "1200×630 px." },
          ],
        },
        {
          id: "footer",
          title: "Футер",
          desc: "Контакти й соцмережі — у вкладці «Контакти»",
          doc: "home",
          path: "footer",
          preview: "index.html?preview=1#contact",
          fields: [
            { key: "desc", type: "textarea", label: "Опис під логотипом", rows: 2 },
            {
              key: "cols",
              type: "repeater",
              label: "Колонки посилань",
              max: 3,
              itemLabel: "Колонка",
              addLabel: "Додати колонку",
              summary: (c) => c.title,
              newItem: () => ({ title: "", links: [] }),
              fields: [
                { key: "title", label: "Заголовок колонки" },
                {
                  key: "links",
                  type: "repeater",
                  label: "Посилання",
                  itemLabel: "Посилання",
                  addLabel: "Додати посилання",
                  summary: (l) => l.label,
                  newItem: () => ({ label: "", href: "#" }),
                  fields: FOOTER_LINK,
                },
              ],
            },
            { key: "contactsTitle", label: "Заголовок колонки контактів", half: true },
            { key: "copyright", label: "Копірайт", half: true },
            {
              key: "legal",
              type: "repeater",
              label: "Посилання внизу",
              itemLabel: "Посилання",
              addLabel: "Додати посилання",
              summary: (l) => l.label,
              newItem: () => ({ label: "", href: "#" }),
              fields: FOOTER_LINK,
            },
          ],
        },
      ],
    },
    {
      id: "services",
      label: "🦴 Послуги",
      title: "Послуги",
      desc: "Вкладки секції «Що ми робимо» на головній",
      page: "index.html",
      sections: [
        {
          title: "Послуги",
          doc: "services",
          root: true,
          preview: "index.html?preview=1#services",
          fields: [
            {
              key: "services",
              type: "repeater",
              itemLabel: "Послуга",
              addLabel: "Додати послугу",
              summary: (s) => [s.icon, s.tab || s.title].filter(Boolean).join(" "),
              newItem: () => ({ id: uid("svc"), icon: "🐾", tab: "", title: "", desc: "", features: [], price: "", unit: "₴", photo: "", src: "", leadService: "" }),
              onDuplicate: (c) => (c.id = uid("svc")),
              fields: SERVICE_FIELDS,
            },
          ],
        },
      ],
    },
    {
      id: "team",
      label: "👥 Команда",
      title: "Команда",
      desc: "Картки секції «Команда» на головній, у порядку відображення",
      page: "index.html",
      sections: [
        {
          title: "Команда",
          doc: "trainers",
          root: true,
          preview: "index.html?preview=1#team",
          fields: [
            {
              key: "trainers",
              type: "repeater",
              itemLabel: "Людина",
              addLabel: "Додати члена команди",
              summary: (t) => [t.name, t.role].filter(Boolean).join(" — "),
              thumb: thumb("src"),
              newItem: () => ({ name: "", role: "", desc: "", src: "", photo: "" }),
              onDuplicate: (c) => (c.name = c.name + " (копія)"),
              fields: TRAINER_FIELDS.concat([
                inlineGroup(
                  "Не відображається на сайті",
                  "Ці поля показував попап тренера, який прибрали під час редизайну команди. Дані збережено, але на сайті їх зараз не видно.",
                  TRAINER_HIDDEN,
                ),
              ]),
            },
          ],
        },
      ],
    },
    {
      id: "pricing",
      label: "💰 Ціни",
      title: "Ціни",
      desc: "Картки секції «Прайс» на головній",
      page: "index.html",
      sections: [
        {
          title: "Групи цін",
          doc: "pricing",
          root: true,
          preview: "index.html?preview=1#pricing",
          fields: [
            {
              key: "pricing",
              type: "repeater",
              itemLabel: "Група",
              addLabel: "Додати групу",
              summary: (g) => g.label,
              newItem: () => ({ id: uid("grp"), iconKey: "paw", label: "", desc: "", includes: [], rows: [], leadService: "" }),
              onDuplicate: (c) => (c.id = uid("grp")),
              fields: PRICING_FIELDS,
            },
          ],
        },
      ],
    },
    {
      id: "grooming",
      label: "✂️ Грумінг",
      title: "Сторінка грумінгу",
      desc: "Тексти, фото, ціни й галерея grooming.html",
      page: "grooming.html",
      sections: [
        {
          id: "hero",
          title: "Hero: заголовок і кнопки",
          doc: "grooming_page",
          path: "hero",
          preview: "grooming.html?preview=1",
          fields: [
            { key: "title", type: "title", label: "Заголовок" },
            { key: "ctaPrimary", label: "Головна кнопка", half: true, hint: "Відкриває форму запису." },
            { key: "ctaSecondary", label: "Друга кнопка", half: true, hint: "Веде до прайсу." },
          ],
        },
        {
          id: "hero-meta",
          title: "Hero: підзаголовок і статистика",
          doc: "grooming_meta",
          preview: "grooming.html?preview=1",
          fields: [
            { key: "subtitle", type: "textarea", label: "Підзаголовок", rows: 2 },
            {
              key: "stats",
              type: "repeater",
              label: "Статистика",
              max: 3,
              itemLabel: "Показник",
              summary: (s) => [s.num, s.label].filter(Boolean).join(" "),
              newItem: () => ({ num: "", label: "" }),
              fields: [
                { key: "num", label: "Число", half: true, placeholder: "500+" },
                { key: "label", label: "Підпис", half: true },
              ],
            },
          ],
        },
        {
          id: "bento",
          title: "Чому Dog Care (картки з фото «до / після»)",
          doc: "grooming_page",
          path: "bento",
          preview: "grooming.html?preview=1",
          fields: [
            { key: "eyebrow", label: "Надзаголовок", half: true },
            { key: "title", type: "title", label: "Заголовок" },
            { key: "breedsTitle", label: "Підпис великої картки", half: true },
            { key: "breedsImg", type: "image", label: "Фото великої картки", aspect: "3 / 4" },
            { key: "beforeImg", type: "image", label: "Фото «до»", aspect: "4 / 3", hint: "Фото «до» і «після» мають бути однакового розміру й кадру — повзунок накладає їх одне на одне." },
            { key: "beforeLabel", label: "Мітка «до»", half: true },
            { key: "beforeAlt", label: "Опис фото «до» (alt)", half: true },
            { key: "afterImg", type: "image", label: "Фото «після»", aspect: "4 / 3" },
            { key: "afterLabel", label: "Мітка «після»", half: true },
            { key: "afterAlt", label: "Опис фото «після» (alt)", half: true },
            {
              key: "stats",
              type: "repeater",
              label: "Статистика",
              max: 3,
              itemLabel: "Показник",
              summary: (s) => [s.num, s.label].filter(Boolean).join(" "),
              newItem: () => ({ num: "", label: "" }),
              fields: [
                { key: "num", label: "Число", half: true },
                { key: "label", label: "Підпис", half: true },
              ],
            },
            { key: "points", type: "list", label: "Пункти з галочками", max: 6, addLabel: "Додати пункт" },
          ],
        },
        {
          id: "rules",
          title: "Правила перед візитом",
          doc: "grooming_page",
          path: "rules",
          preview: "grooming.html?preview=1",
          fields: [
            { key: "title", label: "Заголовок" },
            { key: "subtitle", label: "Підзаголовок" },
            { key: "items", type: "list", label: "Правила", addLabel: "Додати правило", multiline: true, rows: 2 },
            { key: "cancelTitle", label: "Заголовок блоку скасування" },
            {
              key: "cancel",
              type: "repeater",
              label: "Умови скасування",
              max: 4,
              itemLabel: "Умова",
              addLabel: "Додати умову",
              summary: (r) => [r.when, r.what].filter(Boolean).join(" — "),
              newItem: () => ({ when: "", what: "" }),
              fields: [
                { key: "when", label: "Коли", half: true, placeholder: "За 24+ год" },
                { key: "what", label: "Що", half: true, placeholder: "Безкоштовне скасування" },
              ],
            },
            { key: "warning", label: "Попередження", hint: "Порожньо — не показується." },
            { key: "footer", label: "Підпис внизу" },
          ],
        },
        {
          id: "pricing-head",
          title: "Прайс: заголовок секції",
          doc: "grooming_page",
          path: "pricing",
          preview: "grooming.html?preview=1#послуги",
          fields: [
            { key: "badge", label: "Бейдж", half: true },
            { key: "title", type: "title", label: "Заголовок" },
            { key: "desc", type: "textarea", label: "Опис", rows: 2 },
          ],
        },
        {
          id: "prices",
          title: "Прайс: категорії",
          doc: "grooming",
          root: true,
          preview: "grooming.html?preview=1#послуги",
          fields: [
            {
              key: "grooming",
              type: "repeater",
              itemLabel: "Категорія",
              addLabel: "Додати категорію",
              summary: (c) => c.label,
              newItem: () => ({ id: uid("grm"), iconKey: "full", label: "", desc: "", note: "", includes: [], rows: [] }),
              onDuplicate: (c) => (c.id = uid("grm")),
              fields: [{ key: "iconKey", type: "icon", label: "Іконка", icons: DCContent.GROOMING_ICONS, defaultFrom: "id" }].concat(GROOMING_FIELDS),
            },
          ],
        },
        {
          id: "gallery",
          title: "Галерея фото",
          desc: "Фото, порядок і підписи публікуються разом з рештою сторінки",
          doc: "grooming_page",
          preview: "grooming.html?preview=1#галерея",
          fields: [
            {
              key: "galleryHead",
              type: "group",
              label: "Заголовок",
              fields: [
                { key: "eyebrow", label: "Надзаголовок", half: true },
                { key: "title", type: "title", label: "Заголовок" },
              ],
            },
            {
              type: "info",
              text: "Не вдалося прочитати поточні фото галереї, тому редагування списку вимкнено, щоб не втратити їх. Оновіть сторінку.",
              when: (o) => !Array.isArray(o.gallery),
            },
            {
              key: "gallery",
              type: "repeater",
              label: "Фото",
              hint: "Показуються перші 10. Якщо фото немає, на сайті стоять стандартні.",
              max: 10,
              itemLabel: "Фото",
              addLabel: "Додати фото",
              summary: (p) => p.alt,
              thumb: thumb("url"),
              newItem: () => ({ url: "", alt: "" }),
              fields: [
                { key: "url", type: "image", label: "Фото", aspect: "1 / 1", maxSize: 1200 },
                { key: "alt", label: "Опис фото (alt)", placeholder: "Пудель після стрижки" },
              ],
              when: (o) => Array.isArray(o.gallery),
            },
          ],
        },
        {
          id: "process",
          title: "Як проходить сеанс",
          doc: "grooming_page",
          path: "process",
          preview: "grooming.html?preview=1#процес",
          fields: [
            { key: "eyebrow", label: "Надзаголовок", half: true },
            { key: "title", type: "title", label: "Заголовок" },
            {
              key: "steps",
              type: "repeater",
              label: "Кроки",
              hint: "Рівно 5 кроків: маршрут на сторінці розрахований на 5 карток.",
              min: 5,
              max: 5,
              noDuplicate: true,
              itemLabel: "Крок",
              summary: (s, i) => String(i + 1).padStart(2, "0") + " " + (s.title || ""),
              newItem: () => ({ title: "", text: "" }),
              fields: [
                { key: "title", label: "Назва" },
                { key: "text", type: "textarea", label: "Опис", rows: 3 },
              ],
            },
          ],
        },
        {
          id: "groomer",
          title: "Грумер",
          doc: "grooming_page",
          path: "groomer",
          preview: "grooming.html?preview=1#grumer",
          fields: [
            { key: "eyebrow", label: "Надзаголовок", half: true },
            { key: "badge", label: "Бейдж на фото", half: true },
            { key: "title", type: "title", label: "Заголовок" },
            { key: "paragraphs", type: "list", label: "Абзаци", addLabel: "Додати абзац", multiline: true, rows: 4, hint: "*слово* — виділення, **слово** — жирний." },
            { key: "photo", type: "image", label: "Фото", aspect: "3 / 4", maxSize: 1000 },
            { key: "photoAlt", label: "Опис фото (alt)" },
          ],
        },
        {
          id: "faq",
          title: "Часті запитання",
          doc: "grooming_page",
          path: "faq",
          preview: "grooming.html?preview=1#faq",
          fields: [
            { key: "eyebrow", label: "Надзаголовок", half: true },
            { key: "title", type: "title", label: "Заголовок" },
            {
              key: "items",
              type: "repeater",
              label: "Запитання",
              itemLabel: "Запитання",
              addLabel: "Додати запитання",
              summary: (q) => q.q,
              newItem: () => ({ q: "", a: "" }),
              fields: [
                { key: "q", label: "Запитання" },
                { key: "a", type: "textarea", label: "Відповідь", rows: 4 },
              ],
            },
          ],
        },
        {
          id: "cta",
          title: "Заклик на фото над футером",
          desc: "Телефони, Instagram і адреса — у вкладці «Контакти»",
          doc: "grooming_page",
          path: "cta",
          preview: "grooming.html?preview=1#контакти",
          fields: [
            { key: "title", type: "title", label: "Заголовок" },
            { key: "button", label: "Кнопка запису", half: true },
            { key: "instagramButton", label: "Кнопка Instagram", half: true },
          ],
        },
        {
          id: "footer",
          title: "Футер",
          doc: "grooming_page",
          path: "footer",
          preview: "grooming.html?preview=1#контакти",
          fields: [
            { key: "desc", type: "textarea", label: "Опис під логотипом", rows: 2 },
            {
              key: "cols",
              type: "repeater",
              label: "Колонки посилань",
              max: 2,
              itemLabel: "Колонка",
              addLabel: "Додати колонку",
              summary: (c) => c.title,
              newItem: () => ({ title: "", links: [] }),
              fields: [
                { key: "title", label: "Заголовок колонки" },
                {
                  key: "links",
                  type: "repeater",
                  label: "Посилання",
                  itemLabel: "Посилання",
                  addLabel: "Додати посилання",
                  summary: (l) => l.label,
                  newItem: () => ({ label: "", href: "#послуги" }),
                  fields: GRM_FOOTER_LINK,
                },
              ],
            },
            { key: "contactsTitle", label: "Заголовок колонки контактів", half: true },
            { key: "copyright", label: "Копірайт", half: true },
            {
              key: "legal",
              type: "repeater",
              label: "Посилання внизу",
              itemLabel: "Посилання",
              addLabel: "Додати посилання",
              summary: (l) => l.label,
              newItem: () => ({ label: "", href: "#" }),
              fields: GRM_FOOTER_LINK,
            },
          ],
        },
        {
          id: "seo",
          title: "SEO і превʼю посилань",
          desc: "Назва вкладки браузера, опис для пошуковиків, картинка для соцмереж",
          doc: "grooming_page",
          path: "seo",
          preview: "grooming.html?preview=1",
          fields: [
            { type: "info", text: "Google бачить ці поля після публікації. Превʼю посилань у Telegram / Facebook бере статичні значення з HTML-коду сторінки — щоб змінити їх там, потрібна правка коду." },
            { key: "title", label: "Заголовок сторінки", hint: "До ~60 символів." },
            { key: "description", type: "textarea", label: "Опис", rows: 3, hint: "До ~160 символів." },
            { key: "ogImage", type: "image", label: "Картинка для соцмереж", aspect: "1.91 / 1", maxSize: 1200, hint: "1200×630 px." },
          ],
        },
        {
          id: "booking",
          title: "Форма запису на грумінг",
          doc: "grooming_page",
          path: "booking",
          preview: "grooming.html?preview=1",
          fields: [
            { key: "title", label: "Заголовок", half: true },
            { key: "submit", label: "Кнопка відправки", half: true },
            { key: "subtitle", label: "Підзаголовок" },
            { key: "services", type: "list", label: "Послуги у списку", addLabel: "Додати послугу" },
            { key: "successTitle", label: "Заголовок після відправки", half: true },
            { key: "successText", label: "Текст після відправки", half: true },
          ],
        },
      ],
    },
    {
      id: "contacts",
      label: "📞 Контакти",
      title: "Контакти і соцмережі",
      desc: "Одні дані для обох сторінок: форма заявки й футер головної, CTA і футер грумінгу",
      page: "index.html",
      sections: [
        {
          id: "address",
          title: "Адреса і email",
          doc: "contacts",
          preview: "index.html?preview=1#contact",
          fields: [
            { key: "address", label: "Адреса", half: true, placeholder: "вул. Молодіжна 40" },
            { key: "city", label: "Місто", half: true },
            { key: "country", label: "Країна", half: true, hint: "У футері головної: «Місто, Країна»." },
            { key: "email", type: "email", label: "Email", half: true },
            { key: "mapUrl", type: "url", label: "Посилання на мапу", hint: "Необов'язково. Якщо порожнє, посилання на Google Maps складається з адреси й міста." },
          ],
        },
        {
          id: "school",
          title: "Школа (головна сторінка)",
          doc: "contacts",
          path: "school",
          preview: "index.html?preview=1#contact",
          fields: [
            { key: "phone", type: "phone", label: "Телефон", half: true, placeholder: "+380 (66) 130 8884" },
            { key: "hours", label: "Години роботи", half: true, placeholder: "Пн–Нд · 8:00 — 21:00" },
          ],
        },
        {
          id: "grooming",
          title: "Грумінг (сторінка грумінгу)",
          doc: "contacts",
          path: "grooming",
          preview: "grooming.html?preview=1#контакти",
          fields: [
            { key: "phones", type: "list", label: "Телефони", max: 2, addLabel: "Додати телефон", placeholder: "+380 66 723 51 02" },
            { key: "instagram", label: "Instagram грумінгу", placeholder: "dog_care_grooming_if", hint: "Ім'я акаунта без @ (або повне посилання)." },
          ],
        },
        {
          id: "socials",
          title: "Соцмережі",
          desc: "Іконки у футері головної; Viber і Telegram — також у футері грумінгу",
          doc: "socials",
          preview: "index.html?preview=1#contact",
          fields: [
            { key: "instagram", type: "url", label: "Instagram школи", placeholder: "https://instagram.com/…" },
            { key: "youtube", type: "url", label: "YouTube", placeholder: "https://youtube.com/@…" },
            { key: "tiktok", type: "url", label: "TikTok", placeholder: "https://tiktok.com/@…" },
            { key: "telegram", type: "url", label: "Telegram", placeholder: "https://t.me/… або @username" },
            { key: "viber", type: "phone", label: "Viber (номер)", placeholder: "+380989013988", hint: "Формат: +380XXXXXXXXX" },
          ],
        },
      ],
    },
    {
      id: "history",
      label: "🕘 Історія",
      title: "Історія і резервні копії",
      desc: "Попередні опубліковані версії і файл з усім контентом",
      sections: [
        { id: "history", title: "Історія публікацій", desc: "Кожна публікація зберігає попередню версію розділу", custom: renderHistory },
        { id: "backup", title: "Резервна копія (JSON)", custom: renderBackup },
      ],
    },
    { id: "admins", label: "🔐 Адміни" },
  ];

  // Per-doc behaviour: normalisation before saving, names for the publish dialog, preview page
  const DOC_HOOKS = {
    services: { page: "index.html", itemName: (s) => s.tab || s.title || "послуга" },
    trainers: { page: "index.html", itemName: (t) => t.name || "без імені" },
    pricing: { page: "index.html", itemName: (g) => g.label || "група" },
    grooming: { page: "grooming.html", itemName: (c) => c.label || "категорія" },
    grooming_meta: { page: "grooming.html", sectionLabels: { subtitle: "підзаголовок", stats: "статистика" } },
    socials: {
      page: "index.html",
      beforeSave: (s) => {
        if (s.viber) s.viber = s.viber.replace(/\s/g, "");
        const tg = (s.telegram || "").trim();
        if (tg && !/^https?:/i.test(tg)) s.telegram = "https://t.me/" + tg.replace(/^@/, "");
      },
    },
    contacts: {
      page: "index.html",
      sectionLabels: { address: "адреса", city: "місто", country: "країна", email: "email", mapUrl: "мапа", school: "контакти школи", grooming: "контакти грумінгу" },
    },
    home: {
      page: "index.html",
      sectionLabels: {
        seo: "SEO",
        nav: "меню",
        hero: "hero",
        about: "про школу",
        services: "заголовок послуг",
        process: "як ми працюємо",
        team: "заголовок команди",
        pricing: "заголовок прайсу",
        kinolog: "кінолог на виїзд",
        marquee: "бігучий рядок",
        testimonials: "відгуки",
        contact: "форма заявки",
        lead: "вікно заявки",
        footer: "футер",
      },
      beforeSave: (s) => {
        // Keep only the YouTube id, whatever link the admin pasted
        ((s.testimonials && s.testimonials.videos) || []).forEach((v) => {
          const id = DCContent.youtubeId(v.id);
          if (id) v.id = id;
        });
      },
    },
    grooming_page: {
      page: "grooming.html",
      sectionLabels: {
        seo: "SEO",
        hero: "hero",
        bento: "чому Dog Care",
        rules: "правила",
        pricing: "заголовок прайсу",
        galleryHead: "заголовок галереї",
        gallery: "фото галереї",
        process: "як проходить сеанс",
        groomer: "грумер",
        faq: "FAQ",
        cta: "заклик",
        footer: "футер",
        booking: "форма запису",
      },
      beforeSave: (s) => {
        // an empty photo slot would show as a broken card
        if (Array.isArray(s.gallery)) s.gallery = s.gallery.filter((p) => p && p.url);
      },
    },
  };

  window.DCAdmin = { start, Store, hasUnsaved: () => dirtyKeys().length > 0, confirmLeave: () => { leaveConfirmed = true; },saveAll, discardChanges, openPublish, publishSelected, toast, uploadToCloudinary, resizeToJpeg, refreshChrome };
})();

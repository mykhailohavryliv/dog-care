// A signed-in admin for admin.html: Firebase Auth and an in-memory, Firestore (writes only through transactions), installed
// in the page instead of the stub from fixtures.js. Extend it when a test needs more of the API.
//   docs: { "collection/id": data }; a Date in the data is returned as a Firestore Timestamp.
async function signInAsAdmin(page, { email = "admin@example.com", docs = {} } = {}) {
  const uid = "admin-1";
  const seed = { "meta/setup": { by: uid }, [`admins/${uid}`]: { email, addedBy: "" }, ...docs };
  const isDate = (v) => v instanceof Date;
  const entries = Object.entries(seed).map(([path, data]) => [
    path,
    Object.fromEntries(Object.entries(data).map(([k, v]) => [k, isDate(v) ? { millis: v.getTime() } : v])),
  ]);

  await page.addInitScript(
    ({ uid, email, entries }) => {
      const timestamp = (millis) => ({ toMillis: () => millis, toDate: () => new Date(millis) });
      const store = new Map(
        entries.map(([path, data]) => [
          path,
          Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v && v.millis ? timestamp(v.millis) : v])),
        ]),
      );
      const snapshot = (path) => ({ id: path.split("/")[1], exists: store.has(path), data: () => store.get(path) });
      const order = (v) => (v && v.toMillis ? v.toMillis() : v);
      const query = (name, sort = (docs) => docs) => ({
        orderBy: (field, dir) =>
          query(name, (docs) =>
            docs.sort((a, b) => (order(a.data()[field]) - order(b.data()[field])) * (dir === "desc" ? -1 : 1)),
          ),
        limit: () => query(name, sort),
        get: async () => ({ docs: sort([...store.keys()].filter((p) => p.startsWith(name + "/")).map(snapshot)) }),
      });
      const db = {
        collection: (name) => ({
          ...query(name),
          doc: (id = "auto-" + Math.random().toString(36).slice(2)) => ({
            path: name + "/" + id,
            get: async () => snapshot(name + "/" + id),
          }),
        }),
        // Writes only happen inside a transaction, applied to the in-memory store.
        runTransaction: async (fn) =>
          fn({
            get: async (ref) => ref.get(),
            set: (ref, data) => store.set(ref.path, data),
            delete: (ref) => store.delete(ref.path),
          }),
      };
      window.__store = store;
      const user = { uid, email, emailVerified: true };
      const auth = {
        currentUser: user,
        signOut: async () => sessionStorage.setItem("__signedOut", "1"),
        onAuthStateChanged(callback) {
          setTimeout(() => callback(user));
          return () => {};
        },
      };
      window.firebase = { initializeApp() {}, auth: () => auth, firestore: Object.assign(() => db, { FieldValue: { serverTimestamp: () => timestamp(Date.now()) } }) };
    },
    { uid, email, entries },
  );
}

module.exports = { signInAsAdmin };

// A signed-in admin for admin.html: Firebase Auth and an in-memory, Firestore (writes only through transactions), installed
// in the page instead of the stub from fixtures.js. Extend it when a test needs more of the API.
//   docs: { "collection/id": data }; a Date in the data is returned as a Firestore Timestamp.
async function signInAsAdmin(page, { email = "admin@example.com", docs = {}, accounts = [] } = {}) {
  const uid = "admin-1";
  const seed = { "meta/setup": { by: uid }, [`admins/${uid}`]: { email, addedBy: "" }, ...docs };
  const isDate = (v) => v instanceof Date;
  const entries = Object.entries(seed).map(([path, data]) => [
    path,
    Object.fromEntries(Object.entries(data).map(([k, v]) => [k, isDate(v) ? { millis: v.getTime() } : v])),
  ]);

  await page.addInitScript(
    ({ uid, email, entries, accounts }) => {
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
        where: (field, op, value) =>
          query(name, (docs) => sort(docs).filter((d) => d.data()[field] === value)),
        get: async () => {
          const docs = sort([...store.keys()].filter((p) => p.startsWith(name + "/")).map(snapshot));
          return { docs, empty: docs.length === 0 };
        },
      });
      const db = {
        collection: (name) => ({
          ...query(name),
          doc: (id = "auto-" + Math.random().toString(36).slice(2)) => ({
            path: name + "/" + id,
            get: async () => snapshot(name + "/" + id),
            // Like the rules: an existing document can't be rewritten (admin_invites has no update).
            set: async (data) => {
              if (name === "admin_invites" && store.has(name + "/" + id)) {
                throw Object.assign(new Error("Missing or insufficient permissions."), { code: "permission-denied" });
              }
              store.set(name + "/" + id, data);
            },
            delete: async () => void store.delete(name + "/" + id),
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
      // Accounts that already exist in Auth; createUserWithEmailAndPassword refuses them.
      window.__resetEmails = [];
      const tmpAuth = {
        setPersistence: async () => {},
        createUserWithEmailAndPassword: async (mail) => {
          if (accounts.includes(mail)) throw Object.assign(new Error("in use"), { code: "auth/email-already-in-use" });
          return { user: { uid: "new-" + mail } };
        },
      };
      auth.sendPasswordResetEmail = async (mail) => void window.__resetEmails.push(mail);
      window.firebase = { initializeApp: () => ({ auth: () => tmpAuth, delete: async () => {} }), app: () => ({ options: {} }), auth: Object.assign(() => auth, { Auth: { Persistence: { NONE: "none" } } }), firestore: Object.assign(() => db, { FieldValue: { serverTimestamp: () => timestamp(Date.now()) }, Timestamp: { fromMillis: timestamp } }) };
    },
    { uid, email, entries, accounts },
  );
}

module.exports = { signInAsAdmin };

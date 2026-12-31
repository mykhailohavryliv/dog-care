// Which Firebase project the site works with. One file for the pages (window.DCFirebase) and for
// api/cloudinary-sign.js (require), so the browser and the server always pick the same project.
//
// Only the addresses in LIVE_HOSTS use the live project. Everything else (Vercel and Cloudflare
// previews, localhost, an address nobody listed) gets the test project, so it can't change the live site.
// A new domain of the live site has to be added to LIVE_HOSTS, or it shows the test content.
//
// The configs are public by design; access is controlled by firestore.rules in each project.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DCFirebase = api;
})(typeof self !== "undefined" ? self : this, function () {
  const LIVE_HOSTS = [
    "dogcare.com.ua", // the site's own domain
    "www.dogcare.com.ua",
    "dog-care-sandy.vercel.app",
    "dog-care.mykhailo-havryliv-work.workers.dev",
    "dog-care.dogcare47.workers.dev", // the Worker in the client's Cloudflare account
  ];

  const LIVE = {
    apiKey: "AIzaSyDFtRAWaJ5Rg67FS6VRb9Z9wL675BO5H0w",
    authDomain: "dog-care-9aef2.firebaseapp.com",
    projectId: "dog-care-9aef2",
    storageBucket: "dog-care-9aef2.firebasestorage.app",
    messagingSenderId: "527199586701",
    appId: "1:527199586701:web:2afe10b198c127377b15c4",
  };

  const TEST = {
    apiKey: "AIzaSyDo_kmLaz_6s4H72vXK5VE3Pigci8T9iUY",
    authDomain: "dog-care-prewie.firebaseapp.com",
    projectId: "dog-care-prewie",
    storageBucket: "dog-care-prewie.firebasestorage.app",
    messagingSenderId: "1001922322938",
    appId: "1:1001922322938:web:b9617a2b78699dc272c443",
  };

  // host: location.hostname or a Host header (a port is ignored)
  function configFor(host) {
    const name = String(host || "").toLowerCase().replace(/:\d+$/, "");
    return LIVE_HOSTS.includes(name) ? LIVE : TEST;
  }

  return { LIVE_HOSTS, LIVE, TEST, configFor };
});

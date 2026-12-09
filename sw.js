const CACHE_NAME = "upi-verify-v56";

const APP_SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./config.js",
  "./images/icon.png"
];

// Hosts & paths that must always go straight to network (never cached)
const NETWORK_ONLY_HOSTS = [
  "upiverify.onrender.com",
  "firestore.googleapis.com",
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "accounts.google.com",
  "apis.google.com"
];

// Install: pre-cache core local app shell
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

// Activate: remove old cache versions and take control immediately
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

// Fetch: network-first for HTML, bypass APIs/Auth, stale-while-revalidate for static assets
self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Never intercept non-GET requests (e.g., POST /api/verify-upi or Firestore writes)
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Ignore browser extensions or non-HTTP(S) schemes
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Bypass Firebase Auth handlers, Firestore streams, and Render backend
  if (
    NETWORK_ONLY_HOSTS.some((host) => url.hostname.includes(host)) ||
    url.pathname.startsWith("/__/auth/")
  ) {
    return;
  }

  // Page navigations: Network-First so new deployments appear right away
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Static files & CDN libraries: Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && (response.status === 200 || response.type === "opaque")) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});

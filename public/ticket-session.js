const databaseName = "gns3-ticket-desk";
const storeName = "session";

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, operation) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

let guest;
function guestToken() {
  guest ??= withStore("readwrite", store => {
    const request = store.get("guest");
    request.onsuccess = () => {
      if (!request.result) store.put(crypto.randomUUID(), "guest");
    };
    return request;
  }).then(value => value || withStore("readonly", store => store.get("guest")));
  return guest;
}

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !["/", "/api/tickets"].includes(url.pathname)) return;
  if (request.method !== "GET" && request.method !== "POST") return;
  event.respondWith(forward(request));
});

async function forward(request) {
  const headers = new Headers(request.headers);
  headers.set("X-GNS3-Ticket-Guest", await guestToken());
  const liveToken = await withStore("readonly", store => store.get("live"));
  if (liveToken) headers.set("X-GNS3-Ticket-Live", liveToken);
  const isForm = request.method === "POST";
  if (isForm) headers.set("X-GNS3-Ticket-Redirect", "json");

  const response = await fetch(request, { headers });
  if (!isForm || !response.headers.get("content-type")?.includes("application/json")) return response;
  const { location, live } = await response.json();
  if (live) await withStore("readwrite", store => store.put(live, "live"));
  const next = new URL(location, self.location.origin);
  return next.origin === self.location.origin
    ? Response.redirect(next.href, 303)
    : new Response("Invalid ticket redirect.", { status: 502 });
}

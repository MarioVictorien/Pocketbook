// Garde les fichiers de l'app pour l'ouvrir sans réseau. Les données restent dans IndexedDB.
const CACHE_NAME = 'pocketbook-shell-v1';
const PAGE_KEY = '/';
const NAVIGATION_TIMEOUT_MS = 4000;
// Vite répond avec « Vary: Origin », qui empêcherait de retrouver un fichier pourtant en cache.
const MATCH_OPTIONS = { ignoreVary: true };

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll([PAGE_KEY, '/icon.svg', '/manifest.webmanifest']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

function isHashedAsset(url) {
  return url.pathname.startsWith('/assets/');
}

// La page a chargé ses fichiers avant l'activation : elle en envoie la liste.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache-loaded-files') {
    return;
  }
  const loadedUrls = event.data.urls.filter((address) => {
    const url = new URL(address);
    return url.origin === self.location.origin && !url.pathname.startsWith('/api/');
  });
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        loadedUrls.map(async (address) => {
          if (!(await cache.match(address, MATCH_OPTIONS))) {
            await cache.add(address).catch(() => undefined);
          }
        }),
      );
      // Les fichiers des versions précédentes ne servent plus.
      for (const request of await cache.keys()) {
        if (isHashedAsset(new URL(request.url)) && !loadedUrls.includes(request.url)) {
          await cache.delete(request);
        }
      }
    }),
  );
});

async function fetchAndStore(request, key) {
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(key, response.clone());
  }
  return response;
}

function rejectAfter(delay) {
  return new Promise((_resolve, reject) => {
    setTimeout(() => reject(new Error('délai dépassé')), delay);
  });
}

async function respondToNavigation(request) {
  try {
    const response = await Promise.race([
      fetchAndStore(request, PAGE_KEY),
      rejectAfter(NAVIGATION_TIMEOUT_MS),
    ]);
    if (response.ok) {
      return response;
    }
  } catch {
    // Réseau absent ou trop lent : la copie locale suffit.
  }
  return (await caches.match(PAGE_KEY, MATCH_OPTIONS)) ?? Response.error();
}

async function respondWithFile(request) {
  const cachedResponse = await caches.match(request, MATCH_OPTIONS);
  if (cachedResponse && isHashedAsset(new URL(request.url))) {
    return cachedResponse;
  }
  try {
    return await fetchAndStore(request, request);
  } catch {
    return cachedResponse ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(respondToNavigation(request));
    return;
  }
  event.respondWith(respondWithFile(request));
});

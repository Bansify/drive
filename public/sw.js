const CACHE_NAME = 'bansify-drive-shell-v4';
const SHELL_PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.ico',
  '/icon-192.png',
  '/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'CLAIM' || event.data?.type === 'CLAIM') {
    self.clients.claim();
  }
});

function isCacheableStatic(url) {
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/oauth/') || url.pathname.startsWith('/stream/')) {
      return false;
    }
    return (
      url.pathname.startsWith('/assets/') ||
      /\.(?:js|css|wasm|png|jpg|jpeg|svg|ico|webp|woff2?|json)$/i.test(url.pathname)
    );
  }
  return url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
}

async function networkFirstNavigation(request) {
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      const cache = await caches.open(CACHE_NAME);
      void cache.put('/index.html', res.clone());
    }
    return res;
  } catch (err) {
    const cached = (await caches.match('/index.html')) || (await caches.match('/'));
    if (cached) return cached;
    throw err;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque')) {
        void cache.put(request, res.clone());
      }
      return res;
    })
    .catch(() => null);
  return cached || (await networkPromise) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.pathname.startsWith('/stream/')) {
    event.respondWith(handleStream(request));
    return;
  }

  if (url.origin === self.location.origin && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/oauth/'))) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (isCacheableStatic(url)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});

async function handleStream(request) {
  const url = new URL(request.url);
  const fileId = decodeURIComponent(url.pathname.split('/stream/')[1]);
  const rangeHeader = request.headers.get('Range');

  let clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  let matchAttempts = 0;
  while (clients.length === 0 && matchAttempts < 10) {
    await new Promise((r) => setTimeout(r, 50));
    clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    matchAttempts++;
  }

  if (clients.length === 0) {
    return new Response("No active window after SW wakeup", { status: 500 });
  }

  const client = clients.find((c) => c.visibilityState === 'visible') || clients[0];

  return new Promise((resolve) => {
    const messageChannel = new MessageChannel();
    let controllerRef = null;
    let resolved = false;
    let stallTimer = null;

    const resetStallWatchdog = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (controllerRef) {
          try { controllerRef.error(new Error("Stream chunk timed out")); } catch (_) {}
        }
        try { messageChannel.port1.postMessage({ type: 'ABORT' }); } catch (_) {}
      }, 20000);
    };

    const timeout = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolve(new Response("Stream response timed out", { status: 504 }));
      }
    }, 30000);

    const stream = new ReadableStream({
      start(controller) {
        controllerRef = controller;
      },
      cancel() {
        if (stallTimer) clearTimeout(stallTimer);
        try {
          messageChannel.port1.postMessage({ type: 'ABORT' });
        } catch (_) {}
      },
    });

    messageChannel.port1.onmessage = (event) => {
      const data = event.data;
      if (!data) return;

      if (data.type === 'HEADER') {
        if (!resolved) {
          resolved = true;
          clearTimeout(timeout);
          resetStallWatchdog();
          const status = data.status || (rangeHeader ? 206 : 200);
          const contentLength = data.contentLength ?? Math.max(0, data.end - data.start + 1);

          const headers = {
            'Accept-Ranges': 'bytes',
            'Content-Length': contentLength.toString(),
            'Content-Type': data.mimeType || 'application/octet-stream',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Access-Control-Allow-Origin': self.location.origin,
          };

          if (status === 206) {
            headers['Content-Range'] = `bytes ${data.start}-${data.end}/${data.totalSize}`;
          }

          resolve(new Response(stream, { status, headers }));
        }
      } else if (data.type === 'CHUNK') {
        resetStallWatchdog();
        if (controllerRef && data.chunk) {
          try {
            controllerRef.enqueue(new Uint8Array(data.chunk));
          } catch (err) {
            console.warn('[SW] Error enqueuing chunk:', err);
          }
        }
      } else if (data.type === 'END') {
        if (stallTimer) clearTimeout(stallTimer);
        if (controllerRef) {
          try {
            controllerRef.close();
          } catch (_) {}
        }
      } else if (data.type === 'ERROR') {
        if (stallTimer) clearTimeout(stallTimer);
        if (controllerRef) {
          try {
            controllerRef.error(new Error(data.error || 'Stream error'));
          } catch (_) {}
        }
        if (!resolved) {
          resolved = true;
          clearTimeout(timeout);
          resolve(new Response(data.error || 'Stream Error', { status: data.status || 500 }));
        }
      }
    };

    client.postMessage(
      {
        type: 'FETCH_STREAM',
        fileId,
        range: rangeHeader,
      },
      [messageChannel.port2]
    );
  });
}

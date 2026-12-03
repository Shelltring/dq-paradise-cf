/// <reference lib="webworker" />

import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

interface PrecacheManifest {
  url: string;
  revision: string | null;
}

const manifest = (self as unknown as { __WB_MANIFEST: PrecacheManifest[] }).__WB_MANIFEST;
precacheAndRoute(manifest);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

function offlineResponse(): Response {
  return new Response(JSON.stringify({
    data: null,
    error: { code: 'OFFLINE', message: '当前处于离线状态，只能查看已缓存的账本快照' },
    traceId: crypto.randomUUID(),
  }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function networkFirst(request: Request): Promise<Response> {
  const scope = request.headers.get('X-Tuanzi-Cache-Scope');
  if (!scope) return fetch(request);
  const cache = await caches.open(`tuanzi-api-${scope}-v1`);
  try {
    const response = await fetch(request);
    const contentType = response.headers.get('Content-Type') ?? '';
    if (response.ok && contentType.includes('application/json')) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('X-Tuanzi-Snapshot-At', new Date().toISOString());
      return new Response(cached.body, { status: cached.status, headers });
    }
    return offlineResponse();
  }
}

interface ExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

const worker = self as unknown as {
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
  addEventListener(type: 'install', listener: (event: ExtendableEventLike) => void): void;
  addEventListener(type: 'activate', listener: (event: ExtendableEventLike) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
};

worker.addEventListener('install', (event) => {
  event.waitUntil(worker.skipWaiting());
});

worker.addEventListener('activate', (event) => {
  event.waitUntil(worker.clients.claim());
});

worker.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/api/')) return;

  if (request.method === 'POST') {
    event.respondWith(fetch(request).catch(() => offlineResponse()));
    return;
  }
  if (request.method === 'GET') event.respondWith(networkFirst(request));
});

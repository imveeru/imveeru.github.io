// scripts/precache.js supplies the build-specific version and asset list.
const root = new URL(self.registration.scope).pathname
const entries = new Set([root, root + 'index.html'])
self.addEventListener('install', (event) => event.waitUntil(install()))
async function install() {
  const cache = await caches.open(version)
  const queue = assets.slice()
  async function fill() {
    while (queue.length) {
      const path = queue.shift()
      const response = await fetch(path, { cache: 'no-cache', redirect: 'error' })
      if (!response.ok) throw new Error('Offline asset unavailable: ' + path)
      await cache.put(path, response)
    }
  }
  // Keep the last complete release usable until all files have arrived.
  await Promise.all(Array.from({ length: 4 }, fill))
  await self.skipWaiting()
}

self.addEventListener('activate', (event) => event.waitUntil(activate()))
async function activate() {
  await self.clients.claim()
  for (const name of await caches.keys()) {
    if (/^iris-lab-[a-f0-9]{16}$/.test(name) && name !== version) await caches.delete(name)
  }
}

async function loadEditor(request) {
  // Never pin online visits to yesterday's HTML. No forced reload while editing.
  try {
    const response = await fetch(request, { cache: 'no-store' })
    if (response.status < 500) return response
    return (await (await caches.open(version)).match(root)) || response
  } catch (error) {
    const offline = await (await caches.open(version)).match(root)
    if (offline) return offline
    throw error
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (entries.has(url.pathname)) {
    event.respondWith(loadEditor(request))
  } else if (
    url.pathname.startsWith(root + 'vision/ort-wasm-') ||
    url.pathname.startsWith(root + 'assets/ort-wasm-simd-threaded.jsep-')
  ) {
    event.respondWith(
      caches.open(version).then(async (cache) => {
        const hit = await cache.match(request)
        if (hit) return hit
        const response = await fetch(request)
        if (response.ok) await cache.put(request, response.clone()).catch(() => {})
        return response
      }),
    )
  } else if (assets.includes(url.pathname)) {
    event.respondWith(
      caches
        .open(version)
        .then((cache) => cache.match(url.pathname))
        .then((hit) => hit || fetch(request)),
    )
  }
})

const version = 'iris-lab-d218c704ac892350'
const assets = ["/iris-lab/","/iris-lab/GL_MATRIX_LICENSE.txt","/iris-lab/SPARK_LICENSE.txt","/iris-lab/THREE_LICENSE.txt","/iris-lab/assets/UTIF-BXKht4gm.js","/iris-lab/assets/_commonjs-dynamic-modules-CGE348Hf.js","/iris-lab/assets/browser-_UCOGylI.js","/iris-lab/assets/denoise.worker-BW-1n8mT.js","/iris-lab/assets/depth.worker-G3_Qd8Dh.js","/iris-lab/assets/flito-view-DWafQkWq.js","/iris-lab/assets/index-6677_Aed.css","/iris-lab/assets/index-Bjf2UF4I.js","/iris-lab/assets/index-NPyEHUeB.js","/iris-lab/assets/inter-latin-wght-normal-CKz6SPC4.woff2","/iris-lab/assets/ort.wasm.bundle.min-5m30Lpu2.js","/iris-lab/assets/ort.webgpu.bundle.min-CF4GNPTZ.js","/iris-lab/assets/segment.worker-LwbAFTAM.js","/iris-lab/assets/tfjs-backend-wasm-BIA8cDLW.wasm","/iris-lab/assets/tfjs-backend-wasm-simd-BrM3BlWr.wasm","/iris-lab/assets/tfjs-backend-wasm-threaded-simd-BLCcuiBu.wasm","/iris-lab/assets/vision.worker-D8M9ParK.js","/iris-lab/coast.png","/iris-lab/credits.txt","/iris-lab/dusk.png","/iris-lab/face/LICENSE.txt","/iris-lab/face/face_landmarker.task","/iris-lab/face/selfie.tflite","/iris-lab/face/vision_bundle.mjs","/iris-lab/face/vision_wasm_internal.js","/iris-lab/face/vision_wasm_internal.wasm","/iris-lab/face/vision_wasm_nosimd_internal.js","/iris-lab/face/vision_wasm_nosimd_internal.wasm","/iris-lab/films/CHANGELOG.txt","/iris-lab/films/SPEKTRAFILM_LICENSE.txt","/iris-lab/films/stocks.bin","/iris-lab/films/stocks.json","/iris-lab/icon-192.png","/iris-lab/icon-512.png","/iris-lab/iris-flito.py","/iris-lab/iris.svg","/iris-lab/manifest.webmanifest","/iris-lab/mark.svg","/iris-lab/model/APPLE_LICENSE.txt","/iris-lab/model/FFDNET_LICENSE.txt","/iris-lab/model/LICENSE.txt","/iris-lab/model/dp2.part00","/iris-lab/model/dp2.part01","/iris-lab/model/dp2.part02","/iris-lab/model/ffdnet.onnx","/iris-lab/model/group1-shard1of2","/iris-lab/model/group1-shard2of2","/iris-lab/model/model.json","/iris-lab/model/ort-wasm-simd-threaded.mjs","/iris-lab/model/ort-wasm-simd-threaded.wasm","/iris-lab/raw/credits.txt","/iris-lab/raw/develop.js","/iris-lab/raw/foveon/libraw.mjs","/iris-lab/raw/foveon/libraw.wasm","/iris-lab/raw/lib/api.js","/iris-lab/raw/lib/dispose.js","/iris-lab/raw/lib/file.js","/iris-lab/raw/lib/image.js","/iris-lab/raw/lib/params.js","/iris-lab/raw/lib/types.js","/iris-lab/raw/lib/wlibraw.js","/iris-lab/raw/lib/wlibraw.wasm","/iris-lab/raw/worker.js"]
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

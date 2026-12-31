import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { readLook, portable } from '../src/looks.ts'
import { initial } from '../src/grade.ts'

test('Iris Lab accepts existing Grainroom recipes and writes the new format', () => {
  const look = JSON.parse(portable(initial, []))
  assert.equal(look.format, 'IrisLab-1')
  look.format = 'Grainroom-1'
  assert.deepEqual(readLook(JSON.stringify(look)), { p: initial, layers: [] })
})

function worker() {
  const version = 'iris-lab-0123456789abcdef'
  const previous = 'iris-lab-0000000000000000'
  const files = new Map()
  const handlers = {}
  const removed = []
  let ready = false
  let network = () => new Response('saved version')
  const origin = 'https://iris.test'
  const context = {
    version,
    assets: ['/iris-lab/', '/iris-lab/model.bin'],
    URL,
    fetch: (request, options) => network(request, options),
    self: {
      location: { origin },
      registration: { scope: origin + '/iris-lab/' },
      clients: { claim: () => {} },
      skipWaiting: () => {
        ready = true
      },
      addEventListener: (name, handler) => {
        handlers[name] = handler
      },
    },
    caches: {
      open: async () => ({
        match: async (key) => files.get(key)?.clone(),
        put: async (key, value) => files.set(key, value),
      }),
      keys: async () => [previous, version, 'unrelated'],
      delete: (name) => removed.push(name),
    },
  }
  runInNewContext(readFileSync('scripts/offline.js', 'utf8'), context)
  function fire(type, path = '/iris-lab/') {
    let result
    const capture = (p) => {
      result = p
    }
    handlers[type]({ request: new Request(new URL(path, origin)), waitUntil: capture, respondWith: capture })
    return result
  }
  return {
    fire,
    previous,
    removed,
    ready: () => ready,
    connect: (fn) => {
      network = fn
    },
  }
}

test('Online navigation skips saved HTML, offline navigation uses a complete release', async () => {
  const sw = worker()
  await sw.fire('install')
  assert.equal(sw.ready(), true)
  await sw.fire('activate')
  assert.deepEqual(sw.removed, [sw.previous])
  let policy
  sw.connect((_, opts) => {
    policy = opts.cache
    return new Response('new release')
  })
  const paths = ['/iris-lab/', '/iris-lab/?v=2', '/iris-lab/index.html']
  for (const path of paths) {
    assert.equal(await (await sw.fire('fetch', path)).text(), 'new release')
    assert.equal(policy, 'no-store')
  }
  sw.connect(() => new Response('', { status: 401 }))
  assert.equal((await sw.fire('fetch')).status, 401)
  sw.connect(() => {
    throw Error('offline')
  })
  for (const path of [...paths, '/iris-lab/model.bin']) {
    assert.equal(await (await sw.fire('fetch', path)).text(), 'saved version')
  }
  for (const outside of [
    '/',
    '/other',
    '/index.html',
    '/model.bin',
    '/assets/ort-wasm-simd-threaded.jsep-app.wasm',
  ]) {
    assert.equal(sw.fire('fetch', outside), undefined)
  }
  assert.equal(sw.fire('fetch', 'https://outside.test/'), undefined)
})

test('A failed download cannot replace a complete release', async () => {
  const sw = worker()
  sw.connect(() => new Response('', { status: 500 }))
  await assert.rejects(sw.fire('install'), /Offline asset unavailable/)
  assert.equal(sw.ready(), false)
  assert.deepEqual(sw.removed, [])
})

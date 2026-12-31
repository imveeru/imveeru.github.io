import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, analyze, transfer, camera, focalPlane } from '../src/grade.ts'
import { readFileSync } from 'node:fs'
test('Near and far taps address different scene depths, manual override takes priority', () => {
  const d = { width: 6, height: 2, map: new Float32Array([0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1]) }
  assert.equal(focalPlane({ ...initial, focusX: 0 }, d), 0)
  assert.equal(focalPlane({ ...initial, focusX: 100 }, d), 1)
  assert.equal(focalPlane({ ...initial, plane: 44 }, d), 0.44)
})
test('Exposure triangle, lock and optical effects', () => {
  const p = { ...initial, auto: 0 }
  assert.equal(camera(p).ev, 0)
  assert.equal(camera({ ...p, iso: 3 }).ev, 1)
  assert.equal(camera({ ...p, aperture: 7 }).ev, -2)
  assert.equal(camera({ ...p, shutter: 7 }).ev, 1)
  assert.equal(camera({ ...initial, shutter: 7 }).ev, 0)
  assert.ok(camera({ ...p, shutter: 9 }).shake > 0)
  assert.ok(camera({ ...p, iso: 4 }).noise > 0)
  assert.ok(camera({ ...p, aperture: 2 }).blur > camera(p).blur)
  assert.ok(camera({ ...p, focal: 6 }).blur > camera(p).blur)
  assert.equal(camera({ ...p, bokeh: 0 }).blur, 0)
})
const make = (a, b) => ({ width: 2, height: 1, data: Uint8ClampedArray.from([...a, 255, ...b, 255]) })
test('Reference transfer is identity for identical images and can adapt sky independently of a car', () => {
  const red = [210, 56, 20],
    blue = [40, 85, 220],
    gray = [160, 160, 160]
  const a = analyze(make(gray, red), Int32Array.of(3, 21))
  const b = analyze(make(blue, red), Int32Array.of(3, 21))
  const id = transfer(a, a)
  assert.ok(id.scale.every((v) => v === 1))
  assert.ok(id.bias.every((v) => v === 0))
  const r = transfer(a, b)
  assert.deepEqual(r.matched, ['Sky', 'Vehicles'])
  assert.ok(r.bias[5] < -0.07)
  assert.deepEqual(r.bias.slice(18, 21), [0, 0, 0])
  const fallback = transfer(a, analyze(make(blue, red)))
  assert.equal(fallback.matched.length, 0)
  assert.equal(fallback.bias[5], fallback.bias[2])
})
test('All model parts are available offline', () => {
  const f = (p) => readFileSync('public/model/' + p)
  const manifest = JSON.parse(f('model.json'))
  assert.equal(
    manifest.weightsManifest[0].paths.reduce((n, name) => n + f(name).length, 0),
    4589190,
  )
  assert.equal(f('dp2.part00').length + f('dp2.part01').length + f('dp2.part02').length, 37538155)
  assert.ok(WebAssembly.validate(f('ort-wasm-simd-threaded.wasm')))
})

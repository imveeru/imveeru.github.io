import { isolatePlane } from '../src/space.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  bent,
  curveTable,
  emptySpace,
  evaluate,
  flat,
  sampleDepth,
  usesSpace,
  validSpace,
  viewpoint,
  viewDefaults,
} from '../src/space.ts'
import { initial } from '../src/grade.ts'
import { portable, readLook } from '../src/looks.ts'

test('Depth curves interpolate all anchors and cannot overshoot even on narrow intervals', () => {
  const curve = [
    [0, -1],
    [0.23, 0.24],
    [0.235, 0.96],
    [0.7, -0.6],
    [0.9, -0.6],
    [1, 1],
  ]
  for (const [x, y] of curve) assert.equal(evaluate(curve, x), y)
  for (let i = 1; i < curve.length; i++) {
    const [x0, y0] = curve[i - 1],
      [x1, y1] = curve[i]
    for (let j = 0; j <= 100; j++) {
      const n = evaluate(curve, x0 + ((x1 - x0) * j) / 100)
      assert.ok(n >= Math.min(y0, y1) - 1e-8 && n <= Math.max(y0, y1) + 1e-8)
    }
  }
  assert.equal(bent(flat()), false)
  assert.equal(usesSpace(emptySpace), false)
})
test('Each depth channel occupies a separate uniform texture component', () => {
  for (let k = 0; k < 7; k++) {
    const curves = emptySpace.curves.map((c, i) =>
      i === k
        ? [
            [0, 0],
            [1, 1],
          ]
        : c,
    )
    const table = curveTable(curves)
    for (let i = 0; i < 256; i++)
      for (let j = 0; j < 8; j++) {
        assert.ok(Math.abs(table[(j >> 2) * 1024 + i * 4 + (j % 4)] - (j === k ? i / 255 : 0)) < 1e-6)
      }
  }
})
test('Depth curves, lamp and camera survive look files, invalid anchors and settings are rejected', () => {
  const space = structuredClone(emptySpace)
  space.curves[4].splice(1, 0, [0.52, -0.65])
  space.lamp.power = 76
  space.view.yaw = -8
  space.view.x = -10
  assert.ok(validSpace(space))
  const read = () => readLook(portable({ ...initial, space }, [])).p.space
  assert.deepEqual(read(), space)
  space.view.zoom = 0
  assert.throws(read)
  space.view.zoom = 100
  space.lamp.kelvin = 12000
  assert.throws(read)
  space.lamp.kelvin = 2000
  space.curves[4][1][0] = 1
  assert.throws(read)
  assert.equal(readLook(portable(initial, [])).p.space, undefined)
})
const depth = (n) => ({ width: 2, height: 2, map: new Float32Array(4).fill(n / 255) })
test('Camera anchor stays stationary while nearby and distant pixels move in opposite directions', () => {
  const camera = viewpoint({ ...viewDefaults, x: 75 }, 1200, 900)
  assert.deepEqual(camera.project(0.5, 0.5, 0.5), [0.5, 0.5])
  assert.ok(camera.project(0.5, 0.5, 0.9)[0] < 0.48)
  assert.ok(camera.project(0.5, 0.5, 0.1)[0] > 0.52)
  assert.equal(sampleDepth({ ...depth(0), map: Float32Array.of(0, 1, 1, 0) }, 0.5, 0.5), 0.5)
})
test('Depth camera inverse is aligned with focus picking and crop stays within the source', () => {
  for (const [w, h] of [
    [1440, 960],
    [800, 1700],
    [1024, 1024],
  ])
    for (const yaw of [-18, 0, 18])
      for (const x of [0, 100]) {
        const camera = viewpoint({ ...viewDefaults, pitch: 14, roll: -13, dolly: 80, x, y: -60, yaw }, w, h)
        for (const d of [0, 64, 153, 255])
          for (const a of [0, 0.15, 0.45, 1])
            for (const b of [0, 0.17, 0.8, 1]) {
              const [u, v] = camera.source(a, b, depth(d))
              assert.ok([u, v].every((n) => n >= -0.00001 && n <= 1.00001))
              const [i, j] = camera.project(u, v, d / 255)
              assert.ok(Math.abs(i - a) < 0.0002 && Math.abs(j - b) < 0.0002)
            }
      }
})

test('Isolate plane confines edits to the sampled distance, including sky and closest foreground', () => {
  for (let i = 0; i <= 255; i++) {
    const z = i / 255
    const c = isolatePlane(z, 0.35)
    assert.ok(validSpace({ ...emptySpace, curves: [c, ...emptySpace.curves.slice(1)] }))
    assert.ok(evaluate(c, z) > 0.34)
    for (const offset of [-0.21, 0.21])
      if (z + offset >= 0 && z + offset <= 1) assert.equal(evaluate(c, z + offset), 0)
  }
})

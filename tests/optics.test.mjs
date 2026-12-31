import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clouds } from '../src/clouds.ts'
import { refine } from '../src/refine.ts'
import { stocks, initial } from '../src/grade.ts'
import { tools, layer, pipelineSize, unproject } from '../src/stack.ts'
import { gallery, portable, readLook } from '../src/looks.ts'
import { parseCube } from '../src/cube.ts'
import { shader } from '../src/effects.ts'

test('A downsampled depth discontinuity follows the color edge at the guide resolution', () => {
  const map = Float32Array.from({ length: 30 * 20 }, (_, i) => Math.min(1, Math.max(0, ((i % 30) - 12) / 4)))
  const data = Uint8ClampedArray.from({ length: 120 * 80 * 4 }, (_, i) =>
    Math.floor(i / 4) % 120 < 61 ? 30 : 230,
  )
  const refined = refine(map, 30, 20, { width: 120, height: 80, data })
  const row = refined.map.slice(40 * 120, 41 * 120)
  assert.ok(row[60] < 80 / 255 && row[61] > 185 / 255, JSON.stringify(Array.from(row.slice(55, 68))))
  assert.equal(row[0], 0)
  assert.equal(row[119], 1)
})
test('Grain is repeatable, spatially correlated and centered across channels', () => {
  const a = clouds(96)
  assert.deepEqual(a, clouds(96))
  for (let k = 0; k < 4; k++) {
    const c = Array.from(a.filter((v, i) => i % 4 === k))
    const mean = c.reduce((a, b) => a + b) / c.length
    const autocorrelation = (lag) =>
      c.reduce((s, n, i) => s + (n - mean) * (c[(i + lag) % c.length] - mean), 0) / c.length
    assert.ok(Math.abs(mean - 128) < 2)
    assert.ok(autocorrelation(1) > 180 && Math.abs(autocorrelation(15)) < 90)
  }
})
test('20 distinct half-float spektrafilm transforms contain finite samples with unit alpha', () => {
  const b = readFileSync('public/films/stocks.bin')
  const bytes = 33 ** 3 * 8
  assert.equal(stocks.length, 21)
  assert.equal(b.length, bytes * (stocks.length - 1))
  const samples = new Set()
  for (let i = 0; i < 20; i++) {
    samples.add(b.subarray(i * bytes + 2304, i * bytes + 4096).toString('hex'))
    for (let p = i * bytes; p < (i + 1) * bytes; p += 8) {
      for (let k = 0; k < 6; k += 2)
        if ((b.readUInt16LE(p + k) & 0x7c00) === 0x7c00) assert.fail('invalid LUT sample')
      if (b.readUInt16LE(p + 6) !== 0x3c00) assert.fail('non-opaque LUT')
    }
  }
  assert.equal(samples.size, 20)
})
test('Projective focus picking inverts quarter turns, crops and asymmetric expansion', () => {
  const l = layer('Rotate')
  l.mode = 1
  const crop = layer('Crop')
  crop.mode = 2
  crop.v[0] = 100
  const expand = layer('Expand')
  expand.v = [100, 0, 0, 0]
  assert.deepEqual(pipelineSize([800, 400], [l, crop, expand], 4096), [800, 400])
  const [x, y] = unproject([800, 400], [l, crop, expand], 0.75, 0.5)
  assert.ok(Math.abs(x - 0.5) < 0.0001 && Math.abs(y - 0.5) < 0.0001)
})
test('Every tool has a shader and every built-in look round-trips', () => {
  for (const name of Object.keys(tools)) assert.match(shader(name), /void main\(/)
  for (const look of Object.values(gallery)) assert.deepEqual(readLook(portable(look.p, look.layers)), look)
  const p = JSON.parse(portable(initial, []))
  p.p.stock = 900
  assert.throws(() => readLook(JSON.stringify(p)))
})
test('3D LUT parser recognizes domain, sample count and bad values', () => {
  const lines = 'TITLE "demo"\nLUT_3D_SIZE 2\nDOMAIN_MIN -1 -1 -1\n' + '1 0 0 # red\n'.repeat(8)
  assert.deepEqual(parseCube(lines, 'r').lo, [-1, -1, -1])
  assert.throws(() => parseCube(lines.replace('SIZE 2', 'SIZE 3'), 'r'))
  assert.throws(() => parseCube(lines.replace('1 0 0', '1 NaN 0'), 'r'))
})
import { project } from '../src/stack.ts'
test('Portrait landmarks and focal points agree across perspective edits', () => {
  const a = layer('Perspective'),
    b = layer('Rotate'),
    c = layer('Crop')
  a.v = [14, -23, 9, 108, 20, -11]
  b.mode = 3
  b.v = [13, 1, 0]
  c.mode = 4
  const stack = [a, b, c],
    sz = [1350, 900]
  const coords = project(sz, stack, 0.47, 0.55)
  const [x, y] = unproject(sz, stack, ...coords)
  assert.ok(Math.abs(x - 0.47) < 1e-8 && Math.abs(y - 0.55) < 1e-8)
})

test('Refinement preserves a continuous shallow ramp without eight-bit steps', () => {
  const w = 320,
    h = 6,
    W = 1536,
    H = 24
  const ramp = Float32Array.from({ length: w * h }, (_, i) => 0.42 + (0.035 * (i % w)) / w)
  const data = new Uint8ClampedArray(4 * W * H).fill(124)
  const { map } = refine(ramp, w, h, { width: W, height: H, data })
  const row = map.slice(12 * W + 20, 13 * W - 20)
  assert.ok(map instanceof Float32Array)
  assert.equal(new Set(row).size, row.length)
  for (let i = 1; i < row.length; i++) assert.ok(Math.abs(row[i] - row[i - 1] - 0.035 / W) < 0.000001)
})

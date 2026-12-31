import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cluster, hsl } from '../src/palette.ts'
import { skinMask } from '../src/skin.ts'
import { dw, dh, fitDepth, depthInput, relativeDepth } from '../src/depth-input.ts'
import { pack, unpack, core, plane } from '../src/ffd.ts'
import { initial } from '../src/grade.ts'
import { layer } from '../src/stack.ts'
import { portable, readLook } from '../src/looks.ts'

function frame(colors) {
  return {
    width: colors.length,
    height: 1,
    data: new Uint8ClampedArray(colors.flatMap((rgb) => [...rgb, 255])),
  }
}
test('Photo clusters preserve counts, HSL and saved edits', () => {
  const red = [255, 0, 0],
    blue = [0, 0, 255]
  const photo = frame([red, blue, red, red, blue])
  const palette = cluster(photo)
  assert.deepEqual(palette, cluster(photo))
  assert.deepEqual(
    palette.map((c) => [c.count, ...hsl(c.rgb)]),
    [
      [3, 0, 100, 50],
      [2, 240, 100, 50],
    ],
  )
  palette[1].delta = [-124.5, -56, 12]
  const saved = portable(initial, [{ ...layer('Color map'), palette }])
  assert.deepEqual(readLook(saved).layers[0].palette, palette)
  const legacy = JSON.parse(saved)
  delete legacy.p.skin
  assert.equal(readLook(JSON.stringify(legacy)).p.skin, 85)
  legacy.layers[0].palette[1].delta[0] = 181
  assert.throws(() => readLook(JSON.stringify(legacy)))
})
test('Skin confidence uses photo neighbors and excludes same-color background', () => {
  const warm = [112, 70, 51],
    cool = [56, 89, 127]
  const photo = frame([...Array(16).fill(warm), ...Array(16).fill(cool), warm, cool, warm])
  const face = new Float32Array(photo.width),
    body = face.slice()
  assert.equal(skinMask(photo, face, body).found, false)
  body.fill(0.95, 0, 16)
  face[32] = face[33] = 0.5
  const { map, found } = skinMask(photo, face, body)
  assert.ok(found && map[0] > 240 && map[32] > map[33] + 100)
  assert.equal(map[34], 0)
})
test('Depth padding preserves aspect ratio and crops away replicated borders', () => {
  assert.deepEqual(fitDepth(1000, 2000), [240, 480])
  assert.deepEqual(fitDepth(4000, 1000), [640, 160])
  const data = depthInput(
    frame([
      [0, 255, 0],
      [255, 0, 0],
    ]),
  )
  assert.equal(data[0], 0)
  assert.equal(data[dw * dh - 1], 1)
  const z = new Float32Array(dw * dh).fill(1)
  const x = (dw >> 1) - 1,
    y = (dh >> 1) - 1
  z[y * dw + x] = Infinity
  z[y * dw + x + 1] = 2
  assert.deepEqual([...relativeDepth(z, 2, 1)], [0, 1])
})
test('FFDNet pixel shuffle round-trips odd sizes and tile boundaries', () => {
  const w = core + 3,
    h = core + 1
  const input = {
    width: w,
    height: h,
    data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => i % 251),
  }
  const output = { ...input, data: input.data.map((v, i) => (i % 4 === 3 ? v : 0)) }
  for (const x of [0, core])
    for (const y of [0, core]) {
      const packed = pack(input, 15, x, y)
      assert.ok(Math.abs(packed[12 * plane] * 255 - 15) < 0.0001)
      unpack(packed.subarray(0, 12 * plane), output, x, y)
    }
  assert.ok(input.data.every((v, i) => output.data[i] === v))
})

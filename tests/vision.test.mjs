import { test } from 'node:test'
import assert from 'node:assert/strict'
import { infer, proposals, allowedScale, sceneMatte, gradeScene, flatGrade } from '../src/vision.ts'
import { initial } from '../src/grade.ts'
import { labels } from '../src/scene-labels.ts'
const noop = () => {}
const frame = (width, height) => ({
  width,
  height,
  data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => (i * 7) % 256),
})
test('Deblur overlaps preserve every channel across all tile joins and partial edges', async () => {
  for (const [w, h] of [
    [1, 1],
    [192, 192],
    [193, 205],
    [389, 551],
  ]) {
    const f = frame(w, h)
    const output = await infer({ task: 'deblur', frame: f }, async (d) => d, noop)
    assert.deepEqual(output.frame.data, f.data)
  }
})
test('NAFNet retries an unstable tile and rejects an invalid second prediction', async () => {
  let calls = 0
  const job = { task: 'deblur', frame: frame(23, 12) }
  await assert.rejects(
    infer(
      job,
      async (d) => {
        calls++
        return d.fill(Infinity)
      },
      noop,
    ),
    /stable correction/,
  )
  assert.equal(calls, 2)
})
test('2× uses the entire Real-ESRGAN 4× grid including a second partial tile', async () => {
  const input = frame(190, 1)
  let calls = 0
  const { frame: out } = await infer(
    { task: 'upscale', frame: input, scale: 2 },
    async (d) => {
      calls++
      const result = new Float32Array(3 * 1024 * 1024)
      for (let i = 0; i < result.length; i++)
        result[i] = d[Math.floor(i / 4096) * 256 + Math.floor((i % 1024) / 4)]
      return result
    },
    noop,
  )
  assert.equal(calls, 2)
  for (let y = 0; y < 2; y++)
    for (let x = 0; x < 380; x++)
      for (let k = 0; k < 4; k++)
        assert.equal(out.data[(y * 380 + x) * 4 + k], input.data[4 * Math.floor(x / 2) + k])
  assert.equal(allowedScale(2048, 1024, 4), true)
  assert.equal(allowedScale(2048, 2048, 4), false)
  assert.equal(allowedScale(2050, 10, 4), false)
})
test('Inpainting handles corners and preserves all pixels outside the brush', async () => {
  const f = frame(951, 85),
    mask = new Uint8Array(951 * 85)
  mask[0] = 255
  mask[mask.length - 1] = 255
  const out = await infer(
    { task: 'remove', frame: f, mask },
    async (d, dims, m) => {
      assert.deepEqual(dims, [1, 3, 512, 512])
      assert.ok(m.some(Boolean))
      return d.fill(37)
    },
    noop,
  )
  const expected = f.data.slice()
  expected.fill(37, 0, 3)
  expected.fill(37, expected.length - 4, expected.length - 1)
  assert.deepEqual(out.frame.data, expected)
  mask.fill(0)
  await assert.rejects(infer({ task: 'remove', frame: f, mask }, noop, noop), /Paint the object/)
})
test('Scene editing uses the chosen classes and preserves neutral grades', () => {
  assert.equal(labels.length, 150)
  const f = frame(128, 128)
  const classes = Uint8Array.from({ length: 128 * 128 }, (_, i) => (i % 128 < 64 ? 2 : 12))
  const sky = sceneMatte(f, classes, [2])
  assert.deepEqual(gradeScene(f, sky, flatGrade).data, f.data)
  assert.equal(sky[16], 1)
  assert.equal(sky[112], 0)
  const { data } = gradeScene(f, sky, { ...flatGrade, exposure: -1 })
  assert.equal(data[16 * 4], f.data[16 * 4] / 2)
  assert.equal(data[112 * 4], f.data[112 * 4])
  const both = sceneMatte(f, classes, [2, 12])
  assert.ok(both.every((v) => v === 1))
})
test('NIMA scores normalized RGB images and grade recommendations respect editor limits', async () => {
  const suggestions = proposals({ ...initial, exposure: 3, temperature: -100 })
  assert.deepEqual(suggestions[0].patch, {})
  assert.equal(suggestions.length, 12)
  for (const { patch } of suggestions) {
    assert.ok((patch.exposure ?? 0) <= 3)
    assert.ok((patch.temperature ?? 0) >= -100)
  }
  const result = await infer(
    { task: 'rate', frames: [frame(224, 224)] },
    async (d, dims) => {
      assert.equal(d[0], -1)
      assert.deepEqual(dims, [1, 224, 224, 3])
      return Float32Array.of(0, 0, 0, 0, 0, 0.25, 0.75, 0, 0, 0)
    },
    noop,
  )
  assert.deepEqual(result.scores, [6.75])
})

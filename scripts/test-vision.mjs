// Exercise the browser WASM backend and packaged assets on the bundled demo.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import models from '../src/vision-models.json' with { type: 'json' }
import { infer, partBytes, gradeScene, sceneMatte } from '../src/vision.ts'
import { labels } from '../src/scene-labels.ts'
const runtime = createRequire(import.meta.url)('../node_modules/onnxruntime-web/dist/ort.wasm.min.js')
runtime.env.wasm.numThreads = 1
const photo = readFileSync('public/coast.png').toString('base64')
function frame(size) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' +
    size +
    '" height="' +
    size +
    '"><image width="100%" height="100%" preserveAspectRatio="none" xlink:href="data:image/png;base64,' +
    photo +
    '"/></svg>'
  return { width: size, height: size, data: new Uint8ClampedArray(new Resvg(svg).render().pixels) }
}
async function test(job) {
  const meta = models[job.task]
  const model = Buffer.concat(
    Array.from({ length: Math.ceil(meta.bytes / partBytes) }, (_, i) =>
      readFileSync('public/vision/' + meta.name + '.' + i),
    ),
  )
  assert.equal(createHash('sha256').update(model).digest('hex'), meta.sha)
  const s = await runtime.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] })
  try {
    return await infer(
      job,
      async (input, dims, mask) => {
        const feeds = { [s.inputNames[0]]: new runtime.Tensor('float32', input, dims) }
        if (mask) feeds.mask = new runtime.Tensor('float32', mask, [1, 1, 512, 512])
        const out = (await s.run(feeds))[s.outputNames[0]]
        const data = out.data.slice()
        out.dispose()
        Object.values(feeds).forEach((t) => t.dispose())
        return data
      },
      console.log,
    )
  } finally {
    await s.release()
  }
}
const normal = frame(224),
  dark = { ...normal, data: normal.data.map((v, i) => (i % 4 === 3 ? v : v * 0.24)) }
const { scores } = await test({ task: 'rate', frames: [normal, dark] })
assert.notEqual(scores[0], scores[1])
console.log('NIMA', scores)
const { classes } = await test({ task: 'scene', frame: frame(512) })
console.log(
  'Scene labels',
  Array.from(new Set(classes), (i) => labels[i]),
)
assert.ok(classes.includes(2) && new Set(classes).size > 1)
const sky = sceneMatte(normal, classes, [2])
const edited = gradeScene(normal, sky, { exposure: -1, warmth: 0, saturation: 0 })
assert.notDeepEqual(edited.data, normal.data)
const sharp = frame(188),
  blurred = { ...sharp, data: sharp.data.slice() }
for (let i = 0; i < 188 * 188; i++)
  for (let c = 0; c < 3; c++) {
    let sum = 0
    for (let j = -4; j <= 4; j++)
      sum += sharp.data[4 * (i - (i % 188) + Math.max(0, Math.min(187, (i % 188) + j))) + c]
    blurred.data[4 * i + c] = sum / 9
  }
const fixed = (await test({ task: 'deblur', frame: blurred })).frame
const mae = (f) => f.data.reduce((sum, x, i) => sum + Math.abs(x - sharp.data[i]), 0) / (188 * 188 * 3)
console.log('Motion correction, mean error before/after', mae(blurred), mae(fixed))
assert.ok(mae(fixed) < mae(blurred))
const large = (await test({ task: 'upscale', scale: 4, frame: sharp })).frame
assert.equal(large.width, 752)
assert.ok(large.data.some((v, i) => i % 4 !== 3 && v > 100))
console.log('Super-resolution', large.width, large.height)
const input = frame(512)
const mask = Uint8Array.from({ length: 512 * 512 }, (_, i) =>
  Math.abs((i % 512) - 210) < 44 && Math.abs(Math.floor(i / 512) - 253) < 46 ? 255 : 0,
)
const repaired = (await test({ task: 'remove', frame: input, mask })).frame
let count = 0
for (let i = 0; i < mask.length; i++)
  for (let c = 0; c < 3; c++) {
    const k = i * 4 + c
    if (input.data[k] !== repaired.data[k]) {
      assert.ok(mask[i])
      count++
    }
  }
assert.ok(count > 1000)
console.log('LaMa changed only painted pixels', count)

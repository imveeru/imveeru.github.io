import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import { depthInput, relativeDepth, dw, dh } from '../src/depth-input.ts'
import { pack, unpack, core } from '../src/ffd.ts'
env.wasm.numThreads = 1
const asset = (n) => readFileSync('public/model/' + n)
const bytes = Buffer.concat(['00', '01', '02'].map((n) => asset('dp2.part' + n)))
assert.equal(
  createHash('sha256').update(bytes).digest('hex'),
  'a558cfcdddcb5fbafee94af658ec7f4b5608fd023d9b336cec2a3fea4ac09c41',
)
const depth = await InferenceSession.create(new Uint8Array(bytes))
const width = dw,
  height = 427
const photo = new Uint8ClampedArray(readFileSync(0))
assert.equal(photo.length, width * height * 4, 'Expected a 640x427 RGBA photo on stdin')
const prediction = await depth.run({
  pixel_values: new Tensor('float32', depthInput({ width, height, data: photo }), [1, 3, dh, dw]),
  f_px: new Tensor('float32', Float32Array.of(dw), [1]),
})
const values = relativeDepth(prediction.depth_meters.data, width, height)
assert.ok(values.every(Number.isFinite))
const mean = (row) => values.slice(row * width, (row + 1) * width).reduce((sum, n) => sum + n, 0) / width
console.log('Depth Pro 2 inverse depth, sky vs foreground', mean(50), mean(400))
assert.ok(mean(50) < mean(400))
await depth.release()
const net = await InferenceSession.create(new Uint8Array(asset('ffdnet.onnx')))
let seed = 20
const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
const data = Uint8ClampedArray.from({ length: 4 * (core + 19) * 97 }, (_, i) =>
  i % 4 === 3 ? 255 : 120 + (random() - 0.5) * 60,
)
const frame = { width: core + 19, height: 97, data },
  output = { ...frame, data: data.slice() }
for (const x of [0, core]) {
  const { clean } = await net.run({ packed: new Tensor('float32', pack(frame, 18, x, 0), [1, 16, 128, 128]) })
  unpack(clean.data, output, x, 0)
}
const rmse = (d) =>
  Math.sqrt((d.reduce((a, v, i) => a + (i % 4 === 3 ? 0 : (v - 120) ** 2), 0) * 4) / d.length / 3)
console.log('FFDNet synthetic noise RMSE, before vs after', rmse(data), rmse(output.data))
assert.ok(rmse(output.data) < rmse(data) * 0.5)
await net.release()

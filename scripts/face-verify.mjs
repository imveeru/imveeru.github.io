import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { FaceLandmarker, FilesetResolver } from '../public/face/vision_bundle.mjs'

const read = filename => readFileSync(new URL('../public/face/' + filename, import.meta.url))
assert.equal(createHash('sha256').update(read('face_landmarker.task')).digest('hex'),
  '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff')
assert.equal(typeof FaceLandmarker.createFromOptions, 'function')
for (const name of ['vision_wasm_internal', 'vision_wasm_nosimd_internal']) {
  assert.ok(read(name + '.js').length)
  assert.ok(WebAssembly.validate(read(name + '.wasm')))
}
const paths = await FilesetResolver.forVisionTasks('/face')
for (const path of [paths.wasmLoaderPath, paths.wasmBinaryPath]) {
  assert.ok(path.startsWith('/face/'))
  assert.ok(read(path.slice('/face/'.length)).length)
}
console.log('Verified the Face Landmarker task, local loader paths, JS API and both WASM modules.')

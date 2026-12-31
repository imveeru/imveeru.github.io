import * as tf from '@tensorflow/tfjs-core'
import { loadGraphModel } from '@tensorflow/tfjs-converter'
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm'
import wasm from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url'
import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url'
import threads from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url'
import { analyze, type Frame } from './grade'
async function load() {
  const local = (s: string) => new URL(s, self.location.href).href
  setWasmPaths({
    'tfjs-backend-wasm.wasm': local(wasm),
    'tfjs-backend-wasm-simd.wasm': local(simd),
    'tfjs-backend-wasm-threaded-simd.wasm': local(threads),
  })
  if (!(await tf.setBackend('wasm'))) throw Error('WASM unavailable')
  return loadGraphModel(new URL(import.meta.env.BASE_URL + 'model/model.json', self.location.origin).href)
}
const network = load()
self.onmessage = async ({ data }: { data: { frame: Frame; id: number } }) => {
  const { frame, id } = data
  try {
    const model = await network
    const out = tf.tidy(() => {
      const input = tf.expandDims(tf.browser.fromPixels(frame as ImageData), 0)
      return model.execute(input) as tf.Tensor
    })
    try {
      self.postMessage({ id, result: analyze(frame, (await out.data()) as Int32Array) })
    } finally {
      out.dispose()
    }
  } catch (e) {
    console.error(e)
    self.postMessage({ id, result: analyze(frame) })
  }
}

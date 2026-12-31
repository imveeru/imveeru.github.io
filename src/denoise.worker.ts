import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm'
import { core, pack, unpack } from './ffd'
import type { Frame } from './grade'
env.wasm.numThreads = 1
env.wasm.wasmPaths = self.location.origin + import.meta.env.BASE_URL + 'model/'
self.onmessage = async ({ data: { frame, sigma } }: { data: { frame: Frame; sigma: number } }) => {
  try {
    const model = await InferenceSession.create(import.meta.env.BASE_URL + 'model/ffdnet.onnx', {
      executionProviders: ['wasm'],
    })
    const output = { ...frame, data: frame.data.slice() }
    const total = Math.ceil(frame.width / core) * Math.ceil(frame.height / core)
    let done = 0
    for (let y = 0; y < frame.height; y += core)
      for (let x = 0; x < frame.width; x += core) {
        const input = new Tensor('float32', pack(frame, sigma, x, y), [1, 16, 128, 128])
        const { clean } = await model.run({ packed: input })
        unpack(clean.data as Float32Array, output, x, y)
        clean.dispose()
        input.dispose()
        self.postMessage({ progress: Math.round((++done / total) * 100) })
      }
    self.postMessage({ pixels: output.data }, { transfer: [output.data.buffer] })
  } catch (e) {
    console.error(e)
    self.postMessage({ error: true })
  }
}

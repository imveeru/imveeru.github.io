import { refine } from './refine'
import { depthInput, relativeDepth, dw, dh } from './depth-input'
import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm'
import type { Frame } from './grade'
env.wasm.numThreads = 1
env.wasm.wasmPaths = self.location.origin + import.meta.env.BASE_URL + 'model/'
self.onmessage = async ({ data: { input, guide } }: { data: { input: Frame; guide: Frame } }) => {
  try {
    const pieces = await Promise.all(
      ['00', '01', '02'].map(async (id) => {
        const response = await fetch(import.meta.env.BASE_URL + 'model/dp2.part' + id)
        if (!response.ok) throw Error('Missing Depth Pro 2 weights')
        return response.arrayBuffer()
      }),
    )
    self.postMessage({ stage: 1 })
    const session = await InferenceSession.create(new Uint8Array(await new Blob(pieces).arrayBuffer()), {
      executionProviders: ['wasm'],
    })
    // A fixed nominal focal length cancels in relative inverse-depth normalization.
    self.postMessage({ stage: 2 })
    const result = await session.run({
      pixel_values: new Tensor('float32', depthInput(input), [1, 3, dh, dw]),
      f_px: new Tensor('float32', Float32Array.of(dw), [1]),
    })
    self.postMessage({ stage: 3 })
    const raw = relativeDepth(result.depth_meters.data as Float32Array, input.width, input.height)
    const depth = refine(raw, input.width, input.height, guide)
    self.postMessage(depth, { transfer: [depth.map.buffer] })
  } catch (error) {
    console.error(error)
    self.postMessage(null)
  }
}

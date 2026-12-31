import gpuKernel from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url'
import { infer, partBytes, type Job, type Predict, type Task } from './vision'
import models from './vision-models.json'
import type { Tensor } from 'onnxruntime-web/wasm'

function progress(status: string) {
  self.postMessage({ status })
}
async function load(task: Task) {
  const meta = models[task],
    data = new Uint8Array(meta.bytes)
  const cache = await self.caches?.open('iris-vision-v1').catch(() => undefined)
  const count = Math.ceil(meta.bytes / partBytes)
  const read = async (i: number) => {
    const path = import.meta.env.BASE_URL + 'vision/' + meta.name + '.' + i
    const hit = await cache?.match(path).catch(() => undefined)
    const response = hit ?? (await fetch(path))
    if (!response.ok) throw Error('Could not load the model. Reconnect and retry.')
    const part = new Uint8Array(await response.arrayBuffer())
    if (part.byteLength !== Math.min(partBytes, meta.bytes - i * partBytes))
      throw Error('Incomplete model download. Reconnect and retry.')
    data.set(part, i * partBytes)
    if (cache && !hit) await cache.put(path, new Response(part)).catch(() => {})
  }
  for (let i = 0; i < count; i++) {
    progress('Loading model · ' + (i + 1) + ' / ' + count)
    await read(i)
  }
  const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
  if (sha !== meta.sha) {
    if (cache)
      await Promise.all(
        Array.from({ length: count }, (_, i) =>
          cache.delete(import.meta.env.BASE_URL + 'vision/' + meta.name + '.' + i),
        ),
      )
    throw Error('Model integrity check failed. Please retry.')
  }
  return data
}

self.onmessage = async ({ data: { job, gpu } }: { data: { job: Job; gpu: boolean } }) => {
  try {
    const model = await load(job.task)
    const ort = gpu ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm')
    ort.env.wasm.numThreads = 1
    ort.env.wasm.wasmPaths = gpu
      ? {
          wasm: new URL(gpuKernel, self.location.origin).href,
          mjs: self.location.origin + import.meta.env.BASE_URL + 'vision/ort-wasm-simd-threaded.jsep.mjs',
        }
      : self.location.origin + import.meta.env.BASE_URL + 'model/'
    progress(gpu ? 'Starting WebGPU…' : 'Preparing model…')
    const session = await ort.InferenceSession.create(model, {
      executionProviders: gpu ? ['webgpu', 'wasm'] : ['wasm'],
    })
    const run: Predict = async (input, dims, mask) => {
      const feeds: Record<string, Tensor> = {
        [session.inputNames[0]]: new ort.Tensor('float32', input, dims),
      }
      if (mask) feeds.mask = new ort.Tensor('float32', mask, [1, 1, 512, 512])
      const results = await session.run(feeds)
      const out = results[session.outputNames[0]]
      const values = (out.data as Float32Array).slice()
      for (const t of [...Object.values(results), ...Object.values(feeds)]) t.dispose()
      return values
    }
    const result = await infer(job, run, progress)
    const transfer =
      'frame' in result ? [result.frame.data.buffer] : 'classes' in result ? [result.classes.buffer] : []
    self.postMessage({ result }, { transfer })
  } catch (e) {
    console.error(e)
    self.postMessage({
      error:
        e instanceof Error && e.message.length < 130
          ? e.message
          : 'Could not run this model. Try a smaller photo or free some memory.',
    })
  }
}

import { fitDepth } from './depth-input'
const cleanup =
  typeof FinalizationRegistry !== 'undefined'
    ? new FinalizationRegistry<string>((url) => URL.revokeObjectURL(url))
    : null
import { analyze, type Analysis, type Depth } from './grade'
import { isRaw, decodeRaw, rawExtensions, type RawOptions } from './raw'
export const formats = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/bmp',
  'image/gif',
  '.tif',
  '.tiff',
  '.heic',
  '.heif',
  ...rawExtensions.map((x) => '.' + x),
].join(',')
export type Photo = {
  original?: Photo
  denoiseSource?: Photo
  sigma?: number
  name: string
  img: HTMLImageElement
  raw?: File
  options?: RawOptions
}
async function decodeStill(file: File) {
  const input = await file.arrayBuffer()
  let rgba: Uint8Array | Uint8ClampedArray, w: number, h: number
  if (/\.tiff?$/i.test(file.name)) {
    const tiff = await import('utif')
    const first = tiff.decode(input)[0]
    if (!first) throw Error('TIFF does not contain a readable image.')
    tiff.decodeImage(input, first)
    rgba = tiff.toRGBA8(first)
    w = first.width
    h = first.height
  } else {
    const decoded = await (await import('heic-decode')).default({ buffer: new Uint8Array(input) })
    rgba = decoded.data
    w = decoded.width
    h = decoded.height
  }
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0)
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(Error('Image too large')))),
  )
}
export async function loadPhoto(file: File | string, name?: string, options?: RawOptions): Promise<Photo> {
  const raw = typeof file !== 'string' && isRaw(file) ? file : undefined
  const image = raw
    ? await decodeRaw(raw, options)
    : typeof file !== 'string' && /\.(tiff?|heic|heif)$/i.test(file.name)
      ? await decodeStill(file)
      : file
  const img = new Image(),
    url = typeof image === 'string' ? image : URL.createObjectURL(image)
  if (typeof image !== 'string') cleanup?.register(img, url)
  try {
    img.src = url
    await img.decode()
    return { img, name: typeof file === 'string' ? name! : file.name, raw, options }
  } catch {
    if (typeof image !== 'string') URL.revokeObjectURL(url)
    throw Error("The browser couldn't decode this file. Check its format and size.")
  }
}
export function size(img: HTMLImageElement, max: number, multiple = 1): [number, number] {
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const dim = (n: number) => Math.max(multiple, Math.round((n * scale) / multiple) * multiple)
  return [dim(img.naturalWidth), dim(img.naturalHeight)]
}
function frame(img: HTMLImageElement, depth = false) {
  const c = document.createElement('canvas')
  ;[c.width, c.height] = depth ? fitDepth(img.naturalWidth, img.naturalHeight) : size(img, 353)
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return ctx.getImageData(0, 0, c.width, c.height)
}
export function depthFor(
  img: HTMLImageElement,
  done: (d: Depth | null) => void,
  progress?: (stage: number) => void,
) {
  let worker: Worker | undefined
  let stopped = false
  function stop() {
    stopped = true
    worker?.terminate()
  }
  function finish(d: Depth | null) {
    if (stopped) return
    stop()
    done(d)
  }
  try {
    worker = new Worker(new URL('./depth.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<Depth | { stage: number } | null>) => {
      if (stopped) return
      if (data && 'stage' in data) progress?.(data.stage)
      else finish(data)
    }
    worker.onerror = worker.onmessageerror = () => finish(null)
    const c = document.createElement('canvas')
    ;[c.width, c.height] = size(img, 2048)
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const guide = ctx.getImageData(0, 0, c.width, c.height)
    worker.postMessage({ input: frame(img, true), guide }, [guide.data.buffer])
  } catch (error) {
    console.error(error)
    finish(null)
  }
  return stop
}
const cache = new WeakMap<HTMLImageElement, Promise<Analysis>>()
export function segment(img: HTMLImageElement) {
  let promise = cache.get(img)
  if (!promise) {
    promise = new Promise<Analysis>((resolve) => {
      const worker = new Worker(new URL('./segment.worker.ts', import.meta.url), { type: 'module' })
      const data = frame(img)
      worker.onmessage = (e) => {
        worker.terminate()
        resolve(e.data.result)
      }
      worker.onerror = () => {
        worker.terminate()
        resolve(analyze(data))
      }
      worker.postMessage({ id: 0, frame: data })
    })
    cache.set(img, promise)
  }
  return promise
}

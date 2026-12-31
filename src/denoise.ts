import { size, loadPhoto, type Photo } from './image'
export async function denoise(
  photo: Photo,
  sigma: number,
  report: (n: number) => void,
  signal?: AbortSignal,
): Promise<Photo> {
  const original = photo.denoiseSource ?? photo
  if (!sigma) return original
  const c = document.createElement('canvas')
  ;[c.width, c.height] = size(original.img, 4096)
  const ctx = c.getContext('2d')!
  ctx.drawImage(original.img, 0, 0, c.width, c.height)
  const frame = ctx.getImageData(0, 0, c.width, c.height)
  const worker = new Worker(new URL('./denoise.worker.ts', import.meta.url), { type: 'module' })
  const failed = Error('FFDNet could not denoise this photo. Check device memory or reload.')
  try {
    const pixels = await new Promise<Uint8ClampedArray<ArrayBuffer>>((resolve, reject) => {
      signal?.throwIfAborted()
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
      worker.onerror = () => reject(failed)
      worker.onmessage = ({ data }) => {
        if (data.error) reject(failed)
        else if (data.pixels) resolve(data.pixels)
        else report(data.progress)
      }
      worker.postMessage({ frame, sigma }, [frame.data.buffer])
    })
    signal?.throwIfAborted()
    ctx.putImageData(new ImageData(pixels, c.width, c.height), 0, 0)
    const file = await new Promise<File>((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(new File([b], 'clean.png', { type: 'image/png' })) : reject(failed))),
    )
    const { img } = await loadPhoto(file)
    return { ...original, img, original: original.original ?? original, denoiseSource: original, sigma }
  } finally {
    worker.terminate()
    c.width = c.height = 1
  }
}

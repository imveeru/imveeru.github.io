import { labFromBytes } from './color.ts'
import { distance } from './palette.ts'
import type { Frame } from './grade'

export type Skin = { width: number; height: number; map: Uint8Array; found: boolean }
export function skinMask(frame: Frame, face: Float32Array, body: Float32Array): Skin {
  const { width, height, data } = frame,
    n = width * height
  if (face.length !== n || body.length !== n) throw Error('Skin mask dimensions')
  const strength = (i: number) => Math.min(1, face[i] + body[i])
  const yes: number[] = [],
    no: number[] = []
  for (let i = 0; i < n; i++) {
    const p = strength(i)
    if (p > 0.82) yes.push(i)
    else if (p < 0.08) no.push(i)
  }
  const map = new Uint8Array(n)
  if (yes.length < Math.max(12, n * 0.0003)) return { width, height, map, found: false }
  const lab = (i: number) => labFromBytes(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
  // Balanced, spatially distributed examples from the current photograph.
  const points = [yes, no].flatMap((group, k) => {
    const count = Math.min(56, group.length)
    return Array.from({ length: count }, (_, i) => ({
      v: lab(group[Math.floor(((i + 0.5) * group.length) / count)]),
      label: 1 - k,
    }))
  })
  const distances = new Float64Array(5),
    votes = new Float64Array(5)
  for (let i = 0; i < n; i++) {
    const p = strength(i)
    if (p < 0.04) continue
    distances.fill(Infinity)
    votes.fill(0)
    const pixel = lab(i)
    for (const { v, label } of points) {
      const d = distance(pixel, v)
      if (d >= distances[4]) continue
      let j = 4
      while (j > 0 && distances[j - 1] > d) {
        distances[j] = distances[j - 1]
        votes[j] = votes[j - 1]
        j--
      }
      distances[j] = d
      votes[j] = label
    }
    let sum = 0,
      skin = 0
    for (let j = 0; j < 5; j++) {
      const weight = 1 / (0.00025 + distances[j])
      sum += weight
      skin += votes[j] * weight
    }
    // Retain the segmentation prior even when background colors overlap skin.
    const confidence = skin / sum
    const t = Math.max(0, Math.min(1, (p - 0.08 + 0.55 * (confidence - 0.5)) / 0.91))
    map[i] = Math.round(255 * t * t * (3 - 2 * t))
  }
  return { width, height, map, found: true }
}

const cache = new WeakMap<HTMLImageElement, Promise<Skin>>()
export async function skinScanner() {
  const path = import.meta.env.BASE_URL + 'face/vision_bundle.mjs'
  const { ImageSegmenter, FilesetResolver } = await import(/* @vite-ignore */ path)
  const segmenter = await ImageSegmenter.createFromOptions(
    await FilesetResolver.forVisionTasks(import.meta.env.BASE_URL + 'face'),
    {
      baseOptions: { modelAssetPath: import.meta.env.BASE_URL + 'face/selfie.tflite', delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    },
  )
  const c = document.createElement('canvas')
  function scan(image: HTMLImageElement | HTMLVideoElement, max = 512) {
    const w = image instanceof HTMLVideoElement ? image.videoWidth : image.naturalWidth
    const h = image instanceof HTMLVideoElement ? image.videoHeight : image.naturalHeight
    const ratio = Math.min(1, max / Math.max(w, h))
    c.width = Math.max(1, Math.round(w * ratio))
    c.height = Math.max(1, Math.round(h * ratio))
    const ctx = c.getContext('2d')!
    ctx.drawImage(image, 0, 0, c.width, c.height)
    const output = segmenter.segment(c)
    try {
      const masks = output.confidenceMasks
      return skinMask(
        ctx.getImageData(0, 0, c.width, c.height),
        masks[3].getAsFloat32Array(),
        masks[2].getAsFloat32Array(),
      )
    } finally {
      output.close()
    }
  }
  return { scan, close: () => segmenter.close() }
}
async function infer(image: HTMLImageElement) {
  const scanner = await skinScanner()
  try {
    return scanner.scan(image)
  } finally {
    scanner.close()
  }
}
export function skinFor(image: HTMLImageElement) {
  let task = cache.get(image)
  if (!task) {
    task = infer(image).catch((e) => {
      cache.delete(image)
      throw e
    })
    cache.set(image, task)
  }
  return task
}

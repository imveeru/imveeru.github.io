import type { Frame, Params } from './grade'
import { refine } from './refine.ts'
import type models from './vision-models.json'

export type Task = keyof typeof models
export type Job =
  | { task: 'deblur'; frame: Frame }
  | { task: 'upscale'; frame: Frame; scale: 2 | 4 }
  | { task: 'scene'; frame: Frame }
  | { task: 'remove'; frame: Frame; mask: Uint8Array }
  | { task: 'rate'; frames: Frame[] }
export type Result = { frame: Frame } | { classes: Uint8Array } | { scores: number[] }
export type Predict = (input: Float32Array, shape: number[], mask?: Float32Array) => Promise<Float32Array>
export type Grade = { exposure: number; warmth: number; saturation: number }
export const flatGrade: Grade = { exposure: 0, warmth: 0, saturation: 0 }
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
export const partBytes = 12 * 1024 * 1024

// Candidates are rendered by the same pipeline as the final edit. Include the original
// in the ranking so that we never force a lower-scoring adjustment.
export function proposals(p: Params) {
  type Adjustment =
    | 'exposure'
    | 'contrast'
    | 'highlights'
    | 'shadows'
    | 'vibrance'
    | 'saturation'
    | 'vignette'
    | 'temperature'
    | 'tint'
  const choices: [string, Partial<Pick<Params, Adjustment>>][] = [
    ['Current edit', {}],
    ['Lift shadows', { shadows: 25, exposure: 0.2 }],
    ['Deepen blacks', { contrast: 16, shadows: -12 }],
    ['Soft contrast', { contrast: -15, highlights: -15, shadows: 10 }],
    ['Recover highlights', { highlights: -28, exposure: -0.3 }],
    ['Warmer light', { temperature: 17, vibrance: 7 }],
    ['Cooler light', { temperature: -15, tint: 4 }],
    ['Quiet color', { saturation: -26, contrast: 8 }],
    ['Vivid color', { vibrance: 25, saturation: 8 }],
    ['Monochrome', { saturation: -200, contrast: 18 }],
    ['Bright and airy', { exposure: 0.5, contrast: -8, highlights: -20 }],
    ['Low key', { exposure: -0.6, contrast: 10, vignette: 16 }],
  ]
  return choices.map(([name, delta]) => {
    const patch: Partial<Params> = {}
    for (const [k, n] of Object.entries(delta)) {
      const key = k as Adjustment
      patch[key] =
        key === 'exposure'
          ? clamp(Math.round((p[key] + n) * 10) / 10, -3, 3)
          : clamp(p[key] + n, key === 'vignette' ? 0 : -100, 100)
    }
    return { name, patch }
  })
}

function reflect(i: number, n: number) {
  if (n <= 1) return 0
  const p = 2 * n - 2,
    v = ((i % p) + p) % p
  return v < n ? v : p - v
}
function tile(f: Frame, left: number, top: number, s: number) {
  const d = new Float32Array(3 * s * s)
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const i = (reflect(y + top, f.height) * f.width + reflect(x + left, f.width)) * 4
      for (let c = 0; c < 3; c++) d[c * s * s + y * s + x] = f.data[i + c] / 255
    }
  return d
}
function stable(d: Float32Array, src: Float32Array) {
  let total = 0
  for (let i = 0; i < d.length; i++) {
    if (!Number.isFinite(d[i]) || Math.abs(d[i]) > 3) return false
    total += Math.abs(d[i] - src[i])
  }
  return total / d.length < 0.18
}
function antiAlias(input: Float32Array, s: number) {
  return input.map((v, i) =>
    i % s === 0 || i % s === s - 1 || i % (s * s) < s || i % (s * s) >= s * (s - 1)
      ? v
      : (4 * v + input[i - 1] + input[i + 1] + input[i - s] + input[i + s]) / 8,
  )
}
export function allowedScale(w: number, h: number, scale: 2 | 4) {
  return Math.max(w, h) * scale <= 8192 && w * h * scale * scale <= 32 * 1024 * 1024
}
type Progress = (text: string) => void
async function restore(job: Extract<Job, { task: 'upscale' | 'deblur' }>, run: Predict, report: Progress) {
  const f = job.frame,
    up = job.task === 'upscale',
    scale = up ? job.scale : 1
  if (up && !allowedScale(f.width, f.height, job.scale))
    throw Error('This image is too large for that scale.')
  const width = f.width * scale,
    height = f.height * scale,
    data = new Uint8ClampedArray(width * height * 4)
  const s = 256,
    core = up ? 188 : 192,
    halo = (s - core) / 2,
    overlap = up ? 0 : 24,
    stride = core - overlap
  const count = (d: number) => 1 + Math.ceil(Math.max(0, d - core) / stride)
  const total = count(f.width) * count(f.height)
  // Discard Real-ESRGAN's 34 convolution border pixels. For NAFNet,
  // feather adjacent predictions because attention is local to a tile.
  const weights = up ? null : new Float32Array(width * core)
  // Only adjacent tile rows can overlap. Reuse their accumulation buffers.
  const acc = up ? null : new Float32Array(width * core * 3)
  let done = 0
  for (let y = 0; y < count(f.height); y++) {
    for (let x = 0; x < count(f.width); x++) {
      const left = x * stride,
        top = y * stride
      const input = tile(f, left - halo, top - halo, s)
      report((up ? 'Upscaling' : 'Correcting motion') + ' · ' + (done + 1) + ' / ' + total)
      let out = await run(input, [1, 3, s, s])
      if (!up && !stable(out, input)) {
        out = await run(antiAlias(input, s), [1, 3, s, s])
        if (!stable(out, input)) throw Error('NAFNet could not produce a stable correction on this photo.')
      }
      const side = up ? s * 4 : s
      if (out.length !== side * side * 3) throw Error('Unexpected model dimensions')
      const step = up ? 4 / scale : 1
      for (let j = 0; j < Math.min(core, f.height - top) * scale; j++)
        for (let i = 0; i < Math.min(core, f.width - left) * scale; i++) {
          const k = (top * scale + j) * width + left * scale + i
          const p = (halo * (up ? 4 : 1) + j * step) * side + halo * (up ? 4 : 1) + i * step
          const weight = up
            ? 1
            : Math.min(1, (i + 1) / (overlap + 1), (core - i) / (overlap + 1)) *
              Math.min(1, (j + 1) / (overlap + 1), (core - j) / (overlap + 1))
          const local = j * width + left + i
          if (weights) weights[local] += weight
          for (let c = 0; c < 3; c++) {
            const a = p + c * side * side
            const value =
              step === 1 ? out[a] : (out[a] + out[a + 1] + out[a + side] + out[a + side + 1]) * 0.25
            if (!Number.isFinite(value)) throw Error('Invalid restoration output')
            if (acc) acc[3 * local + c] += weight * value
            else data[4 * k + c] = 255 * value
          }
          data[4 * k + 3] =
            f.data[(Math.floor(k / width / scale) * f.width + Math.floor((k % width) / scale)) * 4 + 3]
        }
      done++
    }
    if (acc && weights) {
      const offset = y * stride * width
      const rows = y === count(f.height) - 1 ? height - y * stride : stride
      for (let k = 0; k < rows * width; k++)
        for (let c = 0; c < 3; c++) data[4 * (offset + k) + c] = (255 * acc[3 * k + c]) / weights[k]
      weights.copyWithin(0, stride * width)
      acc.copyWithin(0, 3 * stride * width)
      weights.fill(0, overlap * width)
      acc.fill(0, 3 * overlap * width)
    }
  }
  return { frame: { width, height, data } }
}

function bilinear(d: Float32Array, w: number, x: number, y: number, base: number) {
  x = clamp(x, 0, w - 1)
  y = clamp(y, 0, w - 1)
  const i = Math.floor(x),
    j = Math.floor(y),
    p = base + j * w + i,
    a = i === w - 1 ? 0 : 1,
    b = j === w - 1 ? 0 : w
  const u = x - i,
    v = y - j
  return (d[p] * (1 - u) + d[p + a] * u) * (1 - v) + (d[p + b] * (1 - u) + d[p + b + a] * u) * v
}
async function remove(f: Frame, mask: Uint8Array, run: Predict, report: Progress) {
  const { width: w, height: h } = f
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0,
    n = 0
  for (let i = 0; i < w * h; i++)
    if (mask[i]) {
      const x = i % w,
        y = Math.floor(i / w)
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
      n++
    }
  if (!n || n > 0.8 * w * h) throw Error('Paint the object and leave some background unpainted.')
  // Include surrounding context while spending the model's fixed 512 pixels on the repair.
  const s = 512,
    side = Math.min(Math.max(w, h), Math.max(512, Math.ceil(1.65 * Math.max(x1 - x0 + 1, y1 - y0 + 1))))
  const origin = (mid: number, len: number) =>
    side > len ? Math.floor((len - side) / 2) : clamp(Math.round(mid - side / 2), 0, len - side)
  const left = origin((x0 + x1) / 2, w),
    top = origin((y0 + y1) / 2, h),
    ratio = side / s
  const input = new Float32Array(3 * s * s),
    matte = new Float32Array(s * s)
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const k = y * s + x,
        p =
          reflect(top + Math.floor((y + 0.5) * ratio), h) * w +
          reflect(left + Math.floor((x + 0.5) * ratio), w)
      for (let c = 0; c < 3; c++) input[c * s * s + k] = f.data[4 * p + c] / 255
      if (mask[p]) matte[k] = 1
    }
  // Conservative rasterization keeps thin brush strokes in large crops.
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++)
      if (mask[y * w + x]) matte[Math.floor((y - top) / ratio) * s + Math.floor((x - left) / ratio)] = 1
  const expanded = matte.slice()
  for (let i = 0; i < matte.length; i++)
    if (matte[i])
      for (let y = -2; y <= 2; y++)
        for (let x = -2; x <= 2; x++) if ((i % s) + x >= 0 && (i % s) + x < s) expanded[i + y * s + x] = 1
  report('Reconstructing the background…')
  const result = await run(input, [1, 3, s, s], expanded)
  if (result.length !== 3 * s * s) throw Error('Unexpected inpainting dimensions')
  const data = f.data.slice()
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * w + x,
        a = mask[i] / 255
      if (!a) continue
      for (let c = 0; c < 3; c++) {
        const k = 4 * i + c,
          v = bilinear(result, s, (x - left + 0.5) / ratio - 0.5, (y - top + 0.5) / ratio - 0.5, c * s * s)
        if (!Number.isFinite(v)) throw Error('Invalid inpainting output')
        data[k] += a * (v - data[k])
      }
    }
  return { frame: { width: w, height: h, data } }
}

export function sceneMatte(f: Frame, classes: Uint8Array, selected: number[]) {
  const ids = new Set(selected)
  const raw = Float32Array.from(classes, (id) => (ids.has(id) ? 1 : 0))
  return refine(raw, 128, 128, f).map
}
export function gradeScene(f: Frame, matte: Float32Array, grade: Grade, show = false): Frame {
  const data = f.data.slice(),
    gain = 2 ** grade.exposure,
    sat = 1 + grade.saturation / 100
  const red = gain * 2 ** (grade.warmth / 200),
    blue = gain * 2 ** (-grade.warmth / 200)
  for (let i = 0; i < matte.length; i++) {
    const a = clamp(matte[i], 0, 1),
      p = 4 * i
    if (!a) continue
    const r = data[p],
      g = data[p + 1],
      b = data[p + 2],
      l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    if (show) {
      data[p] += a * 0.6 * (255 - r)
      data[p + 1] += a * 0.6 * (100 - g)
      data[p + 2] += a * 0.6 * (50 - b)
      continue
    }
    data[p] += a * ((l + (r - l) * sat) * red - r)
    data[p + 1] += a * ((l + (g - l) * sat) * gain - g)
    data[p + 2] += a * ((l + (b - l) * sat) * blue - b)
  }
  return { ...f, data }
}

export async function infer(job: Job, run: Predict, report: Progress): Promise<Result> {
  if (job.task === 'rate') {
    const scores: number[] = []
    for (const f of job.frames) {
      report('Assessing edit ' + (scores.length + 1) + ' / ' + job.frames.length)
      const input = new Float32Array(224 * 224 * 3)
      for (let i = 0; i < input.length; i++) input[i] = f.data[4 * Math.floor(i / 3) + (i % 3)] / 127.5 - 1
      const dist = await run(input, [1, 224, 224, 3])
      const score = dist.reduce((t, x, i) => t + x * (i + 1), 0)
      if (dist.length !== 10 || !Number.isFinite(score) || score < 0.99 || score > 10.01)
        throw Error('Invalid NIMA score')
      scores.push(score)
    }
    return { scores }
  }
  if (job.task === 'scene') {
    report('Finding regions…')
    const n = 512 * 512,
      input = new Float32Array(3 * n)
    for (let c = 0; c < 3; c++)
      for (let i = 0; i < n; i++)
        input[c * n + i] =
          (job.frame.data[i * 4 + c] / 255 - [0.485, 0.456, 0.406][c]) / [0.229, 0.224, 0.225][c]
    const logits = await run(input, [1, 3, 512, 512])
    const classes = new Uint8Array(128 * 128)
    if (logits.length !== 150 * classes.length) throw Error('Unexpected scene dimensions')
    for (let i = 0; i < classes.length; i++) {
      let best = -Infinity
      for (let c = 0; c < 150; c++) {
        const v = logits[c * classes.length + i]
        if (v > best) {
          best = v
          classes[i] = c
        }
      }
      if (!Number.isFinite(best)) throw Error('Invalid scene output')
    }
    return { classes }
  }
  if (job.task === 'remove') return remove(job.frame, job.mask, run, report)
  return restore(job, run, report)
}

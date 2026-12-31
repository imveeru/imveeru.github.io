import type { Space } from './space'
import { labFromBytes, pcaMap } from './color.ts'
import profiles from '../public/films/stocks.json' with { type: 'json' }
export const stocks = [
  {
    name: 'Original',
    id: 'original',
    fullName: 'Unprocessed color',
    iso: 100,
    type: 'original',
    paper: '',
    antihalation: 'strong',
  },
  ...profiles,
]
export const neutral = {
  stock: 0,
  skin: 0,
  strength: 100,
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
  vibrance: 0,
  grain: 0,
  grainSize: 45,
  blades: 9,
  boost: 0,
  halation: 0,
  fade: 0,
  vignette: 0,
  aperture: 5,
  shutter: 6,
  iso: 2,
  focal: 3,
  bokeh: 0,
  auto: 1,
  motion: 25,
  angle: 0,
  focusX: 50,
  focusY: 62,
  plane: -1,
  match: 85,
  tone: 70,
  regions: 80,
}
export type Params = typeof neutral & { space?: Space }
export type Control = keyof typeof neutral
export const initial: Params = {
  ...neutral,
  stock: 1,
  skin: 85,
  bokeh: 55,
  strength: 100,
  grain: 27,
  halation: 10,
  vignette: 8,
}
export const classes = [
  'Overall',
  'Sky',
  'Water',
  'Foliage',
  'Terrain',
  'People',
  'Vehicles',
  'Buildings',
  'Roads',
]
const groups = [
  [],
  [3],
  [22, 27, 61, 110, 114, 129],
  [5, 10, 18, 66, 74],
  [14, 17, 30, 35, 47, 69, 92, 96],
  [13],
  [21, 77, 81, 83, 91, 103, 104, 117, 128],
  [1, 2, 26, 49, 62],
  [7, 12, 52, 55],
]
const lookup = new Uint8Array(151)
groups.forEach((ids, k) => ids.forEach((i) => (lookup[i] = k)))
export type Frame = { width: number; height: number; data: Uint8ClampedArray }
type Region = { n: number; mean: number[]; dev: number[]; cov: number[] }
export type Analysis = { width: number; height: number; mask: Uint8Array; regions: Region[]; neural: boolean }
export function analyze(img: Frame, labels?: Int32Array): Analysis {
  const { width, height, data } = img
  if (labels && labels.length !== width * height) throw Error('Unexpected segmentation dimensions')
  const regions = classes.map(() => ({
    n: 0,
    mean: [0, 0, 0],
    dev: [0, 0, 0],
    cov: new Array<number>(9).fill(0),
  }))
  const mask = new Uint8Array(width * height)
  for (let p = 0; p < mask.length; p++) {
    const c = (mask[p] = labels ? lookup[labels[p]] || 0 : 0)
    const v = labFromBytes(data[4 * p], data[4 * p + 1], data[4 * p + 2])
    for (const i of c ? [0, c] : [0]) {
      const a = regions[i]
      a.n++
      for (let k = 0; k < 3; k++) {
        a.mean[k] += v[k]
        for (let j = 0; j < 3; j++) a.cov[3 * k + j] += v[k] * v[j]
      }
    }
  }
  for (const a of regions)
    if (a.n) {
      a.mean = a.mean.map((v) => v / a.n)
      a.cov = a.cov.map((v, i) => v / a.n - a.mean[Math.floor(i / 3)] * a.mean[i % 3])
      a.dev = a.mean.map((_, k) => Math.sqrt(Math.max(0, a.cov[4 * k])))
    }
  return { width, height, regions, mask, neural: !!labels }
}
const clamp = (x: number, l: number, h: number) => Math.max(l, Math.min(h, x))
// Classic uses channel spreads, PCA uses the full covariance. Small regions blend toward the global map.
export function transfer(src: Analysis, ref: Analysis, pca = false) {
  const matrix: number[] = []
  const scale: number[] = [],
    bias: number[] = [],
    matched: string[] = []
  for (let i = 0; i < classes.length; i++) {
    const a = src.regions[i],
      b = ref.regions[i]
    const weight = clamp((Math.min(a.n / src.mask.length, b.n / ref.mask.length) - 0.005) * 40, 0, 1)
    if (i && weight) matched.push(classes[i])
    const transform = pca ? pcaMap(a.cov, b.cov) : new Array<number>(9).fill(0)
    if (!pca)
      for (let k = 0; k < 3; k++) {
        const eps = k ? 0.025 : 0.08
        transform[4 * k] = clamp((b.dev[k] + eps) / (a.dev[k] + eps), 0.56, 1.68)
      }
    // GLSL consumes column-major matrices. Blend both the linear and
    // translation terms with the global transform for sparse regions.
    for (let col = 0; col < 3; col++)
      for (let row = 0; row < 3; row++) {
        const value = transform[3 * row + col]
        matrix.push(weight * value + (1 - weight) * (matrix[3 * col + row] ?? value))
      }
    for (let k = 0; k < 3; k++) {
      const shift = clamp(b.mean[k] - a.mean[k], k ? -0.14 : -0.38, k ? 0.14 : 0.38)
      const mapped = a.mean.reduce((sum, v, j) => sum + v * transform[3 * k + j], 0)
      const offset = shift + (a.mean[k] - mapped)
      scale.push(matrix[9 * i + 4 * k])
      bias.push(weight * offset + (1 - weight) * (bias[k] ?? offset))
    }
  }
  return { matrix, scale, bias, matched }
}
export type Recipe = ReturnType<typeof transfer>

export const apertures = [1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22]
export const shutters = [8000, 4000, 2000, 1000, 500, 320, 250, 125, 60, 30, 15, 8, 4, 2, 1]
export const sensitivities = [50, 100, 200, 400, 800, 1600, 3200, 6400, 12800]
export const lengths = [18, 24, 35, 50, 70, 85, 105, 135, 200]
export function camera(p: Params) {
  const aperture = apertures[p.aperture],
    shutter = shutters[p.shutter],
    iso = sensitivities[p.iso],
    focal = lengths[p.focal]
  // Reference frame f/4, 1/250, ISO 200. Auto compensates metering only.
  const ev = p.exposure + (p.auto ? 0 : Math.log2((iso / 200) * (250 / shutter) * (4 / aperture) ** 2))
  const blur = Math.min(0.052, (((0.009 * (focal / 50) ** 1.5 * 4) / aperture) * p.bokeh) / 55)
  const shake = Math.min(0.12, Math.max(0, 1 / shutter - 1 / 250) * p.motion * 0.006)
  return { ev, blur, shake, noise: Math.max(0, Math.sqrt(iso / 200) - 1) * 0.009 }
}
export type Depth = { width: number; height: number; map: Float32Array }
export function focalPlane(p: Params, d?: Depth) {
  if (p.plane >= 0) return p.plane / 100
  if (!d) return 0.5
  const x = Math.round(p.focusX * 0.01 * (d.width - 1)),
    y = Math.round(p.focusY * 0.01 * (d.height - 1))
  const values = []
  for (let i = Math.max(0, x - 1); i <= Math.min(x + 1, d.width - 1); i++)
    for (let j = Math.max(0, y - 1); j <= Math.min(y + 1, d.height - 1); j++)
      values.push(d.map[j * d.width + i])
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

import { mat3, quat } from 'gl-matrix'
import type { Depth } from './grade'

export type Pair = [number, number]
export const channels = [
  'Exposure',
  'Contrast',
  'Saturation',
  'Temperature',
  'Sharpness',
  'Film strength',
  'Grain',
] as const
export const flat = (): Pair[] => [
  [0, 0],
  [1, 0],
]
export const lampDefaults = {
  power: 0,
  x: 30,
  y: 24,
  height: 50,
  kelvin: 5500,
  gel: 0xffffff,
  beam: 0,
  gloss: 18,
  soft: 55,
  falloff: 50,
  shadow: 35,
  ambient: 0,
  rim: 0,
}
export const viewDefaults = { x: 0, y: 0, dolly: 0, yaw: 0, pitch: 0, roll: 0, pivot: 50, zoom: 100 }
export type Lamp = typeof lampDefaults
export type View = typeof viewDefaults
export type Space = { curves: Pair[][]; lamp: Lamp; view: View }
export const emptySpace: Space = { curves: channels.map(flat), lamp: lampDefaults, view: viewDefaults }
export const moved = (v: View) => !!(v.x || v.y || v.dolly || v.pitch || v.yaw || v.roll || v.zoom !== 100)
export const bent = (c: Pair[]) => c.some((p) => p[1] !== 0)
export const usesSpace = (s?: Space) => !!s && (moved(s.view) || !!s.lamp.power || s.curves.some(bent))
export function validSpace(s: Space) {
  const fits = (object: Record<string, number>, bounds: Record<string, Pair>) =>
    object &&
    Object.entries(bounds).every(
      ([key, [a, b]]) => Number.isFinite(object[key]) && object[key] >= a && object[key] <= b,
    )
  return (
    s &&
    fits(s.view, {
      x: [-100, 100],
      y: [-100, 100],
      dolly: [-100, 100],
      pitch: [-18, 18],
      yaw: [-18, 18],
      roll: [-15, 15],
      pivot: [0, 100],
      zoom: [100, 180],
    }) &&
    Number.isInteger(s.lamp?.gel) &&
    fits(s.lamp, {
      power: [0, 200],
      x: [-50, 150],
      y: [-50, 150],
      height: [5, 100],
      kelvin: [2000, 10000],
      gel: [0, 0xffffff],
      beam: [0, 100],
      gloss: [0, 100],
      soft: [0, 100],
      falloff: [0, 100],
      shadow: [0, 100],
      ambient: [-100, 100],
      rim: [0, 100],
    }) &&
    Array.isArray(s.curves) &&
    s.curves.length === channels.length &&
    s.curves.every(
      (row) =>
        Array.isArray(row) &&
        row.length >= 2 &&
        row.length <= 16 &&
        row.every(
          (point, i) =>
            Array.isArray(point) &&
            point.length === 2 &&
            point.every(Number.isFinite) &&
            Math.abs(point[1]) <= 1 &&
            (i === 0 ? point[0] === 0 : point[0] - row[i - 1][0] >= 0.0049) &&
            (i !== row.length - 1 || point[0] === 1),
        ),
    )
  )
}
// Monotone cubic Hermite interpolation. Turning points have a horizontal tangent.
export function evaluate(c: Pair[], z: number) {
  const last = c.length - 1
  let i = 0
  while (i < last - 1 && z > c[i + 1][0]) i++
  const slope = (j: number) => (c[j + 1][1] - c[j][1]) / (c[j + 1][0] - c[j][0])
  function tangent(j: number) {
    if (j === 0 || j === last) return slope(j ? last - 1 : 0)
    const a = slope(j - 1),
      b = slope(j)
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }
  const h = c[i + 1][0] - c[i][0],
    t = Math.min(1, Math.max(0, (z - c[i][0]) / h))
  return (
    (1 - t) ** 2 * ((1 + 2 * t) * c[i][1] + h * t * tangent(i)) +
    t * t * ((3 - 2 * t) * c[i + 1][1] - h * (1 - t) * tangent(i + 1))
  )
}
// Keep the rest of the frame neutral. End points become the peak when
// the sampled plane lies at an extreme of the measured depth range.
export function isolatePlane(z: number, amount: number): Pair[] {
  const x = z < 0.005 ? 0 : z > 0.995 ? 1 : z
  const anchors: Pair[] = [[x, amount]]
  if (x > 0) anchors.unshift([0, 0])
  if (x > 0.185) anchors.splice(1, 0, [x - 0.18, 0])
  if (x < 0.815) anchors.push([x + 0.18, 0])
  if (x < 1) anchors.push([1, 0])
  return anchors
}
export function curveTable(curves: Pair[][]) {
  const values = new Float32Array(256 * 8)
  curves.forEach((c, k) => {
    for (let i = 0; i < 256; i++) values[(k >> 2) * 1024 + i * 4 + (k % 4)] = evaluate(c, i / 255)
  })
  return values
}
export function sampleDepth(depth: Depth, x: number, y: number) {
  const { width: w, height: h, map } = depth
  const a = Math.max(0, Math.min(w - 1, x * w - 0.5)),
    b = Math.max(0, Math.min(h - 1, y * h - 0.5))
  const u = Math.floor(a),
    v = Math.floor(b),
    tx = a - u,
    ty = b - v
  const i = v * w + u,
    j = Math.min(w - 1, u + 1) + v * w,
    n = v === h - 1 ? 0 : w
  return (map[i] * (1 - tx) + map[j] * tx) * (1 - ty) + (map[i + n] * (1 - tx) + map[j + n] * tx) * ty
}
// A perspective camera rotates around its optical center. Recenter its principal
// ray, then translate in proportion to inverse depth relative to a locked plane.
export function viewpoint(v: View, w: number, h: number) {
  const extent: Pair = [w / Math.max(w, h), h / Math.max(w, h)]
  const shift: Pair = [(0.072 * v.x) / 100, (0.072 * v.y) / 100],
    dolly = (0.19 * v.dolly) / 100,
    pivot = v.pivot / 100
  const forward = mat3.fromQuat(mat3.create(), quat.fromEuler(quat.create(), v.pitch, v.yaw, v.roll))
  for (let i = 0; i < 9; i += 3) {
    forward[i] -= (forward[6] / forward[8]) * forward[i + 2]
    forward[i + 1] -= (forward[7] / forward[8]) * forward[i + 2]
  }
  const inverse = mat3.invert(mat3.create(), forward)!
  function ray(x: number, y: number, scale: number): Pair {
    const a = ((x - 0.5) * extent[0]) / scale,
      b = ((y - 0.5) * extent[1]) / scale
    const z = inverse[2] * a + inverse[5] * b + inverse[8]
    return [
      (inverse[0] * a + inverse[3] * b + inverse[6]) / (extent[0] * z),
      (inverse[1] * a + inverse[4] * b + inverse[7]) / (extent[1] * z),
    ]
  }
  function fits(scale: number) {
    for (const x of [0, 1])
      for (const y of [0, 1]) {
        const r = ray(x, y, scale)
        for (const z of [-pivot, 1 - pivot])
          for (let k = 0; k < 2; k++)
            if (Math.abs(r[k] * (1 - z * dolly) + shift[k] * z) > 0.500001) return false
      }
    return true
  }
  let lo = 1,
    hi = 1
  if (!fits(1)) {
    while (!fits(hi) && hi < 1024) hi *= 2
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2
      if (fits(mid)) hi = mid
      else lo = mid
    }
  }
  const zoom = (hi * v.zoom) / 100
  function project(x: number, y: number, d: number): Pair {
    const t = d - pivot
    const a = (x - 0.5 - shift[0] * t) * extent[0],
      b = (y - 0.5 - shift[1] * t) * extent[1],
      c = 1 - dolly * t
    const z = forward[2] * a + forward[5] * b + forward[8] * c
    return [
      0.5 + (zoom * (forward[0] * a + forward[3] * b + forward[6] * c)) / (z * extent[0]),
      0.5 + (zoom * (forward[1] * a + forward[4] * b + forward[7] * c)) / (z * extent[1]),
    ]
  }
  function source(x: number, y: number, depth: Depth): Pair {
    const [a, b] = ray(x, y, zoom)
    const dx = shift[0] - a * dolly,
      dy = shift[1] - b * dolly
    const u = 0.5 + a - pivot * dx,
      v = 0.5 + b - pivot * dy
    if (Math.abs(dx) + Math.abs(dy) < 1e-7) return [u, v]
    // March from near to far so the first visible surface wins, as in the shader.
    let low = 0,
      high = 1
    for (let i = 0; i <= 24; i++) {
      const z = 1 - i / 24
      if (sampleDepth(depth, u + dx * z, v + dy * z) >= z) {
        low = z
        break
      }
      high = z
    }
    for (let i = 0; i < 7; i++) {
      const z = (low + high) * 0.5
      if (sampleDepth(depth, u + dx * z, v + dy * z) >= z) low = z
      else high = z
    }
    return [u + dx * low, v + dy * low]
  }
  return { inverse, extent, shift, dolly, pivot, zoom, source, project }
}
export type Viewpoint = ReturnType<typeof viewpoint>

// Color filters multiply the lamp in linear light. Normalize daylight to a
// neutral 5500 K so a white gel preserves the existing studio white point.
export const hexColor = (rgb: number) => '#' + rgb.toString(16).padStart(6, '0')
export function lampTint(l: Lamp): [number, number, number] {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const warm = Math.max(0, (5500 - l.kelvin) / 3500),
    cool = Math.max(0, (l.kelvin - 5500) / 4500)
  const channel = (shift: number) => linear(((l.gel >> shift) & 255) / 255)
  return [
    channel(16) * (1 + 0.55 * warm - 0.44 * cool),
    channel(8) * (1 - 0.42 * warm - 0.12 * cool),
    channel(0) * (1 - 0.89 * warm + 0.7 * cool),
  ]
}

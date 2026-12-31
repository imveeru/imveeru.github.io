import { labFromBytes } from './color.ts'
import type { Frame } from './grade'
export type Triple = [number, number, number]
export type Cluster = { rgb: Triple; count: number; delta: Triple }
export const maxClusters = 9
export function hsl([r, g, b]: Triple): Triple {
  r /= 255
  g /= 255
  b /= 255
  const high = Math.max(r, g, b),
    low = Math.min(r, g, b),
    chroma = high - low,
    l = (high + low) / 2
  if (!chroma) return [0, 0, 100 * l]
  const h = high === r ? (g - b) / chroma : high === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4
  return [(h * 60 + 360) % 360, (100 * chroma) / (1 - Math.abs(2 * l - 1)), l * 100]
}
export function distance(a: number[], b: number[]) {
  return ((a[0] - b[0]) * 0.65) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
}
// Deterministic weighted k-means. Histogram bins preserve rare saturated
// accents without allocating one vector per pixel.
export function cluster(frame: Frame, limit = maxClusters) {
  const bins = new Map<number, number[]>()
  for (let i = 0; i < frame.data.length; i += 4) {
    const r = frame.data[i],
      g = frame.data[i + 1],
      b = frame.data[i + 2]
    const id = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    let bin = bins.get(id)
    if (!bin) {
      bin = [0, 0, 0, 0]
      bins.set(id, bin)
    }
    bin[0] += r
    bin[1] += g
    bin[2] += b
    bin[3]++
  }
  const points = Array.from(bins.values(), ([r, g, b, n]) => {
    const rgb = [Math.round(r / n), Math.round(g / n), Math.round(b / n)] as Triple
    return { rgb, lab: labFromBytes(...rgb), n }
  }).sort((a, b) => b.n - a.n)
  if (!points.length) return []
  let centers = [points[0].lab]
  while (centers.length < limit) {
    let best = 0,
      chosen: number[] | undefined
    for (const { lab, n } of points) {
      let d = Infinity
      for (const c of centers) d = Math.min(d, distance(lab, c))
      if (d < 0.0016) continue
      const merit = d * Math.sqrt(n)
      if (merit > best) {
        best = merit
        chosen = lab
      }
    }
    if (!chosen) break
    centers.push(chosen)
  }
  let result: Cluster[] = []
  for (let pass = 0; pass < 10; pass++) {
    const sums = centers.map(() => [0, 0, 0, 0, 0, 0, 0])
    for (const { n, rgb, lab } of points) {
      let d = Infinity,
        k = 0
      for (let i = 0; i < centers.length; i++) {
        const score = distance(lab, centers[i])
        if (score < d) {
          k = i
          d = score
        }
      }
      for (let c = 0; c < 3; c++) {
        sums[k][c] += n * lab[c]
        sums[k][3 + c] += n * rgb[c]
      }
      sums[k][6] += n
    }
    const used = sums.filter((s) => s[6])
    centers = used.map((s) => s.slice(0, 3).map((v) => v / s[6]))
    result = used.map((s) => ({
      rgb: s.slice(3, 6).map((v) => Math.round(v / s[6])) as Triple,
      count: s[6],
      delta: [0, 0, 0],
    }))
  }
  return result.sort((a, b) => b.count - a.count)
}
export function validPalette(v: unknown): v is Cluster[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.length <= maxClusters &&
    v.every(
      (c) =>
        Number.isSafeInteger(c?.count) &&
        c.count > 0 &&
        c.count <= 1e7 &&
        Array.isArray(c.rgb) &&
        c.rgb.length === 3 &&
        c.rgb.every((x: number) => Number.isInteger(x) && x >= 0 && x <= 255) &&
        Array.isArray(c.delta) &&
        c.delta.length === 3 &&
        c.delta.every((x: number, i: number) => Number.isFinite(x) && Math.abs(x) <= (i ? 100 : 180)),
    )
  )
}

import type { Frame, Depth } from './grade.ts'

// Smooth small steps on continuous surfaces at the native model scale.
// Reject samples on the other side of real depth jumps before upsampling.
function smooth(raw: Float32Array, w: number, h: number) {
  const tmp = new Float32Array(raw.length),
    result = new Float32Array(raw.length)
  const kernel = [1, 4, 6, 4, 1]
  for (const vertical of [false, true]) {
    const src = vertical ? tmp : raw,
      dst = vertical ? result : tmp
    for (let i = 0; i < raw.length; i++) {
      const axis = vertical ? Math.floor(i / w) : i % w
      let sum = 0,
        n = 0
      for (let j = -2; j <= 2; j++) {
        if (axis + j < 0 || axis + j >= (vertical ? h : w)) continue
        const z = src[i + j * (vertical ? w : 1)]
        const diff = (z - src[i]) / 0.022
        if (Math.abs(diff) > 3) continue
        const weight = kernel[j + 2] / (1 + diff * diff)
        sum += z * weight
        n += weight
      }
      dst[i] = sum / n
    }
  }
  return result
}

// Estimate a two-plane matte at depth discontinuities. Away from contours use
// bilinear interpolation. All distances here are inverse, increasing toward camera.
export function refine(raw: Float32Array, w: number, h: number, guide: Frame): Depth {
  const { width: W, height: H, data } = guide
  raw = smooth(raw, w, h)
  const map = new Float32Array(W * H)
  const sample = (x: number, y: number) =>
    raw[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]
  const dx = w / W,
    dy = h / H
  const probes: number[] = []
  for (const r of [1.6, 3.4, 5.8])
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      probes.push(Math.round((Math.cos(a) * r) / dx), Math.round((Math.sin(a) * r) / dy))
    }
  // Bounds for the narrow edge band, cached once per network texel.
  const bounds = new Float32Array(w * h * 2)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let lo = 1,
        hi = 0
      for (let y = -4; y <= 4; y += 2)
        for (let x = -4; x <= 4; x += 2) {
          const v = sample(i + x, j + y)
          lo = Math.min(lo, v)
          hi = Math.max(hi, v)
        }
      const q = (j * w + i) * 2
      bounds[q] = lo
      bounds[q + 1] = hi
    }
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) * dy - 0.5,
      j = Math.floor(v),
      fy = v - j
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) * dx - 0.5,
        i = Math.floor(u),
        fx = u - i
      const c =
        (sample(i, j) * (1 - fx) + sample(i + 1, j) * fx) * (1 - fy) +
        (sample(i, j + 1) * (1 - fx) + sample(i + 1, j + 1) * fx) * fy
      const k = (Math.round(v) * w + Math.round(u)) * 2
      const lo = bounds[k],
        hi = bounds[k + 1],
        span = hi - lo
      const index = y * W + x,
        p = index * 4
      let value = c
      if (span > 0.058) {
        let wa = 0,
          wb = 0,
          a = 0,
          b = 0,
          na = 0,
          nb = 0
        for (let t = 0; t < probes.length; t += 2) {
          const xx = x + probes[t],
            yy = y + probes[t + 1]
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue
          const d = raw[Math.floor((yy + 0.5) * dy) * w + Math.floor((xx + 0.5) * dx)]
          if (d > lo + 0.28 * span && d < hi - 0.28 * span) continue
          const q = 4 * (yy * W + xx),
            dr = data[q] - data[p],
            dg = data[q + 1] - data[p + 1],
            db = data[q + 2] - data[p + 2]
          const wgt = 1 / (1 + (dr * dr + 2 * dg * dg + db * db) / 900) ** 2
          if (d < lo + 0.28 * span) {
            wa += wgt
            a += wgt * d
            na++
          } else {
            wb += wgt
            b += wgt * d
            nb++
          }
        }
        if (wa > 0 && wb > 0) {
          const l = wa / na,
            r = wb / nb
          const alpha = r / (l + r)
          const trust =
            Math.min(1, Math.abs(2 * alpha - 1) * 1.35) *
            Math.min(1, (span - 0.058) * 12) *
            Math.min(1, (l + r) * 16)
          value += trust * (((1 - alpha) * a) / wa + (alpha * b) / wb - c)
        }
      }
      map[index] = Math.min(1, Math.max(0, value))
    }
  }
  // Resolve noisy votes only along the image surface. Two attenuated,
  // cross-bilateral passes remove probe-shaped ridges without expanding a silhouette.
  const tmp = new Float32Array(map.length)
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? tmp : map,
      dst = pass ? map : tmp
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x,
          p = i * 4
        let acc = src[i] * 2,
          n = 2
        const step = pass ? 1 : Math.min(3, Math.ceil(1 / dx))
        for (let j = -step; j <= step; j += step)
          for (let k = -step; k <= step; k += step) {
            if ((!j && !k) || x + k < 0 || x + k >= W || y + j < 0 || y + j >= H) continue
            const q = i + j * W + k,
              t = 4 * q
            const diff =
              Math.abs(data[p] - data[t]) +
              Math.abs(data[p + 1] - data[t + 1]) +
              Math.abs(data[p + 2] - data[t + 2])
            const weight =
              1 / (1 + (diff / 48) ** 2 + Math.min(1, diff / 32) * ((src[i] - src[q]) / 0.09) ** 2)
            acc += src[q] * weight
            n += weight
          }
        dst[i] = acc / n
      }
  }
  return { map, width: W, height: H }
}

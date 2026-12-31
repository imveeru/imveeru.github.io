import type { Frame } from './grade'

export const dw = 640,
  dh = 480
export function fitDepth(w: number, h: number) {
  const scale = Math.min(dw / w, dh / h)
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))] as const
}
// Extend edges into the padding without distorting portrait or panorama inputs.
export function depthInput(frame: Frame) {
  const { width: w, height: h, data } = frame
  const left = (dw - w) >> 1,
    top = (dh - h) >> 1,
    n = dw * dh
  const pixels = new Float32Array(n * 3)
  for (let y = 0; y < dh; y++)
    for (let x = 0; x < dw; x++) {
      const j = 4 * (Math.min(h - 1, Math.max(0, y - top)) * w + Math.min(w - 1, Math.max(0, x - left)))
      for (let k = 0; k < 3; k++) pixels[k * n + y * dw + x] = data[j + k] / 255
    }
  return pixels
}
// Network output is depth. A zero inverse depth (infinity) is valid sky.
export function relativeDepth(depth: Float32Array, w: number, h: number) {
  if (depth.length !== dw * dh) throw Error('Unexpected depth dimensions')
  const left = (dw - w) >> 1,
    top = (dh - h) >> 1
  const inverse = Float32Array.from({ length: w * h }, (_, i) => {
    const z = depth[(top + Math.floor(i / w)) * dw + left + (i % w)]
    if (Number.isNaN(z)) throw Error('Invalid depth')
    return z > 0 ? 1 / z : 0
  })
  const sorted = inverse.slice().sort(),
    lo = sorted[Math.floor(0.01 * w * h)],
    hi = sorted[Math.floor(0.99 * w * h)]
  if (!(hi > lo)) throw Error('No depth contrast')
  return inverse.map((v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo))))
}

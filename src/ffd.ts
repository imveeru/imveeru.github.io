import type { Frame } from './grade'
// FFDNet has twelve 3x3 convolutions at half resolution. Discard the
// full receptive-field margin so adjacent cores agree at every seam.
export const tile = 256,
  border = 24,
  core = tile - 2 * border,
  plane = 128 * 128
function reflect(x: number, n: number) {
  if (n === 1) return 0
  const span = 2 * (n - 1)
  return Math.abs(((((x + n - 1) % span) + span) % span) - (n - 1))
}
const location = (x: number, y: number) => ((y & 1) * 2 + (x & 1)) * plane + (y >> 1) * 128 + (x >> 1)
export function pack(frame: Frame, sigma: number, left: number, top: number) {
  const packed = new Float32Array(16 * plane)
  packed.fill(sigma / 255, 12 * plane)
  for (let y = 0; y < tile; y++) {
    const row = reflect(top + y - border, frame.height) * frame.width
    for (let x = 0; x < tile; x++) {
      const k = 4 * (row + reflect(left + x - border, frame.width)),
        q = location(x, y)
      for (let c = 0; c < 3; c++) packed[q + c * 4 * plane] = frame.data[k + c] / 255
    }
  }
  return packed
}
export function unpack(result: Float32Array, output: Frame, left: number, top: number) {
  if (result.length !== 12 * plane) throw Error('Unexpected FFDNet output')
  for (let y = 0; y < Math.min(core, output.height - top); y++)
    for (let x = 0; x < Math.min(core, output.width - left); x++) {
      const k = 4 * ((top + y) * output.width + left + x),
        q = location(x + border, y + border)
      for (let c = 0; c < 3; c++) output.data[k + c] = result[q + c * 4 * plane] * 255
    }
}

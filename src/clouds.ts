// A stationary optical-density field produced by independently throwing
// log-normal dye clouds on each emulsion. Periodic boundary conditions make
// every cloud continuous across the tile. Mip levels integrate subpixel grains.
export function clouds(size = 512, seed = 2971) {
  const a = new Float32Array(size * size * 4)
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return (seed + 0.5) / 4294967296
  }
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < size * size * 0.49; i++) {
      const x = random() * size,
        y = random() * size
      const sigma = Math.min(
        1.55,
        (c === 3 ? 0.76 : 0.57) *
          Math.exp(0.34 * Math.sqrt(-2 * Math.log(random())) * Math.cos(6.283185 * random())),
      )
      const amp = (0.75 + 0.5 * random()) / sigma
      const r = Math.ceil(2.6 * sigma)
      for (let j = Math.floor(y) - r; j <= y + r; j++)
        for (let k = Math.floor(x) - r; k <= x + r; k++) {
          const radius = ((k - x) ** 2 + (j - y) ** 2) / (2 * sigma * sigma)
          if (radius < 4)
            a[4 * (((j + size) % size) * size + ((k + size) % size)) + c] += amp * Math.exp(-radius)
        }
    }
  }
  const rgba = new Uint8ClampedArray(a.length)
  for (let c = 0; c < 4; c++) {
    let mean = 0,
      m2 = 0
    for (let i = c; i < a.length; i += 4) {
      mean += a[i]
      m2 += a[i] * a[i]
    }
    mean /= size * size
    const scale = 35 / Math.sqrt(m2 / (size * size) - mean * mean)
    for (let i = c; i < a.length; i += 4) rgba[i] = 128 + (a[i] - mean) * scale
  }
  return new Uint8Array(rgba.buffer)
}

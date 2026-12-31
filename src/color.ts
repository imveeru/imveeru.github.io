// The CPU analyzes thumbnails and sample points. The shaders use the same
// sRGB transfer curve and OKLab basis on full-size pixels.
const linear = Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
)
export function labFromBytes(red: number, green: number, blue: number) {
  const r = linear[red],
    g = linear[green],
    b = linear[blue]
  const l = Math.cbrt(0.41222147 * r + 0.53633254 * g + 0.05144599 * b)
  const m = Math.cbrt(0.2119035 * r + 0.68069955 * g + 0.10739696 * b)
  const s = Math.cbrt(0.08830246 * r + 0.28171884 * g + 0.6299787 * b)
  return [
    0.21045426 * l + 0.79361779 * m - 0.00407205 * s,
    1.9779985 * l - 2.42859221 * m + 0.45059371 * s,
    0.02590404 * l + 0.78277177 * m - 0.80867577 * s,
  ]
}

export const sampleLimit = 16
export type ColorSample = { rgb: [number, number, number]; protect: boolean }
export function validSamples(samples: unknown): samples is ColorSample[] {
  return (
    Array.isArray(samples) &&
    samples.length <= sampleLimit &&
    samples.every(
      (s) =>
        typeof s?.protect === 'boolean' &&
        Array.isArray(s.rgb) &&
        s.rgb.length === 3 &&
        s.rgb.every((v: number) => Number.isInteger(v) && v >= 0 && v <= 255),
    )
  )
}

// Symmetric eigendecomposition via Jacobi rotations. Columns of vectors
// are the principal axes. All 3x3 matrices here use row-major storage.
const identity = () => [1, 0, 0, 0, 1, 0, 0, 0, 1]
function multiply(a: number[], b: number[]) {
  return a.map((_, i) => {
    const row = i - (i % 3),
      col = i % 3
    return a[row] * b[col] + a[row + 1] * b[col + 3] + a[row + 2] * b[col + 6]
  })
}
function transpose(a: number[]) {
  return a.map((_, i) => a[(i % 3) * 3 + Math.floor(i / 3)])
}
function spectral(a: number[], transform: (v: number) => number) {
  let vectors = identity()
  for (let sweep = 0; sweep < 10; sweep++) {
    let changed = false
    for (const [i, j] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      const off = a[3 * i + j]
      if (Math.abs(off) < 1e-13) continue
      const angle = 0.5 * Math.atan2(2 * off, a[3 * i + i] - a[3 * j + j])
      const rotate = identity()
      rotate[3 * i + i] = rotate[3 * j + j] = Math.cos(angle)
      rotate[3 * j + i] = Math.sin(angle)
      rotate[3 * i + j] = -Math.sin(angle)
      a = multiply(transpose(rotate), multiply(a, rotate))
      vectors = multiply(vectors, rotate)
      changed = true
    }
    if (!changed) break
  }
  const diag = a.map((v, i) => (i % 4 === 0 ? transform(Math.max(0, v)) : 0))
  return multiply(multiply(vectors, diag), transpose(vectors))
}

// Symmetric Gaussian transport. Regularize flat or nearly monochrome photos,
// then limit gains to avoid magnifying sensor noise in weak directions.
export function pcaMap(source: number[], target: number[]) {
  const regularize = (matrix: number[]) =>
    matrix.map((v, i) => v + (i === 0 ? 0.0025 : i === 4 || i === 8 ? 0.0004 : 0))
  const a = regularize(source),
    b = regularize(target)
  const root = spectral(a, Math.sqrt),
    inv = spectral(a, (v) => 1 / Math.sqrt(Math.max(v, 1e-10)))
  const middle = spectral(multiply(multiply(root, b), root), Math.sqrt)
  return spectral(multiply(multiply(inv, middle), inv), (v) => Math.min(1.85, Math.max(0.54, v)))
}

export const oklabGLSL = `vec3 lab(vec3 x){
 vec3 c=mix(x/12.92,pow((x+.055)/1.055,vec3(2.4)),step(.04045,x));
 vec3 lms=mat3(.41222147,.2119035,.08830246,.53633254,.68069955,.28171884,.05144599,.10739696,.6299787)*c;
 return mat3(.21045426,1.9779985,.02590404,.79361779,-2.42859221,.78277177,-.00407205,.45059371,-.80867577)*pow(lms,vec3(1./3.));
}
vec3 rgb(vec3 x){
 vec3 a=mat3(1.,1.,1.,.39633778,-.10556135,-.08948418,.21580376,-.06385417,-1.29148555)*x;
 vec3 c=max(vec3(0),mat3(4.07674166,-1.268438,-.00419609,-3.30771159,2.6097574,-.70341861,.23096993,-.3413194,1.7076147)*(a*a*a));
 return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
}
`

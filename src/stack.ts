import type { Pair } from './space'
import type { Cluster } from './palette'
import type { ColorSample } from './color'
import type { Landmark } from './face'
export type Stroke = { width: number; erase: boolean; points: number[] }
import type { Cube } from './cube'
export type Layer = {
  smart?: 'subject' | 'background'
  samples?: ColorSample[]
  palette?: Cluster[]
  cube?: Cube
  name: string
  v: number[]
  x: number
  y: number
  mode: number
  hidden?: boolean
  strokes: Stroke[]
  curves?: number[][]
  nodes?: (Pair[] | null)[]
  text?: string
  color?: string
  overlay?: HTMLImageElement
  face?: Landmark[]
  faceIndex?: number
  mask?: Stroke[]
  opacity?: number
  inverted?: boolean
}
export type Spec = {
  controls?: [string, number, number?, number?][]
  modes?: string[]
  position?: boolean
  hint?: string
  geometry?: boolean
  brush?: boolean
  face?: boolean
}
export const tools: Record<string, Spec> = {
  'Tune image': {
    controls: [
      ['Brightness', 0, -100],
      ['Contrast', 0, -100],
      ['Saturation', 0, -100],
      ['Ambiance', 0, -100],
      ['Highlights', 0, -100],
      ['Shadows', 0, -100],
      ['Warmth', 0, -100],
    ],
  },
  Details: {
    controls: [
      ['Structure', 20, -100],
      ['Sharpening', 20],
    ],
  },
  Curves: {
    modes: ['RGB', 'Red', 'Green', 'Blue', 'Luma'],
    hint: 'Tap to add a point. Drag a point to shape the channel.',
  },
  'White balance': {
    controls: [
      ['Temperature', 0, -100],
      ['Tint', 0, -100],
    ],
    position: true,
    hint: 'Tap a neutral surface in the photo to set white balance.',
  },
  'Color map': {
    hint: 'Drag a dot sideways for hue and vertically for the selected axis. Larger dots cover more pixels.',
  },
  'Color mixer': {
    modes: ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta'],
    controls: [
      ['Hue', 0, -100],
      ['Saturation', 0, -100],
      ['Lightness', 0, -100],
      ['Range', 40],
    ],
  },
  'Color select': {
    hint: 'Tap the photo to select a color. Protect nearby shades with a second tap in Protect mode.',
    controls: [
      ['Range', 33, 1],
      ['Softness', 60, 1],
      ['Lightness sensitivity', 35],
      ['Hue', 0, -180, 180],
      ['Saturation', 0, -100],
      ['Lightness', 0, -100],
    ],
  },
  Crop: {
    geometry: true,
    position: true,
    modes: ['Free', 'Original', '1:1', '4:5', '3:2', '2:3', '16:9', '9:16', '5:4', '4:3', '3:4'],
    controls: [
      ['Width', 85, 5],
      ['Height', 85, 5],
    ],
    hint: 'Drag to move the crop. Width sets the size for fixed ratios.',
  },
  Rotate: {
    geometry: true,
    modes: ['0°', '90°', '180°', '270°'],
    controls: [
      ['Straighten', 0, -45, 45],
      ['Flip horizontal', 0, 0, 1],
      ['Flip vertical', 0, 0, 1],
    ],
  },
  Perspective: {
    geometry: true,
    modes: ['Smart fill', 'Black', 'White'],
    controls: [
      ['Vertical', 0, -100],
      ['Horizontal', 0, -100],
      ['Rotation', 0, -45, 45],
      ['Scale', 100, 50, 200],
      ['Horizontal stretch', 0, -80, 80],
      ['Vertical stretch', 0, -80, 80],
    ],
  },
  Expand: {
    geometry: true,
    modes: ['Smart fill', 'White', 'Black'],
    controls: [
      ['Left', 10, 0, 60],
      ['Right', 10, 0, 60],
      ['Top', 10, 0, 60],
      ['Bottom', 10, 0, 60],
    ],
  },
  Selective: {
    position: true,
    hint: 'Tap to sample a color. The adjustment follows similar tones nearby.',
    controls: [
      ['Radius', 35, 1],
      ['Tolerance', 45, 1],
      ['Brightness', 15, -100],
      ['Contrast', 0, -100],
      ['Saturation', 0, -100],
      ['Structure', 0, -100],
    ],
  },
  Brush: {
    brush: true,
    modes: ['Dodge & burn', 'Exposure', 'Temperature', 'Saturation'],
    controls: [['Amount', 30, -100]],
    hint: 'Paint on the image. Each brush can be edited or masked independently.',
  },
  Healing: {
    brush: true,
    hint: 'Paint over an unwanted spot. Surrounding patches supply the replacement texture.',
  },
  'HDR scape': {
    modes: ['Nature', 'People', 'Fine', 'Strong'],
    controls: [
      ['Strength', 45],
      ['Brightness', 0, -100],
      ['Saturation', 0, -100],
    ],
  },
  'Glamour glow': {
    controls: [
      ['Glow', 50],
      ['Saturation', -15, -100],
      ['Warmth', 15, -100],
    ],
  },
  'Tonal contrast': {
    controls: [
      ['High tones', 30],
      ['Mid tones', 50],
      ['Low tones', 30],
      ['Protect shadows', 0],
      ['Protect highlights', 0],
    ],
  },
  Drama: {
    modes: ['Drama', 'Dark', 'Bright'],
    controls: [
      ['Strength', 55],
      ['Saturation', -35, -100],
    ],
  },
  Vintage: {
    modes: ['Amber', 'Olive', 'Rose', 'Sepia', 'Cool', 'Faded'],
    controls: [
      ['Brightness', 0, -100],
      ['Saturation', -20, -100],
      ['Style strength', 60],
      ['Vignette', 30],
      ['Blur', 5],
    ],
  },
  'Grainy film': {
    modes: ['Neutral', 'Warm', 'Cool', 'Monochrome'],
    controls: [
      ['Grain', 45],
      ['Style strength', 65],
    ],
  },
  Retrolux: {
    controls: [
      ['Brightness', 0, -100],
      ['Saturation', -15, -100],
      ['Contrast', 15, -100],
      ['Style strength', 55],
      ['Scratches', 45],
      ['Light leaks', 60],
      ['Variation', 13, 1, 99],
    ],
  },
  Grunge: {
    controls: [
      ['Style', 130, 0, 1500],
      ['Brightness', 0, -100],
      ['Contrast', 35, -100],
      ['Texture', 60],
      ['Saturation', -30, -100],
    ],
    position: true,
  },
  'Black & white': {
    modes: ['Neutral', 'Red', 'Orange', 'Yellow', 'Green', 'Blue'],
    controls: [
      ['Brightness', 0, -100],
      ['Contrast', 10, -100],
      ['Grain', 0],
    ],
  },
  Noir: {
    controls: [
      ['Brightness', 0, -100],
      ['Wash', 25],
      ['Grain', 35],
      ['Filter strength', 70],
    ],
  },
  Portrait: {
    face: true,
    controls: [
      ['Face spotlight', 35],
      ['Skin smoothing', 40],
      ['Eye clarity', 40],
      ['Skin tone', 0, -100],
    ],
  },
  'Head pose': {
    face: true,
    controls: [
      ['Turn', 0, -100],
      ['Tilt', 0, -100],
      ['Roll', 0, -100],
      ['Pupil size', 0, -100],
      ['Smile', 0, -100],
      ['Focal length', 0, -100],
    ],
  },
  'Lens blur': {
    modes: ['Elliptical', 'Linear'],
    position: true,
    controls: [
      ['Blur strength', 45],
      ['Focus radius', 28, 1],
      ['Transition', 40, 1],
      ['Aspect', 70, 10, 200],
      ['Rotation', 0, -180, 180],
      ['Vignette', 20],
    ],
  },
  Vignette: {
    position: true,
    controls: [
      ['Outer brightness', -50, -100],
      ['Inner brightness', 0, -100],
      ['Center size', 45, 1],
    ],
  },
  'Double exposure': {
    position: true,
    modes: ['Normal', 'Lighten', 'Darken', 'Add', 'Subtract', 'Overlay', 'Screen', 'Multiply'],
    controls: [
      ['Opacity', 50],
      ['Scale', 100, 10, 300],
      ['Rotate', 0, -180, 180],
    ],
  },
  Text: {
    position: true,
    modes: ['Sans', 'Serif', 'Mono', 'Script', 'Poster'],
    controls: [
      ['Size', 14, 2, 60],
      ['Rotation', 0, -180, 180],
      ['Opacity', 100],
      ['Invert', 0, 0, 1],
    ],
  },
  Frames: {
    modes: ['White', 'Black', 'Instant', 'Keyline', 'Cinema', 'Film strip'],
    controls: [
      ['Width', 6, 1, 30],
      ['Inset', 0, 0, 10],
    ],
  },
  Bloom: {
    controls: [
      ['Amount', 40],
      ['Threshold', 70],
      ['Radius', 50, 1],
      ['Warmth', 20, -100],
    ],
  },
  'Color grade': {
    modes: ['Shadows', 'Midtones', 'Highlights'],
    controls: [
      ['Shadows hue', 215, 0, 360],
      ['Shadows chroma', 0],
      ['Shadows luminance', 0, -100],
      ['Midtones hue', 30, 0, 360],
      ['Midtones chroma', 0],
      ['Midtones luminance', 0, -100],
      ['Highlights hue', 45, 0, 360],
      ['Highlights chroma', 0],
      ['Highlights luminance', 0, -100],
    ],
  },
  LUT: { hint: 'Import a 3D .cube file. Use layer strength to mix the result.' },
  'Motion blur': {
    controls: [
      ['Distance', 30],
      ['Direction', 0, -180, 180],
    ],
    hint: 'Select a subject or background mask to control which part moves.',
  },
  Halation: {
    controls: [
      ['Amount', 50],
      ['Threshold', 66],
      ['Radius', 45, 1],
      ['Red spread', 70],
    ],
  },
  Dehaze: { controls: [['Amount', 25, -100]] },
}
export function layer(name: string): Layer {
  return {
    name,
    v: (tools[name].controls ?? []).map((c) => c[1]),
    mode: 0,
    x: 0.5,
    y: 0.5,
    strokes: [],
    text: 'Your text',
    color: '#ffffff',
  }
}
export type Size = [number, number]
export function geometry([w, h]: Size, l: Layer) {
  let sx = 1,
    sy = 1,
    x = 0.5,
    y = 0.5,
    angle = 0,
    flipX = 1,
    flipY = 1,
    W = w,
    H = h
  const [a, b, c, d] = l.v
  if (l.name === 'Crop') {
    const ratio = tools.Crop.modes![l.mode].split(':').map(Number)
    const r = l.mode < 2 ? w / h : ratio[0] / ratio[1]
    W = (Math.min(w, h * r) * a) / 100
    H = l.mode === 0 ? (h * b) / 100 : W / r
    sx = W / w
    sy = H / h
    x = sx / 2 + l.x * (1 - sx)
    y = sy / 2 + l.y * (1 - sy)
  } else if (l.name === 'Expand') {
    W = (w * (100 + a + b)) / 100
    H = (h * (100 + c + d)) / 100
    sx = W / w
    sy = H / h
    x = (100 + b - a) / 200
    y = (100 + d - c) / 200
  } else if (l.name === 'Rotate') {
    angle = ((l.mode * 90 + a) * Math.PI) / 180
    if (l.mode % 2) {
      W = h
      H = w
    }
    const fit = Math.max(
      (W * Math.abs(Math.cos(angle)) + H * Math.abs(Math.sin(angle))) / w,
      (H * Math.abs(Math.cos(angle)) + W * Math.abs(Math.sin(angle))) / h,
    )
    W /= fit
    H /= fit
    sx = W / w
    sy = H / h
    flipX = b ? -1 : 1
    flipY = c ? -1 : 1
  } else if (l.name === 'Perspective') {
    angle = (c * Math.PI) / 180
    sx = 100 / (d * (1 + l.v[4] / 100))
    sy = 100 / (d * (1 + l.v[5] / 100))
  }
  const factor = Math.min(1, 4096 / Math.max(W, H))
  const size: Size = [Math.max(1, Math.round(W * factor)), Math.max(1, Math.round(H * factor))]
  return { x, y, sx, sy, angle, flipX, flipY, size, aspect: w / h }
}
export function toSource(g: ReturnType<typeof geometry>, l: Layer, u: number, v: number): Size {
  const a = u - 0.5,
    b = v - 0.5,
    c = Math.cos(g.angle),
    s = Math.sin(g.angle)
  const z = l.name === 'Perspective' ? 1 + 0.008 * (a * l.v[1] + b * l.v[0]) : 1
  return [
    g.x + ((a * g.sx * c + (b * g.sy * s) / g.aspect) * g.flipX) / z,
    g.y + ((b * g.sy * c - a * g.sx * s * g.aspect) * g.flipY) / z,
  ]
}
export function pipelineSize(input: Size, stack: Layer[], max: number): Size {
  const [w, h] = stack.reduce((sz, l) => (l.hidden ? sz : geometry(sz, l).size), input)
  const r = Math.min(1, max / Math.max(w, h))
  return [Math.max(1, Math.round(w * r)), Math.max(1, Math.round(h * r))]
}
export function unproject(input: Size, stack: Layer[], x: number, y: number): Size {
  let sz = input
  const maps = stack
    .filter((l) => !l.hidden && tools[l.name].geometry)
    .map((l) => {
      const g = geometry(sz, l)
      sz = g.size
      return { g, l }
    })
  for (const { g, l } of maps.reverse()) [x, y] = toSource(g, l, x, y)
  return [x, y]
}

// Inverse of toSource. Face landmarks and focus targets use the original photo's
// coordinates, even after multiple crops, flips or perspective corrections.
export function project(input: Size, stack: Layer[], x: number, y: number): Size {
  for (const l of stack)
    if (!l.hidden && tools[l.name].geometry) {
      const g = geometry(input, l)
      const c = Math.cos(g.angle),
        s = Math.sin(g.angle)
      const X = (x - g.x) * g.flipX,
        Y = (y - g.y) * g.flipY
      const a = (X * c - (Y * s) / g.aspect) / g.sx,
        b = (Y * c + X * s * g.aspect) / g.sy
      const z = l.name === 'Perspective' ? 1 - 0.008 * (a * l.v[1] + b * l.v[0]) : 1
      x = 0.5 + a / z
      y = 0.5 + b / z
      input = g.size
    }
  return [x, y]
}

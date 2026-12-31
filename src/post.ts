import { type Viewpoint, sampleDepth } from './space'
import { labFromBytes } from './color'
import type { Depth } from './grade'
import { shader } from './effects'
import { program, texture } from './gl'
import { geometry, project, unproject, tools, type Layer, type Stroke } from './stack'
export function paint(canvas: HTMLCanvasElement, strokes: Stroke[]) {
  const t = canvas.getContext('2d')!,
    w = canvas.width,
    h = canvas.height
  t.lineCap = 'round'
  t.lineJoin = 'round'
  t.strokeStyle = 'white'
  for (const s of strokes) {
    const p = s.points
    t.lineWidth = (s.width * Math.min(w, h)) / 100
    t.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over'
    t.beginPath()
    t.moveTo(p[0] * w, p[1] * h)
    if (p.length === 2) t.lineTo(p[0] * w + 0.01, p[1] * h + 0.01)
    for (let k = 2; k < p.length; k += 2) t.lineTo(p[k] * w, p[k + 1] * h)
    t.stroke()
  }
  t.globalCompositeOperation = 'source-over'
}
function overlay(t: CanvasRenderingContext2D, l: Layer) {
  const w = t.canvas.width,
    h = t.canvas.height,
    s = Math.min(w, h)
  const [a, b, , invert] = l.v
  t.save()
  if (l.name === 'Frames') {
    const pad = b * 0.01 * s,
      border = a * 0.01 * s
    t.fillStyle = ['white', 'black', '#fff9e9', 'white', 'black', '#141311'][l.mode]
    const x = pad,
      y = pad,
      W = w - 2 * x,
      H = h - 2 * y
    t.fillRect(x, y, W, border)
    t.fillRect(x, y + H, W, -border * (l.mode === 2 ? 2.6 : 1))
    if (l.mode !== 4) {
      t.fillRect(x, y, border, H)
      t.fillRect(x + W, y, -border, H)
    }
    if (l.mode === 3) {
      t.lineWidth = s * 0.003
      t.strokeStyle = 'black'
      t.strokeRect(x + border * 0.8, y + border * 0.8, W - border * 1.6, H - border * 1.6)
    }
    if (l.mode === 5) {
      t.fillStyle = '#f8eece'
      for (let i = x + border * 1.1; i < x + W - border * 1.1; i += border * 0.92)
        for (const cy of [y + border * 0.25, y + H - border * 0.75])
          t.fillRect(i, cy, border * 0.57, border * 0.5)
    }
  } else if (l.name === 'Text') {
    t.fillStyle = l.color ?? 'white'
    if (invert) {
      t.fillRect(0, 0, w, h)
      t.globalCompositeOperation = 'destination-out'
    }
    t.translate(l.x * w, l.y * h)
    t.rotate((b * Math.PI) / 180)
    const families = ['Inter, sans-serif', 'serif', 'monospace', 'cursive', 'Impact, sans-serif']
    t.font = (l.mode === 4 ? '900 ' : '520 ') + (s * a) / 100 + 'px ' + families[l.mode]
    t.textAlign = 'center'
    t.textBaseline = 'middle'
    const lines = (l.text ?? '').split('\n')
    lines.forEach((text, i) => t.fillText(text, 0, (i - (lines.length - 1) * 0.5) * a * s * 0.0115, w * 0.99))
  } else if (l.name === 'Double exposure' && l.overlay) {
    const img = l.overlay
    const scale = b * 0.01 * Math.max(w / img.naturalWidth, h / img.naturalHeight)
    t.translate(w * l.x, h * l.y)
    t.rotate((l.v[2] * Math.PI) / 180)
    t.scale(scale, scale)
    t.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)
  } else if (l.name === 'Curves') {
    const pixels = t.createImageData(256, 5)
    for (let row = 0; row < 5; row++)
      for (let x = 0; x < 256; x++) {
        const k = 4 * (row * 256 + x)
        pixels.data[k] = l.curves?.[row]?.[x] ?? x
        pixels.data[k + 3] = 255
      }
    t.putImageData(pixels, 0, 0)
  }
  t.restore()
}
export class Post {
  private programs = new Map<string, WebGLProgram>()
  private currentCube?: Layer['cube']
  private plane = document.createElement('canvas')
  private gl: WebGL2RenderingContext
  constructor(g: WebGL2RenderingContext) {
    this.gl = g
    g.activeTexture(g.TEXTURE12)
    g.bindTexture(g.TEXTURE_3D, g.createTexture())
    for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_3D, k, g.LINEAR)
    g.texImage3D(g.TEXTURE_3D, 0, g.RGBA8, 1, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4))
    for (const i of [8, 9, 10]) {
      texture(g, i)
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4))
    }
  }
  run(
    canvas: HTMLCanvasElement,
    stack: Layer[],
    depth?: Depth,
    subject = 0.65,
    showSelection?: Layer,
    view?: Viewpoint,
  ) {
    const original: [number, number] = [canvas.width, canvas.height]
    const g = this.gl
    for (const l of stack) {
      if (l.hidden) continue
      if (showSelection && stack.indexOf(l) > stack.indexOf(showSelection) && !tools[l.name].geometry)
        continue
      const w = canvas.width,
        h = canvas.height
      const geo = geometry([w, h], l)
      let p = this.programs.get(l.name)
      if (!p) {
        p = program(g, shader(l.name), true)
        this.programs.set(l.name, p)
      }
      g.useProgram(p)
      const loc = (key: string) => g.getUniformLocation(p, key)
      g.activeTexture(g.TEXTURE8)
      g.copyTexImage2D(g.TEXTURE_2D, 0, g.RGBA, 0, 0, w, h, 0)
      g.generateMipmap(g.TEXTURE_2D)
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
      if (tools[l.name].geometry) {
        ;[canvas.width, canvas.height] = geo.size
        g.viewport(0, 0, ...geo.size)
      }
      g.uniform1i(loc('src'), 8)
      g.uniform1i(loc('overlay'), 9)
      g.uniform1i(loc('mask'), 10)
      g.uniform1i(loc('cloud'), 4)
      g.uniform1i(loc('mode'), l.mode)
      g.uniform2f(loc('center'), l.x, l.y)
      g.uniform2f(loc('size'), w, h)
      g.uniform4f(loc('box'), geo.x, geo.y, geo.sx, geo.sy)
      g.uniform4f(loc('xf'), geo.angle, geo.flipX, geo.flipY, geo.aspect)
      if (l.name === 'Color map') {
        const colors = l.palette ?? []
        g.uniform1i(loc('clusters'), colors.length)
        if (colors.length) {
          g.uniform3fv(
            loc('centroids[0]'),
            colors.flatMap((c) => labFromBytes(...c.rgb)),
          )
          g.uniform3fv(
            loc('shifts[0]'),
            colors.flatMap((c) => [c.delta[0] / 360, c.delta[1] / 100, c.delta[2] / 100]),
          )
        }
      }
      if (l.name === 'Color select') {
        const samples = l.samples ?? []
        g.uniform1i(loc('sampleCount'), samples.length)
        g.uniform1i(loc('showSelection'), l === showSelection ? 1 : 0)
        if (samples.length)
          g.uniform4fv(
            loc('examples[0]'),
            samples.flatMap((s) => [...labFromBytes(...s.rgb), s.protect ? 0 : 1]),
          )
      }
      if (l.name === 'LUT') {
        g.uniform1i(loc('custom'), 12)
        const cube = l.cube
        g.uniform1f(loc('grid'), cube?.size ?? 0)
        if (cube) {
          g.uniform3fv(loc('lower'), cube.lo)
          g.uniform3fv(loc('upper'), cube.hi)
          if (cube !== this.currentCube) {
            const rgba = new Float32Array(4 * cube.size ** 3)
            for (let i = 0; i < cube.values.length; i++) rgba[i + Math.floor(i / 3)] = cube.values[i]
            g.activeTexture(g.TEXTURE12)
            g.texImage3D(
              g.TEXTURE_3D,
              0,
              g.RGBA16F,
              cube.size,
              cube.size,
              cube.size,
              0,
              g.RGBA,
              g.FLOAT,
              rgba,
            )
            this.currentCube = cube
          }
        }
      }
      g.uniform1f(loc('ninth'), (l.v[8] ?? 0) / 100)
      const controls = [...l.v, 0, 0, 0, 0, 0, 0, 0, 0].map((n) => n * 0.01)
      g.uniform4fv(loc('first'), controls.slice(0, 4))
      g.uniform4fv(loc('second'), controls.slice(4, 8))
      const face = l.face?.map((pt) => {
        const [u, v] = view && depth ? view.project(pt.x, pt.y, sampleDepth(depth, pt.x, pt.y)) : [pt.x, pt.y]
        const [x, y] = project(original, stack.slice(0, stack.indexOf(l)), u, v)
        return { x, y }
      })
      if (face) {
        const set = (name: string, a: number, b: number) =>
          g.uniform4f(loc(name), face[a].x, face[a].y, face[b].x, face[b].y)
        set('nose', 1, 1)
        set('eyes', 468, 473)
        set('mouth', 61, 291)
        const cx = (face[234].x + face[454].x) / 2,
          cy = (face[10].y + face[152].y) / 2
        g.uniform4f(
          loc('region'),
          cx,
          cy,
          Math.max(0.01, Math.abs(face[234].x - face[454].x) * 0.63),
          Math.max(0.01, Math.abs(face[152].y - face[10].y) * 0.6),
        )
      }
      const c = this.plane
      if (['Frames', 'Double exposure', 'Text', 'Curves'].includes(l.name)) {
        c.width = l.name === 'Curves' ? 256 : w
        c.height = l.name === 'Curves' ? 5 : h
        overlay(c.getContext('2d')!, l)
        g.activeTexture(g.TEXTURE9)
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c)
      }
      const builtIn = tools[l.name].brush
      const strokes = builtIn ? l.strokes : l.mask
      const smart = !!l.smart && !!depth
      g.uniform1f(loc('masking'), strokes || smart ? (l.inverted ? -1 : 1) : 0)
      g.uniform1f(loc('amount'), (l.opacity ?? 100) / 100)
      if (strokes || smart) {
        c.width = w
        c.height = h
        if (smart && depth) {
          const ctx = c.getContext('2d')!,
            small = document.createElement('canvas')
          const W = (small.width = Math.min(1024, w)),
            H = (small.height = Math.min(1024, h))
          const t = small.getContext('2d')!,
            pixels = t.createImageData(W, H)
          const prev = stack.slice(0, stack.indexOf(l)).filter((x) => !x.hidden && tools[x.name].geometry)
          const inverse = prev.length
            ? (x: number, y: number) => unproject(original, prev, x, y)
            : (x: number, y: number) => [x, y]
          for (let i = 0; i < W * H; i++) {
            const [u, v] = inverse(((i % W) + 0.5) / W, (Math.floor(i / W) + 0.5) / H)
            const [x, y] = view ? view.source(u, v, depth) : [u, v]
            const z = sampleDepth(depth, x, y)
            const strength = Math.min(1, Math.max(0, (0.145 - Math.abs(z - subject)) / 0.087))
            const a = strength * strength * (3 - 2 * strength)
            pixels.data[i * 4 + 3] = 255 * (l.smart === 'subject' ? a : 1 - a)
          }
          t.putImageData(pixels, 0, 0)
          ctx.drawImage(small, 0, 0, w, h)
        }
        if (strokes) paint(c, strokes)
        g.activeTexture(g.TEXTURE10)
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c)
      }
      g.drawArrays(g.TRIANGLES, 0, 3)
    }
  }
}

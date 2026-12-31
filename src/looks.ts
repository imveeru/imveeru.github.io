import { validNodes } from './curves.ts'
import { validSpace } from './space.ts'
import { validPalette } from './palette.ts'
import { validSamples } from './color.ts'
import { neutral, stocks, initial, type Params } from './grade.ts'
import { layer, tools, type Layer } from './stack.ts'

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export type Look = { p: Params; layers: Layer[] }
function look(stock: number, params: Partial<Params>, effects: string[]): Look {
  return { p: { ...initial, stock, ...params }, layers: effects.map(layer) }
}
export const gallery: Record<string, Look> = {
  Daylight: look(2, { contrast: 5, grain: 20, shadows: 12 }, ['Details']),
  'Blue hour': look(5, { temperature: -18, halation: 28, grain: 35 }, ['Bloom']),
  'Soft light': look(3, { contrast: -10, bokeh: 70, aperture: 3 }, ['Glamour glow']),
  Silver: look(0, { grain: 32, contrast: 18, vignette: 28 }, ['Black & white', 'Tonal contrast']),
}
export function portable(p: Params, layers: Layer[]) {
  return JSON.stringify({
    format: 'IrisLab-1',
    p,
    layers: layers.filter(
      (l) => !l.face && !l.overlay && l.name !== 'Double exposure' && !l.cube && l.name !== 'LUT',
    ),
  })
}
export function readLook(text: string): Look {
  const input = JSON.parse(text)
  function fail(): never {
    throw Error('Invalid Iris Lab look. Choose a .irislab or .grainroom file.')
  }
  if (
    !['IrisLab-1', 'Grainroom-1'].includes(input?.format) ||
    !Array.isArray(input.layers) ||
    input.layers.length > 100
  )
    fail()
  const p: Params = { ...neutral }
  for (const key of Object.keys(p) as (keyof typeof neutral)[]) {
    const n = input.p?.[key] ?? (key === 'skin' ? 85 : undefined)
    if (key === 'skin' && (n < 0 || n > 100)) fail()
    if (!Number.isFinite(n) || Math.abs(n) > 400) fail()
    p[key] = n
  }
  if (input.p?.space !== undefined) {
    if (!input.p.space?.lamp) fail()
    input.p.space.lamp = { gel: 0xffffff, beam: 0, gloss: 0, ...input.p.space.lamp }
    if (!validSpace(input.p.space)) fail()
    p.space = input.p.space
  }
  for (const [k, n] of [
    ['stock', stocks.length],
    ['aperture', 11],
    ['iso', 9],
    ['shutter', 15],
    ['focal', 9],
  ] as const) {
    if (!Number.isInteger(p[k]) || p[k] < 0 || p[k] >= n) fail()
  }
  const layers = input.layers.map((l: Layer) => {
    if (
      !l ||
      !Object.hasOwn(tools, l.name) ||
      tools[l.name].face ||
      ['Double exposure', 'LUT'].includes(l.name)
    )
      fail()
    if (l.palette !== undefined && (l.name !== 'Color map' || !validPalette(l.palette))) fail()
    if (l.samples !== undefined && (l.name !== 'Color select' || !validSamples(l.samples))) fail()
    const spec = tools[l.name],
      init = layer(l.name)
    const range = (v: number, min = 0, max = 100) => Number.isFinite(v) && v >= min && v <= max
    if (
      !Array.isArray(l.v) ||
      l.v.length !== init.v.length ||
      !l.v.every((v, i) => range(v, spec.controls![i][2] ?? 0, spec.controls![i][3] ?? 100))
    )
      fail()
    if (
      !range(l.x, 0, 1) ||
      !range(l.y, 0, 1) ||
      !Number.isInteger(l.mode) ||
      !range(l.mode, 0, (spec.modes?.length ?? 1) - 1)
    )
      fail()
    if (l.opacity !== undefined && !range(l.opacity)) fail()
    for (const strokes of [l.strokes, l.mask ?? []]) {
      if (
        !Array.isArray(strokes) ||
        !strokes.every(
          (s) =>
            range(s.width, 1, 45) && Array.isArray(s.points) && s.points.every((v: number) => range(v, 0, 1)),
        )
      )
        fail()
    }
    if (
      l.curves &&
      (!Array.isArray(l.curves) ||
        l.curves.length !== 5 ||
        !l.curves.every(
          (row) => Array.isArray(row) && row.length === 256 && row.every((v) => range(v, 0, 255)),
        ))
    )
      fail()
    if (
      l.nodes !== undefined &&
      (l.name !== 'Curves' ||
        !l.curves ||
        !Array.isArray(l.nodes) ||
        l.nodes.length !== 5 ||
        !l.nodes.every((row) => row === null || validNodes(row)))
    )
      fail()
    if (typeof l.text !== 'string' || typeof l.color !== 'string' || l.cube || l.face || l.overlay) fail()
    return l
  })
  return { p, layers }
}

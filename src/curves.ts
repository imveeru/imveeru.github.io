import { evaluate, type Pair } from './space.ts'

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const identityCurve = (): Pair[] => [
  [0, 0],
  [1, 1],
]
export const samples = (nodes: Pair[]) =>
  Array.from({ length: 256 }, (_, i) => Math.round(255 * clamp(evaluate(nodes, i / 255))))
export function validNodes(nodes: Pair[]) {
  return (
    Array.isArray(nodes) &&
    nodes.length >= 2 &&
    nodes.length <= 16 &&
    nodes.every(
      (p, i) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
        (i ? p[0] - nodes[i - 1][0] >= 0.0049 : p[0] === 0) &&
        (i !== nodes.length - 1 || p[0] === 1),
    )
  )
}
// Old looks contain only a lookup table. Retain their original table until
// edited, and fit the largest deviations first when recovering control points.
export function recover(table?: number[]) {
  if (!table) return identityCurve()
  const nodes: Pair[] = [
    [0, table[0] / 255],
    [1, table[255] / 255],
  ]
  while (nodes.length < 16) {
    let index = -1,
      worst = 1
    for (let i = 1; i < 255; i++) {
      if (nodes.some((p) => Math.abs(p[0] - i / 255) < 0.005)) continue
      const miss = Math.abs(evaluate(nodes, i / 255) * 255 - table[i])
      if (miss > worst) {
        worst = miss
        index = i
      }
    }
    if (index < 0) break
    nodes.push([index / 255, table[index] / 255])
    nodes.sort((a, b) => a[0] - b[0])
  }
  return nodes
}
export function place(nodes: Pair[], index: number, x: number, y: number, minY: number) {
  const next = nodes.slice()
  if (index < 0) {
    index = next.findIndex((p) => Math.abs(p[0] - x) < 0.005)
    if (index < 0) {
      if (next.length >= 16) return
      index = next.findIndex((p) => p[0] > x)
      if (index < 1) return
      next.splice(index, 0, [x, y])
    }
  }
  if (index >= next.length) return
  const z =
    index === 0
      ? 0
      : index === next.length - 1
        ? 1
        : clamp(x, next[index - 1][0] + 0.005, next[index + 1][0] - 0.005)
  next[index] = [z, clamp(y, minY, 1)]
  return { next, index, z }
}

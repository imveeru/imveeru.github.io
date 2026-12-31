import test from 'node:test'
import assert from 'node:assert/strict'
import { identityCurve, place, recover, samples, validNodes } from '../src/curves.ts'
import { flat } from '../src/space.ts'
import { initial } from '../src/grade.ts'
import { layer } from '../src/stack.ts'
import { portable, readLook } from '../src/looks.ts'

test('Reset is exact and monotonic edits have no overshoot', () => {
  const neutral = identityCurve()
  assert.deepEqual(
    samples(neutral),
    Array.from({ length: 256 }, (_, i) => i),
  )
  const { next } = place(neutral, -1, 0.4, 0.7, 0)
  const lut = samples(next)
  assert.equal(lut[102], Math.round(255 * 0.7))
  assert.ok(lut.every((n, i) => !i || n >= lut[i - 1]))
  assert.deepEqual(neutral, identityCurve())
  assert.deepEqual(recover(samples(neutral)), neutral)
  assert.ok(validNodes(recover(lut)))
})
test('Dragging clamps to neighbors, preserves endpoints and allows negative depth values', () => {
  const mid = place(flat(), -1, 0.6, -0.8, -1)
  assert.equal(mid.next[mid.index][1], -0.8)
  const end = place(mid.next, 0, 0.5, 2, -1)
  assert.deepEqual(end.next[0], [0, 1])
  const right = place(end.next, 1, 2, -2, -1)
  assert.deepEqual(right.next[1], [0.995, -1])
  const left = place(right.next, 1, -1, -1, 0)
  assert.deepEqual(left.next[1], [0.005, 0])
  assert.deepEqual(place(left.next, 2, 0.4, 0.2, -1).next[2], [1, 0.2])
  assert.equal(place(left.next, -1, 0.006, 0.1, 0).next.length, 3)
})
test('At capacity only existing nodes can move', () => {
  const points = Array.from({ length: 16 }, (_, i) => [i / 15, i / 15])
  assert.equal(place(points, -1, 0.5, 0.8, 0), undefined)
  assert.ok(validNodes(place(points, 8, 0.5, 0.8, 0).next))
})
test('Looks preserve node positions, accept legacy tables and reject malformed nodes', () => {
  const red = [
    [0, 0],
    [0.33, 0.62],
    [1, 1],
  ]
  const l = {
    ...layer('Curves'),
    curves: Array.from({ length: 5 }, (_, i) => samples(i === 1 ? red : identityCurve())),
  }
  assert.deepEqual(readLook(portable(initial, [l])).layers[0].curves, l.curves)
  l.nodes = [null, red, null, null, null]
  assert.deepEqual(readLook(portable(initial, [l])).layers[0].nodes, l.nodes)
  l.nodes[1] = [
    [0, 0],
    [0.7, 0.6],
    [0.3, 0.9],
    [1, 1],
  ]
  assert.throws(() => readLook(portable(initial, [l])))
})

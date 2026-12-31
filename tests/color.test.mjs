import test from 'node:test'
import assert from 'node:assert/strict'
import { pcaMap, labFromBytes, sampleLimit } from '../src/color.ts'
import { analyze, initial, transfer } from '../src/grade.ts'
import { layer } from '../src/stack.ts'
import { portable, readLook } from '../src/looks.ts'

const frame = (...colors) => ({
  width: colors.length,
  height: 1,
  data: new Uint8ClampedArray(colors.flatMap((c) => [...c, 255])),
})
const close = (a, b, tolerance = 1e-7) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)

test('OKLab samples and reference analysis use the same color coordinates', () => {
  const red = labFromBytes(255, 0, 0)
  close(red[0], 0.62795536)
  close(red[1], 0.22486306)
  close(red[2], 0.1258463)
  assert.deepEqual(analyze(frame([255, 0, 0])).regions[0].mean, red)
})

test('PCA transfers cross-channel correlations even with identical marginal spreads', () => {
  const src = [0.04, 0.003, 0, 0.003, 0.006, 0, 0, 0, 0.004]
  const ref = [0.04, -0.003, 0, -0.003, 0.006, 0, 0, 0, 0.004]
  const map = pcaMap(src, ref)
  assert.ok(Math.abs(map[1]) > 0.05)
  const reg = [0.0025, 0.0004, 0.0004]
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let sum = 0
      for (let k = 0; k < 3; k++)
        for (let l = 0; l < 3; l++)
          sum += map[3 * i + k] * (src[3 * k + l] + (k === l ? reg[k] : 0)) * map[3 * j + l]
      close(sum, ref[3 * i + j] + (i === j ? reg[i] : 0))
    }
})

test('PCA keeps an identical photo and sparse semantic regions stable', () => {
  const f = frame([25, 90, 170], [180, 120, 90], [80, 170, 80], [55, 190, 220])
  const a = analyze(f, new Int32Array([3, 3, 21, 21]))
  const id = transfer(a, a, true)
  id.matrix.forEach((n, i) => close(n, (i % 9) % 4 === 0 ? 1 : 0))
  id.bias.forEach((n) => close(n, 0))
  const gray = analyze(frame([90, 90, 90]))
  const map = transfer(gray, a, true)
  assert.ok([...map.bias, ...map.matrix].every(Number.isFinite))
  assert.deepEqual(map.matrix.slice(0, 9), map.matrix.slice(9, 18))
  assert.ok(map.matrix.every((x) => Math.abs(x) <= 1.851))
})

test('Saved looks retain selected and protected swatches and reject invalid colors', () => {
  const l = layer('Color select')
  l.samples = [
    { rgb: [10, 20, 30], protect: true },
    { rgb: [1, 2, 3], protect: false },
  ]
  const look = () => readLook(portable(initial, [l]))
  assert.deepEqual(look().layers[0], l)
  l.samples[0].rgb[2] = 256
  assert.throws(look)
  l.samples = Array(sampleLimit + 1).fill(l.samples[1])
  assert.throws(look)
})

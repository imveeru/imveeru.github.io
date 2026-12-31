import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { develop, encodePNG } from '../public/raw/develop.js'
import { isRaw } from '../src/raw.ts'

// Single uncompressed Bayer strip, 12-bit signal in 16-bit samples, no preview.
// Each 2x2 RGGB cell is neutral with a horizontal gradient across the sensor.
function bayerDng() {
  const width = 128,
    height = 96,
    imageOffset = 1024
  const bytes = Buffer.alloc(imageOffset + width * height * 2)
  const tags = [
    [254, 4, [0]],
    [256, 4, [width]],
    [257, 4, [height]],
    [258, 3, [16]],
    [259, 3, [1]],
    [262, 3, [32803]],
    [271, 2, 'Grainroom'],
    [272, 2, 'Reference'],
    [273, 4, [imageOffset]],
    [274, 3, [1]],
    [277, 3, [1]],
    [278, 4, [height]],
    [279, 4, [width * height * 2]],
    [284, 3, [1]],
    [33421, 3, [2, 2]],
    [33422, 1, [0, 1, 1, 2]],
    [50706, 1, [1, 4, 0, 0]],
    [50707, 1, [1, 1, 0, 0]],
    [50708, 2, 'Grainroom Reference'],
    [50714, 3, [0]],
    [50717, 4, [4095]],
    [50721, 10, [1, 0, 0, 0, 1, 0, 0, 0, 1]],
    [50728, 5, [1, 1, 1]],
    [50778, 3, [21]],
  ]
  bytes.write('II')
  bytes.writeUInt16LE(42, 2)
  bytes.writeUInt32LE(8, 4)
  bytes.writeUInt16LE(tags.length, 8)
  let payload = 10 + 12 * tags.length + 4
  for (const [index, [tag, type, values]] of tags.entries()) {
    const pos = 10 + 12 * index,
      count = values.length + Number(type === 2)
    const stride = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 10: 8 }[type]
    bytes.writeUInt16LE(tag, pos)
    bytes.writeUInt16LE(type, pos + 2)
    bytes.writeUInt32LE(count, pos + 4)
    let start = pos + 8
    if (count * stride > 4) {
      bytes.writeUInt32LE(payload, start)
      start = payload
      payload += count * stride + ((count * stride) % 2)
    }
    if (type === 2) bytes.write(values, start)
    else
      for (const [j, n] of values.entries()) {
        bytes.writeUIntLE(n, start + j * stride, Math.min(stride, 4))
        if (stride === 8) bytes.writeUInt32LE(1, start + j * stride + 4)
      }
  }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      bytes.writeUInt16LE(32 + 30 * (x & ~1), imageOffset + 2 * (y * width + x))
    }
  return bytes
}

test('RAW file routing recognizes camera and OS variants', () => {
  assert.equal(isRaw({ name: 'Photo.CR3', type: '' }), true)
  assert.equal(isRaw({ name: 'untitled', type: 'image/x-adobe-dng' }), true)
  assert.equal(isRaw({ name: 'Photo.JPG', type: 'image/jpeg' }), false)
})

test('LibRaw demosaics a DNG without a preview and applies development exposure', async () => {
  const bytes = bayerDng()
  const a = await develop(bytes, { autoBright: false })
  assert.deepEqual([a.width, a.height, a.colors, a.bits], [128, 96, 3, 16])
  const dark = (48 * 128 + 12) * 3,
    bright = (48 * 128 + 105) * 3
  assert.ok(a.data[dark] > 0)
  assert.ok(a.data[dark] < a.data[bright])
  const b = await develop(bytes, { autoBright: false, exposure: -1 })
  assert.ok(b.data[dark] < a.data[dark])
  await assert.rejects(develop(new Uint8Array(128)))
})

test('16-bit PNG retains high and low bytes and correctly resets Sub on each row', async () => {
  const data = Uint16Array.of(0, 1, 0x1aef, 0xffff, 0xfedc, 0xfbc1, 256, 8192, 1000, 601, 520, 219)
  const png = await encodePNG({ data, width: 2, height: 2, bits: 16, colors: 3 })
  assert.equal(png.type, 'image/png')
  const bytes = Buffer.from(await png.arrayBuffer())
  assert.equal(bytes[24], 16)
  const chunks = []
  for (let pos = 8; pos < bytes.length;) {
    const length = bytes.readUInt32BE(pos)
    if (bytes.toString('ascii', pos + 4, pos + 8) === 'IDAT')
      chunks.push(bytes.subarray(pos + 8, pos + 8 + length))
    pos += length + 12
  }
  const lines = inflateSync(Buffer.concat(chunks))
  const recovered = []
  for (let pos = 0; pos < lines.length; pos += 13) {
    assert.equal(lines[pos], 1)
    for (let k = 7; k < 13; k++) lines[pos + k] += lines[pos + k - 6]
    for (let k = 1; k < 13; k += 2) recovered.push(lines.readUInt16BE(pos + k))
  }
  assert.deepEqual(recovered, [...data])
})

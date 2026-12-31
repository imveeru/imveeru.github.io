import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PlyReader } from '@sparkjsdev/spark'
import { generateFlito, localFlito } from '../src/flito-api.ts'
import { lampDefaults, lampTint, emptySpace } from '../src/space.ts'
import { initial } from '../src/grade.ts'
import { readLook, portable } from '../src/looks.ts'

function fixture() {
  const keys =
    'x y z nx ny nz f_dc_0 f_dc_1 f_dc_2 opacity scale_0 scale_1 scale_2 rot_0 rot_1 rot_2 rot_3'.split(' ')
  const header =
    'ply\nformat binary_little_endian 1.0\nelement vertex 1\n' +
    keys.map((k) => 'property float ' + k + '\n').join('') +
    'end_header\n'
  const values = Float32Array.of(1, 2, 3, 0, 0, 0, 0.1, 0.2, 0.3, 1, -3, -3, -3, 1, 0, 0, 0)
  return new Blob([header, values])
}
const model = {
  model_id: 'b',
  checkpoint_name: 'flito_1step.ckpt',
  default_sampling_steps: 1,
  default_cfg_scale: 1,
  default_inference_mode: 'meanflow',
  default_ode_sampling_method: 'euler',
}
test('FLiTo demo API uses local model defaults and parses a split event, then Spark decodes its PLY layout', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(url)
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.redirect, 'error')
    if (url.endsWith('/models')) return Response.json({ models: [model] })
    if (url.endsWith('/preprocess')) {
      assert.equal(opts.body.get('image').name, 'object.png')
      return Response.json({ preprocess_id: 'abc' })
    }
    if (url.endsWith('/generate-stream')) {
      const data = Object.fromEntries(opts.body)
      assert.equal(data.preprocess_id, 'abc')
      assert.equal(data.model_ids, 'b')
      assert.deepEqual(JSON.parse(data.inference_mode_by_model), { b: 'meanflow' })
      assert.deepEqual(JSON.parse(data.sampling_steps_by_model), { b: 1 })
      return new Response(
        new ReadableStream({
          start(controller) {
            const enc = new TextEncoder()
            controller.enqueue(enc.encode('data: {"type":"progress"}\r\n\r\ndata: {"type":"comp'))
            controller.enqueue(enc.encode('lete","model_id":"b","ply_filename":"b_result.ply"}\n\n'))
            controller.close()
          },
        }),
      )
    }
    return new Response(fixture())
  })
  const file = await generateFlito(new Blob(['photo']), new AbortController().signal, () => {})
  assert.deepEqual(
    calls,
    ['/models', '/preprocess', '/generate-stream', '/assets/b_result.ply'].map((p) => localFlito + p),
  )
  const reader = new PlyReader({ fileBytes: await file.arrayBuffer() })
  await reader.parseHeader()
  const splats = []
  reader.parseSplats((...args) => splats.push(args))
  assert.equal(splats.length, 1)
  assert.deepEqual(splats[0].slice(1, 4), [1, 2, 3])
  assert.ok(Math.abs(splats[0][4] - Math.exp(-3)) < 0.0001)
})
test('Unrecognized local service never receives the photo', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ models: [{ ...model, checkpoint_name: 'other.ckpt' }] }),
  )
  await assert.rejects(
    generateFlito(new Blob(), new AbortController().signal, () => {}),
    /FLiTo demo/,
  )
  assert.equal(send.mock.callCount(), 1)
})
test('Light filter uses linear RGB and previously saved lamps retain a neutral filter', () => {
  assert.deepEqual(lampTint(lampDefaults), [1, 1, 1])
  const color = lampTint({ ...lampDefaults, gel: 0x0080ff })
  assert.ok(color[0] === 0 && color[1] > 0.21 && color[1] < 0.22 && color[2] === 1)
  const space = structuredClone(emptySpace)
  delete space.lamp.gel
  delete space.lamp.beam
  delete space.lamp.gloss
  const read = () => readLook(portable({ ...initial, space }, [])).p.space.lamp
  assert.equal(read().gel, 0xffffff)
  space.lamp.gel = 0xee00aa
  assert.equal(read().gel, space.lamp.gel)
  space.lamp.gel = -1
  assert.throws(read)
})

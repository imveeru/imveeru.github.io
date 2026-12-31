// Apple's FastAPI demo at apple-aiml-research/ml-flito, revision 8772dd0.
// Only talk to the loopback interface and never follow asset redirects.
export const localFlito = 'http://127.0.0.1:8000'
type Slot = {
  model_id: string
  checkpoint_name: string
  default_sampling_steps: number
  default_cfg_scale: number
  default_inference_mode: string
  default_ode_sampling_method: string
}
async function local(path: string, signal: AbortSignal, body?: FormData) {
  let response: Response
  try {
    response = await fetch(localFlito + path, {
      method: body ? 'POST' : 'GET',
      body,
      signal,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
  } catch {
    signal.throwIfAborted()
    throw Error(
      'Cannot reach local FLiTo. Check the launcher and local network permission, or import a PLY or SPZ file.',
    )
  }
  if (!response.ok)
    throw Error('Local FLiTo returned ' + response.status + '. Check its terminal for details.')
  return response
}
export async function generateFlito(image: Blob, signal: AbortSignal, progress: (status: string) => void) {
  progress('Checking local FLiTo…')
  const { models } = await (await local('/models', signal)).json()
  const slot: Slot | undefined = Array.isArray(models)
    ? models.find((m) => /^flito_(1step|4step_dmdinit|4step_mfinit)\.ckpt$/i.test(m?.checkpoint_name))
    : undefined
  if (
    !slot ||
    !slot.model_id ||
    !Number.isFinite(slot.default_sampling_steps) ||
    !Number.isFinite(slot.default_cfg_scale) ||
    !slot.default_inference_mode ||
    !slot.default_ode_sampling_method
  )
    throw Error('Start the Apple FLiTo demo with the flito_1step or a four-step FLiTo checkpoint.')
  progress('Isolating the object…')
  const pre = new FormData()
  pre.set('image', image, 'object.png')
  pre.set('crop', 'true')
  pre.set('remove_bg', 'true')
  const { preprocess_id } = await (await local('/preprocess', signal, pre)).json()
  if (!preprocess_id) throw Error('Preprocessing failed. Try a single object on a plain background.')
  const request = new FormData()
  request.set('preprocess_id', preprocess_id)
  request.set('model_ids', slot.model_id)
  request.set('compress_spz', 'false')
  for (const field of ['sampling_steps', 'cfg_scale', 'inference_mode', 'ode_sampling_method'] as const) {
    request.set(field + '_by_model', JSON.stringify({ [slot.model_id]: slot[`default_${field}`] }))
  }
  progress('Reconstructing with ' + slot.checkpoint_name.replace('.ckpt', '') + '…')
  const response = await local('/generate-stream', signal, request)
  if (!response.body) throw Error('No FLiTo progress stream.')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  let file = ''
  try {
    while (!file) {
      const { done, value } = await reader.read()
      pending += value ?? ''
      const lines = pending.split(/\r?\n/)
      pending = done ? '' : lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const event = JSON.parse(line.slice(5))
        if (event.model_id && event.model_id !== slot.model_id) continue
        if (event.type === 'error' || event.type === 'ply_error')
          throw Error(String(event.message || 'FLiTo generation failed').slice(0, 250))
        if (event.ply_filename) {
          if (!/^[\w.-]+\.ply$/i.test(event.ply_filename)) throw Error('Invalid FLiTo filename.')
          file = event.ply_filename
          break
        }
        if (typeof event.message === 'string') progress(event.message.slice(0, 90))
      }
      if (done) break
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (!file) throw Error('FLiTo stopped before returning a 3D object.')
  progress('Reading 3D object…')
  const asset = await local('/assets/' + file, signal)
  const blob = await asset.blob()
  if (!blob.size) throw Error('Empty FLiTo result.')
  return new File([blob], file, { type: 'application/octet-stream' })
}

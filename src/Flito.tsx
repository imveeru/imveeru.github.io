import { useEffect, useRef, useState } from 'react'
import { Box, X, RotateCcw, Download } from 'lucide-react'
import { Slider, ColorControl } from './controls'
import { generateFlito } from './flito-api'
import { download } from './looks'
import type { createView, Pose } from './flito-view'

const cache = new WeakMap<HTMLImageElement, File>()
const initial: Pose = { yaw: 0, pitch: 0, zoom: 100, background: '#272727' }
const repo = 'https://github.com/apple-aiml-research/ml-flito'
type Viewer = Awaited<ReturnType<typeof createView>>
async function png(img: HTMLImageElement) {
  const c = document.createElement('canvas')
  const scale = Math.min(1, 1536 / Math.max(img.naturalWidth, img.naturalHeight))
  c.width = Math.max(1, Math.round(img.naturalWidth * scale))
  c.height = Math.max(1, Math.round(img.naturalHeight * scale))
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return await new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(Error('Could not read this image.')))),
  )
}
export function Flito({
  image,
  close,
  apply,
}: {
  image: HTMLImageElement
  close: () => void
  apply: (file: File) => Promise<void>
}) {
  const [help, showHelp] = useState(false)
  const modal = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [pose, setPose] = useState(initial)
  const [file, setFile] = useState<File | undefined>(() => cache.get(image))
  const [status, report] = useState(''),
    [error, fail] = useState('')
  const [view, ready] = useState<Viewer>()
  const [saving, save] = useState(false)
  const request = useRef<AbortController | null>(null)
  const drag = useRef<{ x: number; y: number; pose: Pose } | null>(null)
  useEffect(() => {
    const el = modal.current!
    el.showModal()
    return () => {
      request.current?.abort()
      el.close()
    }
  }, [])
  useEffect(() => {
    if (!file) return
    let active = true,
      viewer: Viewer | undefined
    report('Opening 3D object…')
    fail('')
    const el = canvas.current!
    import('./flito-view')
      .then(async ({ createView }) => {
        if (!active) return
        viewer = await createView(el, file)
        if (!active) {
          viewer.dispose()
          return
        }
        await viewer.preview(initial)
        if (active) {
          cache.set(image, file)
          setPose(initial)
          ready(viewer)
          report('')
        }
      })
      .catch((e) => {
        if (active) {
          console.error(e)
          fail('Cannot render this file. Use a FLiTo Gaussian PLY or SPZ with WebGL 2 enabled.')
          report('')
        }
      })
    return () => {
      active = false
      viewer?.dispose()
      ready(undefined)
    }
  }, [file, image])
  useEffect(() => {
    if (view) view.preview(pose).catch(() => fail('Could not render this viewpoint.'))
  }, [pose, view])
  async function generate() {
    const controller = new AbortController()
    request.current = controller
    fail('')
    report('Preparing photo…')
    try {
      const output = await generateFlito(await png(image), controller.signal, report)
      if (!controller.signal.aborted) setFile(output)
    } catch (e) {
      if (!controller.signal.aborted) fail(e instanceof Error ? e.message : 'FLiTo unavailable.')
    } finally {
      request.current = null
      report('')
    }
  }
  async function useView() {
    if (!view || saving) return
    save(true)
    try {
      await apply(await view.capture(pose))
    } catch {
      save(false)
      fail('Could not use the rendered view. Try another angle.')
    }
  }
  const busy = !!status || saving
  return (
    <dialog
      ref={modal}
      className="glass flito"
      onCancel={(e) => {
        e.preventDefault()
        if (!saving) close()
      }}
      aria-label="FLiTo object perspective"
    >
      <div className="line">
        <h2>
          <Box /> FLiTo perspective
        </h2>
        <button className="icon" disabled={saving} aria-label="Close FLiTo" onClick={close}>
          <X />
        </button>
      </div>
      <div className="flito-body">
        <div className="object-preview">
          {!view && <img alt="Source object" src={image.src} />}
          <canvas
            key={file ? file.name + file.lastModified : 'empty'}
            ref={canvas}
            aria-label="Drag to orbit the 3D object"
            hidden={!view}
            onPointerDown={(e) => {
              if (saving) return
              drag.current = { x: e.clientX, y: e.clientY, pose }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              const start = drag.current
              if (!start || !e.currentTarget.hasPointerCapture(e.pointerId) || saving) return
              const scale = 210 / e.currentTarget.getBoundingClientRect().width
              const angle = start.pose.yaw + (e.clientX - start.x) * scale
              setPose({
                ...start.pose,
                yaw: Math.round((((angle % 360) + 540) % 360) - 180),
                pitch: Math.round(
                  Math.max(-89, Math.min(89, start.pose.pitch + (e.clientY - start.y) * scale)),
                ),
              })
            }}
            onLostPointerCapture={() => (drag.current = null)}
          />
        </div>
        <div className="flito-options">
          {view && file ? (
            <>
              <p>
                Drag to orbit. Use this angle as an editable 2048 × 2048 photo. Undo returns to your previous
                edit.
              </p>
              <fieldset disabled={saving} className="settings">
                <Slider
                  label="Orbit"
                  value={pose.yaw}
                  display={pose.yaw + '°'}
                  min={-180}
                  max={180}
                  change={(yaw) => setPose({ ...pose, yaw })}
                />
                <Slider
                  label="Elevation"
                  value={pose.pitch}
                  display={pose.pitch + '°'}
                  min={-89}
                  max={89}
                  change={(pitch) => setPose({ ...pose, pitch })}
                />
                <Slider
                  label="Zoom"
                  value={pose.zoom}
                  display={pose.zoom + '%'}
                  min={40}
                  max={250}
                  reset={100}
                  change={(zoom) => setPose({ ...pose, zoom })}
                />
                <ColorControl
                  label="Background"
                  value={pose.background}
                  change={(background) => setPose({ ...pose, background })}
                />
                <div className="modes">
                  <button onClick={() => setPose(initial)}>
                    <RotateCcw />
                    Reset
                  </button>
                  <button onClick={() => download(file, file.name)}>
                    <Download />
                    3D file
                  </button>
                </div>
                <button className="pill primary" onClick={useView}>
                  {saving ? 'Rendering…' : 'Use this view'}
                </button>
                <button
                  className="chip"
                  onClick={() => {
                    cache.delete(image)
                    setFile(undefined)
                    ready(undefined)
                  }}
                >
                  Choose another object
                </button>
              </fieldset>
            </>
          ) : (
            <>
              <p>
                Generate a 3D model of one object from the source photo. Works best with a clear silhouette.
                Hidden surfaces are estimated.
              </p>
              <p>
                Generation sends a resized copy to Apple’s FLiTo demo on this device at 127.0.0.1:8000. The
                demo saves results locally.
              </p>
              <button className="primary pill" disabled={busy} onClick={generate}>
                Generate with local FLiTo
              </button>
              <button className="glass pill" disabled={busy} onClick={() => input.current?.click()}>
                Import PLY or SPZ
              </button>
              <input
                ref={input}
                hidden
                type="file"
                accept=".ply,.spz"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) setFile(f)
                  e.target.value = ''
                }}
              />
              <button className="chip" aria-expanded={help} onClick={() => showHelp(!help)}>
                Set up local generation
              </button>
              {help && (
                <div className="setup-help">
                  <p>
                    For noncommercial research under{' '}
                    <a href={repo + '/blob/main/LICENSE_MODEL'} target="_blank" rel="noreferrer">
                      Apple’s model license
                    </a>
                    . Follow the{' '}
                    <a href={repo + '#installation'} target="_blank" rel="noreferrer">
                      FLiTo installation steps
                    </a>{' '}
                    on Apple silicon or NVIDIA Linux. Save the{' '}
                    <a href={import.meta.env.BASE_URL + 'iris-flito.py'} download="iris-flito.py">
                      local launcher
                    </a>{' '}
                    in the repository root. Run it there after setup.
                  </p>
                  <small>macOS</small>
                  <code>pixi run python iris-flito.py</code>
                  <small>Linux · inference environment</small>
                  <code>pixi run -e infer python iris-flito.py</code>
                  <p>
                    Allow local network access if asked. If your browser blocks it, import the PLY or SPZ
                    exported by Apple’s demo.
                  </p>
                </div>
              )}
            </>
          )}
          {status && <p role="status">{status}</p>}
          {request.current && (
            <button className="chip" onClick={() => request.current?.abort()}>
              Stop waiting
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
    </dialog>
  )
}

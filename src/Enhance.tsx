import { useState, useRef, useMemo, useEffect, type PointerEvent } from 'react'
import {
  ArrowUpRight,
  ScanLine,
  Expand,
  Eraser,
  Sparkles,
  Scan,
  LoaderCircle,
  X,
  ChevronRight,
  Undo2,
  Columns2,
  Check,
  Download,
} from 'lucide-react'
import type { Frame, Params } from './grade'
import { size } from './image'
import { download } from './looks'
import { Slider } from './controls'
import {
  allowedScale,
  flatGrade,
  gradeScene,
  proposals,
  sceneMatte,
  type Job,
  type Result,
  type Task,
} from './vision'
import { labels } from './scene-labels'
import models from './vision-models.json'

const features = {
  deblur: {
    title: 'Motion correction',
    model: 'NAFNet · GoPro',
    icon: ScanLine,
    action: 'Correct motion',
    help: 'Recover detail softened by camera shake or subject movement.',
  },
  upscale: {
    title: 'Super-resolution',
    model: 'Real-ESRGAN · General v3',
    icon: Expand,
    action: 'Upscale photo',
    help: 'Reconstruct fine textures at a higher resolution. New detail is estimated.',
  },
  remove: {
    title: 'Remove object',
    model: 'LaMa',
    icon: Eraser,
    action: 'Remove object',
    help: 'Paint over the object, including its edges and shadow. Leave some background for context.',
  },
  rate: {
    title: 'Edit Suggestions',
    model: 'NIMA · MobileNet',
    icon: Sparkles,
    action: 'Find suggestions',
    help: 'Compare your current edit with 11 variations. Scores estimate aesthetic preference on a 1–10 scale.',
  },
  scene: {
    title: 'Scene selection',
    model: 'SegFormer-B0',
    icon: Scan,
    action: 'Identify regions',
    help: 'Select a region such as sky, water or people and adjust it independently.',
  },
}
export function EnhanceList({ open, disabled }: { open: (task: Task) => void; disabled: boolean }) {
  return (
    <section className="enhance-list">
      <h2>Enhance</h2>
      {(Object.keys(features) as Task[])
        .filter((k) => k !== 'rate')
        .map((k) => {
          const { icon: Icon, title, model } = features[k]
          return (
            <button key={k} onClick={() => open(k)} disabled={disabled}>
              <i>
                <Icon />
              </i>
              <span>
                {title}
                <small>{model}</small>
              </span>
              <ChevronRight size={14} />
            </button>
          )
        })}
      <p>Processing stays on this device. Each model downloads on first use.</p>
    </section>
  )
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function capture(src: HTMLImageElement | HTMLCanvasElement, w: number, h: number) {
  const ctx = canvas(w, h).getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}
function image(f: Frame) {
  return new ImageData(f.data as Uint8ClampedArray<ArrayBuffer>, f.width, f.height)
}
function toCanvas(f: Frame) {
  const c = canvas(f.width, f.height)
  c.getContext('2d')!.putImageData(image(f), 0, 0)
  return c
}
type Mark = { points: [number, number][]; diameter: number; erase: boolean }
function draw(c: HTMLCanvasElement, marks: Mark[]) {
  const ctx = c.getContext('2d')!
  const { width: w, height: h } = c
  ctx.clearRect(0, 0, w, h)
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = '#ff6949'
  for (const mark of marks) {
    ctx.globalCompositeOperation = mark.erase ? 'destination-out' : 'source-over'
    ctx.lineWidth = mark.diameter * Math.max(w, h)
    const [[x, y]] = mark.points
    ctx.beginPath()
    ctx.moveTo(x * w, y * h)
    ctx.lineTo(x * w + 0.01, y * h)
    for (const [a, b] of mark.points) ctx.lineTo(a * w, b * h)
    ctx.stroke()
  }
  ctx.globalCompositeOperation = 'source-over'
}
function runWorker(job: Job, signal: AbortSignal, status: (v: string) => void, gpu: boolean) {
  return new Promise<Result>((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' })
    function stop() {
      worker.terminate()
      signal.removeEventListener('abort', abort)
    }
    function abort() {
      stop()
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort, { once: true })
    worker.onerror = () => {
      stop()
      reject(Error('Unable to start the model on this device.'))
    }
    worker.onmessage = ({ data }) => {
      if (data.status) {
        status(data.status)
        return
      }
      stop()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    try {
      worker.postMessage({ job, gpu })
    } catch (e) {
      stop()
      reject(e)
    }
  })
}

type Props = {
  waiting: boolean
  task: Task
  img: HTMLImageElement
  p: Params
  close: () => void
  render: (patch: Partial<Params>) => HTMLCanvasElement
  apply: (file: File) => Promise<void>
  adjust: (patch: Partial<Params>) => void
}
export function Enhance({ task, img, p, close, render, apply, adjust, waiting }: Props) {
  const modal = useRef<HTMLDialogElement>(null),
    view = useRef<HTMLCanvasElement>(null),
    brush = useRef<HTMLCanvasElement>(null)
  const work = useRef<AbortController | null>(null)
  const [status, report] = useState(''),
    [saving, save] = useState(false),
    [error, fail] = useState('')
  const [result, setResult] = useState<HTMLCanvasElement>(),
    [before, compare] = useState(false)
  const [detail, inspect] = useState<[number, number]>()
  const [strength, mix] = useState(90),
    [scale, resize] = useState<2 | 4>(2)
  const [marks, paint] = useState<Mark[]>([]),
    [diameter, setDiameter] = useState(6),
    [erase, setErase] = useState(false)
  const stroke = useRef<Mark | null>(null)
  const [classes, identify] = useState<Uint8Array>(),
    [ids, select] = useState<number[]>([])
  const [grade, tune] = useState(flatGrade),
    [show, showMask] = useState(true)
  const [scores, rank] = useState<number[]>(),
    [choice, pick] = useState(0)
  const variants = useMemo(() => proposals(p), [p])
  const previews = useRef<HTMLCanvasElement[]>([])
  const [w, h] = size(img, 4096)
  const [pw, ph] = size(img, 1100)
  const source = useMemo(() => capture(img, pw, ph), [img, pw, ph])
  const matte = useMemo(() => classes && sceneMatte(source, classes, ids), [classes, ids, source])
  const counts = useMemo(() => {
    const bins = new Map<number, number>()
    classes?.forEach((i) => bins.set(i, (bins.get(i) ?? 0) + 1))
    return Array.from(bins).sort((a, b) => b[1] - a[1])
  }, [classes])
  const sorted = scores?.map((score, i) => ({ score, i })).sort((a, b) => b.score - a.score)
  const { title, model, help, action, icon: Icon } = features[task]
  const message = waiting ? 'Waiting for photo analysis…' : status
  const busy = !!message || saving
  const painting = task === 'remove' && !result && !busy
  const oversized = task === 'upscale' && Math.max(w, h) * scale > 4096
  const canScale = allowedScale(w, h, scale)
  const ready = !!result || !!scores || !!classes
  const changed =
    !!result ||
    (!!scores && choice !== 0) ||
    (!!classes && !!ids.length && !!(grade.exposure || grade.warmth || grade.saturation))
  const sourceTitle = task === 'rate' ? 'Current edit' : 'Source'
  useEffect(() => {
    const el = modal.current!
    el.showModal()
    if (task === 'rate') {
      try {
        previews.current[0] = render({})
      } catch {
        fail('Cannot render the current edit. Try a smaller photo.')
      }
    }
    return () => {
      work.current?.abort()
      el.close()
    }
  }, [])
  useEffect(() => {
    const c = view.current!,
      ctx = c.getContext('2d')!
    const candidate = previews.current[before ? 0 : choice]
    if (candidate) {
      c.width = candidate.width
      c.height = candidate.height
      ctx.drawImage(candidate, 0, 0)
      return
    }
    c.width = pw
    c.height = ph
    if (result && detail) {
      const [x, y] = detail.map((v) => Math.min(2 / 3, Math.max(0, v - 1 / 6)))
      const crop = (src: HTMLCanvasElement | HTMLImageElement, width: number, height: number) => {
        ctx.drawImage(src, x * width, y * height, width / 3, height / 3, 0, 0, pw, ph)
      }
      ctx.imageSmoothingQuality = 'high'
      crop(img, img.naturalWidth, img.naturalHeight)
      if (!before) {
        ctx.globalAlpha = task === 'deblur' ? strength / 100 : 1
        crop(result, result.width, result.height)
        ctx.globalAlpha = 1
      }
      return
    }
    if (matte && !before) {
      ctx.putImageData(image(gradeScene(source, matte, grade, show)), 0, 0)
      return
    }
    ctx.putImageData(image(source), 0, 0)
    if (!before && result) {
      ctx.globalAlpha = task === 'deblur' ? strength / 100 : 1
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(result, 0, 0, pw, ph)
      ctx.globalAlpha = 1
    }
  }, [source, result, matte, grade, show, before, strength, choice, scores, task, pw, ph, detail, img])
  useEffect(() => {
    if (brush.current) draw(brush.current, marks)
  }, [marks, painting])
  function point(e: PointerEvent<HTMLCanvasElement>) {
    const el = e.currentTarget,
      r = el.getBoundingClientRect()
    if (!e.isPrimary || busy) return
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return
      el.setPointerCapture(e.pointerId)
      stroke.current = { diameter: diameter / 100, erase, points: [] }
    }
    if (!stroke.current || !el.hasPointerCapture(e.pointerId)) return
    stroke.current.points.push([(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height])
    draw(el, [...marks, stroke.current])
  }
  function finish() {
    if (stroke.current?.points.length) paint([...marks, stroke.current])
    stroke.current = null
  }
  function chooseRegion(id: number) {
    select(ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id])
    showMask(true)
  }
  function makeJob(): Job {
    if (task === 'rate') {
      previews.current = variants.map((v) => render(v.patch))
      return { task, frames: previews.current.map((c) => capture(c, 224, 224)) }
    }
    if (task === 'scene') return { task, frame: capture(img, 512, 512) }
    const frame = capture(img, w, h)
    if (task === 'remove') {
      const c = canvas(w, h)
      draw(c, marks)
      const pixels = c.getContext('2d')!.getImageData(0, 0, w, h).data
      const mask = new Uint8Array(w * h)
      for (let i = 0; i < mask.length; i++) mask[i] = pixels[4 * i + 3]
      return { task, frame, mask }
    }
    return task === 'upscale' ? { task, frame, scale } : { task, frame }
  }
  async function go() {
    const controller = new AbortController(),
      signal = controller.signal
    work.current = controller
    report('Preparing photo…')
    fail('')
    compare(false)
    try {
      await new Promise((resolve) => setTimeout(resolve, 25))
      signal.throwIfAborted()
      const job = makeJob()
      const gpu = (task === 'deblur' || task === 'upscale') && 'gpu' in navigator
      let output: Result
      try {
        output = await runWorker(job, signal, report, gpu)
      } catch (e) {
        if (!gpu || signal.aborted) throw e
        report('Retrying on CPU…')
        output = await runWorker(job, signal, report, false)
      }
      signal.throwIfAborted()
      if ('frame' in output) setResult(toCanvas(output.frame))
      if ('classes' in output) {
        identify(output.classes)
        const hist = new Uint32Array(150)
        output.classes.forEach((id) => hist[id]++)
        select([hist.indexOf(Math.max(...hist))])
      }
      if ('scores' in output) {
        rank(output.scores)
        pick(output.scores.indexOf(Math.max(...output.scores)))
      }
    } catch (e) {
      if (!signal.aborted) fail(String(e))
    } finally {
      if (work.current === controller) {
        work.current = null
        report('')
      }
    }
  }
  useEffect(() => {
    if (task === 'rate' && !waiting) void go()
  }, [task, waiting])
  async function commit() {
    if (scores) {
      adjust(variants[choice].patch)
      return
    }
    save(true)
    fail('')
    try {
      await new Promise((resolve) => setTimeout(resolve, 25))
      let out = result
      if (classes) {
        const input = capture(img, w, h)
        out = toCanvas(gradeScene(input, sceneMatte(input, classes, ids), grade))
      } else if (task === 'deblur' && out) {
        const c = canvas(w, h),
          ctx = c.getContext('2d')!
        ctx.drawImage(img, 0, 0, w, h)
        ctx.globalAlpha = strength / 100
        ctx.drawImage(out, 0, 0)
        out = c
      }
      if (!out) throw Error('Please run this tool first.')
      const blob = await new Promise<Blob>((resolve, reject) =>
        out.toBlob(
          (b) => (b ? resolve(b) : reject(Error('Cannot encode this size on this device.'))),
          'image/png',
        ),
      )
      const name = 'Iris Lab ' + title + '.png'
      if (oversized) download(blob, name)
      else await apply(new File([blob], name, { type: 'image/png' }))
    } catch (e) {
      fail(String(e))
    } finally {
      save(false)
    }
  }
  return (
    <dialog
      ref={modal}
      className="vision glass"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!saving) close()
      }}
    >
      <div className="line vision-title">
        <h2>
          <Icon />
          {title}
        </h2>
        {ready && (
          <button
            className={'chip ' + (before ? 'active' : '')}
            aria-pressed={before}
            onClick={() => compare(!before)}
          >
            <Columns2 size={14} />
            {before ? 'Show result' : sourceTitle}
          </button>
        )}
        <button className="icon" aria-label="Close tool" disabled={saving} onClick={close}>
          <X />
        </button>
      </div>
      <div className="vision-layout">
        <div className="vision-photo">
          <canvas
            ref={view}
            aria-label="Photo preview"
            className={classes ? 'region-picker' : result ? (detail ? 'zoom-out' : 'zoom-in') : ''}
            onClick={(e) => {
              if (busy) return
              const r = e.currentTarget.getBoundingClientRect()
              if (result) {
                inspect(detail ? undefined : [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height])
                return
              }
              if (!classes || before) return
              chooseRegion(
                classes[
                  Math.min(127, Math.floor((128 * (e.clientY - r.top)) / r.height)) * 128 +
                    Math.min(127, Math.floor((128 * (e.clientX - r.left)) / r.width))
                ],
              )
            }}
          />
          {painting && (
            <canvas
              aria-label="Paint removal mask"
              ref={brush}
              width={pw}
              height={ph}
              onPointerDown={point}
              onPointerMove={point}
              onLostPointerCapture={finish}
            />
          )}
          {result && (
            <small className="detail-help">{detail ? '3× · Tap to fit' : 'Tap to inspect detail'}</small>
          )}
          {message && (
            <div className="vision-status" role="status">
              <LoaderCircle className="spin" />
              {message}
            </div>
          )}
        </div>
        <div className="vision-options">
          <a
            className="model-link"
            target="_blank"
            rel="noreferrer"
            href={import.meta.env.BASE_URL + 'vision/' + task + '.txt'}
          >
            {model} · {Math.ceil(models[task].bytes / 1e6)} MB <ArrowUpRight size={13} />
          </a>
          <p>
            {classes ? 'Tap the image or select one or more regions. Move a slider to see the result.' : help}
          </p>
          {task === 'scene' && <small>For noncommercial research and evaluation.</small>}
          {task === 'upscale' && (
            <>
              <div className="option-grid">
                {([2, 4] as const).map((n) => (
                  <button
                    disabled={busy || !allowedScale(w, h, n)}
                    key={n}
                    aria-pressed={scale === n}
                    onClick={() => {
                      if (n === scale) return
                      resize(n)
                      setResult(undefined)
                      inspect(undefined)
                      compare(false)
                    }}
                  >
                    {n}×
                  </button>
                ))}
              </div>
              <small>
                {canScale
                  ? w * scale + ' × ' + h * scale
                  : 'Choose a smaller source. Output is limited to 8192 px and 32 MP.'}
              </small>
              {oversized && canScale && (
                <p>Above the editor’s 4096 px limit. Save the enlarged source directly as a PNG.</p>
              )}
            </>
          )}
          {painting && (
            <>
              <div className="option-grid">
                <button aria-pressed={!erase} onClick={() => setErase(false)}>
                  Paint
                </button>
                <button aria-pressed={erase} onClick={() => setErase(true)}>
                  Erase
                </button>
              </div>
              <Slider
                label="Brush size"
                min={1}
                max={24}
                reset={6}
                value={diameter}
                display={diameter + '%'}
                change={setDiameter}
              />
              <div className="modes">
                <button disabled={!marks.length} onClick={() => paint(marks.slice(0, -1))}>
                  <Undo2 size={14} />
                  Undo stroke
                </button>
                <button disabled={!marks.length} onClick={() => paint([])}>
                  Clear
                </button>
              </div>
            </>
          )}
          {task === 'remove' && result && (
            <button
              className="chip"
              onClick={() => {
                setResult(undefined)
                inspect(undefined)
                compare(false)
              }}
            >
              Refine mask
            </button>
          )}
          {task === 'deblur' && result && (
            <Slider
              value={strength}
              label="Strength"
              reset={90}
              min={1}
              display={strength + '%'}
              change={(v) => {
                mix(v)
                compare(false)
              }}
            />
          )}
          {classes && (
            <>
              <div className="modes regions">
                {counts.map(([id, count]) => (
                  <button
                    key={id}
                    aria-pressed={ids.includes(id)}
                    onClick={() => {
                      compare(false)
                      chooseRegion(id)
                    }}
                  >
                    {labels[id]} <small>{Math.max(0.1, Math.round((count * 1000) / 16384) / 10)}%</small>
                  </button>
                ))}
              </div>
              <button
                className="chip"
                aria-pressed={show}
                onClick={() => {
                  compare(false)
                  showMask(!show)
                }}
              >
                {show ? 'Hide mask' : 'Show mask'}
              </button>
              {(['exposure', 'warmth', 'saturation'] as const).map((k) => {
                const range = k === 'exposure' ? 2 : 100
                return (
                  <Slider
                    key={k}
                    label={k[0].toUpperCase() + k.slice(1)}
                    min={-range}
                    max={range}
                    step={range === 2 ? 0.05 : 1}
                    value={grade[k]}
                    display={grade[k] + (range === 2 ? ' EV' : '')}
                    change={(v) => {
                      tune({ ...grade, [k]: v })
                      showMask(false)
                      compare(false)
                    }}
                  />
                )
              })}
            </>
          )}
          {scores && sorted && (
            <>
              <small>Current edit · {scores[0].toFixed(2)} / 10</small>
              <div className="recommendations">
                {sorted.map(({ score, i }) => (
                  <button
                    key={i}
                    aria-pressed={choice === i}
                    onClick={() => {
                      pick(i)
                      compare(false)
                    }}
                  >
                    {choice === i && <Check size={13} />}
                    {variants[i].name}
                    <output>{score.toFixed(2)}</output>
                  </button>
                ))}
              </div>
              {sorted[0].i === 0 && <p>Your current edit ranked highest.</p>}
            </>
          )}
          {task !== 'rate' && !oversized && (
            <small>
              Previewing the source at {w} × {h}. Iris Lab reapplies your edits after you confirm.
            </small>
          )}
          {error && <p role="alert">{error}</p>}
          {waiting ? (
            <button className="glass pill" onClick={close}>
              Cancel
            </button>
          ) : status ? (
            <button className="glass pill" onClick={() => work.current?.abort()}>
              Cancel processing
            </button>
          ) : ready ? (
            <button className="primary pill" disabled={!changed || saving} onClick={commit}>
              {saving ? (
                'Preparing…'
              ) : oversized ? (
                <>
                  <Download />
                  Save PNG
                </>
              ) : (
                'Apply'
              )}
            </button>
          ) : (
            <button
              className="primary pill"
              disabled={
                busy ||
                (task === 'remove' && !marks.some((m) => !m.erase)) ||
                (task === 'upscale' && !canScale)
              }
              onClick={go}
            >
              {action}
            </button>
          )}
        </div>
      </div>
    </dialog>
  )
}

import { ToneGraph } from './CurvePlot'
import { useState, useRef } from 'react'
import {
  Pipette,
  ChartScatter,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Trash2,
  Eye,
  EyeOff,
  Plus,
  Paintbrush,
  Check,
  PanelTop,
  Camera,
  Move,
  Sun,
  Layers,
  Type,
  Aperture,
  Blend,
  Focus,
  Sparkles,
  ScanFace,
  Brush,
  Contrast,
  Crop,
  RotateCw,
  Expand,
  Frame,
  Palette,
  Blend as Double,
  PenTool,
  SlidersHorizontal,
  SunDim,
  Mountain,
  ImagePlus,
  CloudSun,
  CloudFog,
  Shuffle,
  Film,
  ChartSpline,
  WandSparkles,
  Grid2x2,
  SquareDashed,
  Hand,
  LoaderCircle,
} from 'lucide-react'
import { ColorMap } from './ColorMap'
import type { Cluster } from './palette'
import { layer, tools, type Layer } from './stack'
import { parseCube } from './cube'
import { detectFace, type Landmark } from './face'
import { Slider, Options, ColorControl } from './controls'
import { formats, loadPhoto, type Photo } from './image'
import type { RawOptions } from './raw'

const icons = [
  SlidersHorizontal,
  Mountain,
  ChartSpline,
  Sun,
  ChartScatter,
  Palette,
  Pipette,
  Crop,
  RotateCw,
  Grid2x2,
  Expand,
  Focus,
  Brush,
  WandSparkles,
  CloudSun,
  Sparkles,
  Contrast,
  SunDim,
  Camera,
  Film,
  Shuffle,
  PenTool,
  Blend,
  Contrast,
  ScanFace,
  Move,
  Aperture,
  SquareDashed,
  Double,
  Type,
  Frame,
  CloudSun,
  Palette,
  Grid2x2,
  Move,
  Sun,
  CloudFog,
]
export function RawPanel({
  photo,
  develop,
  busy,
}: {
  photo: Photo
  develop: (options: RawOptions) => void
  busy: boolean
}) {
  const [opts, update] = useState<RawOptions>(photo.options ?? {})
  const change = (patch: RawOptions) => update({ ...opts, ...patch })
  return (
    <div className="settings">
      <span>Sensor white balance</span>
      <Options
        label="Sensor white balance"
        items={['Camera', 'Daylight', 'Auto']}
        selected={['camera', 'daylight', 'auto'].indexOf(opts.whiteBalance ?? 'camera')}
        choose={(i) => change({ whiteBalance: (['camera', 'daylight', 'auto'] as const)[i] })}
      />
      <span>Highlights</span>
      <Options
        label="Highlights"
        items={['Clip', 'Blend', 'Reconstruct', 'Strong']}
        selected={[0, 2, 3, 7].indexOf(opts.highlight ?? 2)}
        choose={(i) => change({ highlight: [0, 2, 3, 7][i] })}
      />
      <Slider
        label="Sensor exposure"
        min={-2}
        max={3}
        step={0.1}
        value={opts.exposure ?? 0}
        change={(v) => change({ exposure: v })}
      />
      <button
        className={'toggle ' + ((opts.autoBright ?? true) ? 'on' : '')}
        aria-pressed={opts.autoBright ?? true}
        onClick={() => change({ autoBright: !(opts.autoBright ?? true) })}
      >
        Automatic brightness
        <i />
      </button>
      <button className="pill primary" disabled={busy} onClick={() => develop(opts)}>
        Develop RAW
      </button>
    </div>
  )
}
export type PaintOptions = {
  size: number
  erase: boolean
  show: boolean
  masking: boolean
  protect?: boolean
  selection?: boolean
}
type Props = {
  stack: Layer[]
  index: number
  choose: (i: number) => void
  commit: (layers: Layer[], key?: string) => void
  photo: Photo
  paint: PaintOptions
  changePaint: (o: PaintOptions) => void
  report: (message: string) => void
  hasDepth: boolean
  analyzeColors: (index: number) => Cluster[]
  preview: HTMLCanvasElement | null
  manage: () => void
  saveLook: () => void
  loadLook: () => void
}
export function Toolbox({
  manage,
  hasDepth,
  stack,
  index,
  choose,
  commit,
  photo,
  paint,
  changePaint,
  report,
  preview,
  analyzeColors,
  saveLook,
  loadLook,
}: Props) {
  const [pending, wait] = useState(false),
    [faces, setFaces] = useState<Landmark[][]>([])
  const input = useRef<HTMLInputElement>(null)
  const current = stack[index],
    spec = current && tools[current.name]
  async function add(name: string) {
    const newLayer = layer(name)
    if (name === 'Color map') newLayer.palette = analyzeColors(stack.length)
    if (tools[name].face) {
      wait(true)
      try {
        const found = await detectFace(photo.img)
        if (!found.length) {
          report('No face detected in this photo. Try a clearer, front-facing portrait.')
          return
        }
        setFaces(found)
        newLayer.face = found[0]
        newLayer.faceIndex = 0
      } catch {
        report('Unable to run face detection. Check browser memory or reload the model.')
        return
      } finally {
        wait(false)
      }
    }
    commit([...stack, newLayer])
    choose(stack.length)
  }
  const set = (patch: Partial<Layer>, key = '') =>
    commit(
      stack.map((l, i) => (i === index ? { ...l, ...patch } : l)),
      key ? index + '-' + key : '',
    )
  const show = (patch: Partial<PaintOptions>) => changePaint({ ...paint, ...patch })
  const remove = (i: number) => {
    commit(stack.filter((_, k) => k !== i))
    choose(-1)
  }
  const toggle = (i: number) => commit(stack.map((l, k) => (k === i ? { ...l, hidden: !l.hidden } : l)))
  const move = (i: number, k: number) => {
    const arr = stack.slice()
    arr.splice(k, 0, ...arr.splice(i, 1))
    commit(arr)
  }
  const measure = () => {
    if (!preview) return
    const ctx = preview.getContext('2d')!,
      data = ctx.getImageData(0, 0, preview.width, preview.height).data
    let count = 0,
      r = 0,
      g = 0,
      b = 0,
      sq = 0
    for (let i = 0; i < data.length; i += 64) {
      r += data[i]
      g += data[i + 1]
      b += data[i + 2]
      sq += ((data[i] + data[i + 1] + data[i + 2]) / 3) ** 2
      count++
    }
    r /= count
    g /= count
    b /= count
    const mean = (r + g + b) / 3,
      sd = Math.sqrt(Math.max(0, sq / count - mean * mean))
    const limit = (v: number) => Math.min(100, Math.max(-100, Math.round(v)))
    if (current.name === 'White balance') set({ v: balance(r, g, b) })
    else set({ v: [limit((124 - mean) * 0.8), limit((57 - sd) * 1.3), 5, 12, -8, 8, 0] })
  }
  if (!current)
    return (
      <div className="toolbox">
        <div className="line">
          <h2>
            <Layers />
            Edit stack
          </h2>
          <div className="nav">
            <button onClick={saveLook}>Save look</button>
            <button onClick={loadLook}>Apply look</button>
          </div>
        </div>
        <button className="glass pill" onClick={manage}>
          <Film />
          Looks & batch editing
        </button>
        {[...stack].reverse().map((l, k) => {
          const i = stack.length - k - 1
          return (
            <div className="stackItem" key={i}>
              <button title={l.hidden ? 'Show' : 'Hide'} onClick={() => toggle(i)}>
                {l.hidden ? <EyeOff /> : <Eye />}
              </button>
              <button onClick={() => choose(i)}>{l.name}</button>
              <button disabled={i === stack.length - 1} aria-label="Move up" onClick={() => move(i, i + 1)}>
                <ChevronUp />
              </button>
              <button disabled={!i} aria-label="Move down" onClick={() => move(i, i - 1)}>
                <ChevronDown />
              </button>
              <button aria-label="Delete layer" onClick={() => remove(i)}>
                <Trash2 />
              </button>
            </div>
          )
        })}
        <h2>
          <Plus />
          Add tool
        </h2>
        {pending && (
          <p>
            <LoaderCircle className="spin" /> Finding faces…
          </p>
        )}
        <div className="toolgrid">
          {Object.keys(tools).map((name, i) => {
            const Icon = icons[i] ?? PanelTop
            return (
              <button disabled={pending} key={name} onClick={() => add(name)}>
                <Icon />
                {name}
              </button>
            )
          })}
        </div>
      </div>
    )
  const drawing = spec.brush || paint.masking
  return (
    <div className="toolbox">
      <div className="line">
        <button aria-label="All tools" className="icon" onClick={() => choose(-1)}>
          <ChevronLeft />
        </button>
        <h2>{current.name}</h2>
        <button className="icon" aria-label="Delete layer" onClick={() => remove(index)}>
          <Trash2 />
        </button>
      </div>
      {current.hidden && (
        <button className="chip" onClick={() => toggle(index)}>
          Show hidden layer
        </button>
      )}
      <p>
        {paint.masking
          ? 'Paint the parts of the photo to receive this edit.'
          : (spec.hint ?? (spec.position ? 'Drag on your image to set the center.' : ''))}
      </p>
      {current.name === 'Color map' && !paint.masking && (
        <ColorMap
          items={current.palette ?? []}
          change={(palette, key) => set({ palette }, key)}
          resample={() => set({ palette: analyzeColors(index) })}
        />
      )}
      {current.name === 'Color select' && !paint.masking && (
        <>
          <div className="modes">
            <button aria-pressed={!paint.protect} onClick={() => show({ protect: false })}>
              Select
            </button>
            <button aria-pressed={!!paint.protect} onClick={() => show({ protect: true })}>
              Protect
            </button>
            <button aria-pressed={!!paint.selection} onClick={() => show({ selection: !paint.selection })}>
              {paint.selection ? 'Show photo' : 'Show mask'}
            </button>
          </div>
          {paint.selection && (
            <p>White shows the selection before layer strength. The mask stays out of exports.</p>
          )}
          <div className="sample-list">
            {current.samples?.map(({ rgb, protect }, i) => (
              <button
                key={i}
                title={'Remove ' + (protect ? 'protected' : 'selected') + ' sample'}
                aria-label={'Remove ' + (protect ? 'protected' : 'selected') + ' sample ' + (i + 1)}
                onClick={() => set({ samples: current.samples!.filter((_, j) => i !== j) })}
              >
                <i style={{ backgroundColor: 'rgb(' + rgb.join(',') + ')' }} />
                {protect ? '−' : '+'}
              </button>
            ))}
            {!!current.samples?.length && (
              <button className="chip" onClick={() => set({ samples: [] })}>
                Clear
              </button>
            )}
          </div>
          <p>
            {current.samples?.some((s) => !s.protect)
              ? 'Adjust hue, saturation or lightness. Tap a swatch to remove it.'
              : 'Select a color to start. KNN finds similar colors across the photo.'}
          </p>
        </>
      )}
      {spec.face && faces.length > 1 && (
        <div className="modes">
          {faces.map((face, i) => (
            <button
              key={i}
              aria-pressed={i === current.faceIndex}
              onClick={() => set({ face, faceIndex: i })}
            >
              Face {i + 1}
            </button>
          ))}
        </div>
      )}
      {spec.modes && (
        <div className="modes">
          {spec.modes.map((choice, i) => (
            <button key={i} aria-pressed={current.mode === i} onClick={() => set({ mode: i })}>
              {choice}
            </button>
          ))}
        </div>
      )}
      {current.name === 'LUT' && (
        <div className="lutInput">
          <button className="glass pill" onClick={() => input.current?.click()}>
            {' '}
            {current.cube?.name ?? 'Import .cube'}
          </button>
          <input
            aria-label="Import LUT"
            ref={input}
            hidden
            type="file"
            accept=".cube"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              try {
                set({ cube: parseCube(await file.text(), file.name) })
              } catch (error) {
                report(String(error))
              }
            }}
          />
        </div>
      )}
      {current.name === 'Color grade' && (
        <div
          className="wheel"
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
            const r = e.currentTarget.getBoundingClientRect(),
              x = ((e.clientX - r.left) / r.width) * 2 - 1,
              y = ((e.clientY - r.top) / r.height) * 2 - 1
            const v = current.v.slice()
            v[current.mode * 3] = Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360)
            v[current.mode * 3 + 1] = Math.round(Math.min(1, Math.hypot(x, y)) * 100)
            set({ v }, 'wheel')
          }}
        >
          <i
            style={{
              left:
                50 +
                current.v[current.mode * 3 + 1] *
                  0.5 *
                  Math.cos((current.v[current.mode * 3] * Math.PI) / 180) +
                '%',
              top:
                50 +
                current.v[current.mode * 3 + 1] *
                  0.5 *
                  Math.sin((current.v[current.mode * 3] * Math.PI) / 180) +
                '%',
            }}
          />
        </div>
      )}
      {current.name === 'Curves' && <ToneGraph key={index + '-' + current.mode} l={current} set={set} />}
      {current.name === 'Text' && (
        <div className="settings">
          <textarea
            aria-label="Text"
            value={current.text}
            onChange={(e) => set({ text: e.target.value }, 'text')}
          />
          <ColorControl
            label="Text color"
            value={current.color ?? '#ffffff'}
            change={(color) => set({ color }, 'color')}
          />
        </div>
      )}
      {current.name === 'Double exposure' && (
        <>
          <input
            ref={input}
            type="file"
            hidden
            accept={formats}
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              wait(true)
              try {
                set({ overlay: (await loadPhoto(file)).img })
              } catch {
                report('Could not open the second image.')
              } finally {
                wait(false)
              }
            }}
          />
          <button className="pill glass" disabled={pending} onClick={() => input.current?.click()}>
            <ImagePlus />
            {current.overlay ? 'Change second image' : 'Open second image'}
          </button>
        </>
      )}
      {['Tune image', 'White balance'].includes(current.name) && (
        <button className="chip" onClick={measure}>
          <Sparkles />
          Auto
        </button>
      )}
      <div className="settings">
        {spec.controls?.map(([label, initial, min = 0, max = 100], i) => {
          if (current.name === 'Color grade' && Math.floor(i / 3) !== current.mode) return null
          if (current.name === 'Crop' && i === 1 && current.mode !== 0) return null
          return (
            <Slider
              key={label}
              label={label}
              value={current.v[i]}
              display={current.name === 'Color select' && i === 3 ? current.v[i] + '°' : undefined}
              min={min}
              max={max}
              reset={initial}
              change={(value) => set({ v: current.v.map((v, k) => (i === k ? value : v)) }, label)}
            />
          )
        })}
      </div>
      {!spec.geometry && (
        <div className="settings">
          <Slider
            label="Layer strength"
            value={current.opacity ?? 100}
            reset={100}
            change={(opacity) => set({ opacity }, 'opacity')}
          />
          {!spec.brush && hasDepth && (
            <>
              <div className="modes">
                <button aria-pressed={!current.smart} onClick={() => set({ smart: undefined })}>
                  All
                </button>
                <button aria-pressed={current.smart === 'subject'} onClick={() => set({ smart: 'subject' })}>
                  Subject
                </button>
                <button
                  aria-pressed={current.smart === 'background'}
                  onClick={() => set({ smart: 'background' })}
                >
                  Background
                </button>
              </div>
              {current.smart && <p>Mask follows the focus depth. Tap the subject in Camera to change it.</p>}
            </>
          )}
          {!spec.brush && (
            <button
              className="chip"
              aria-pressed={paint.masking}
              onClick={() => show({ masking: !paint.masking, show: false })}
            >
              <Paintbrush />
              {paint.masking ? 'Finish masking' : 'Brush mask'}
            </button>
          )}
          {drawing && (
            <>
              <Slider
                label="Brush size"
                value={paint.size}
                display={paint.size + '%'}
                min={1}
                max={45}
                change={(size) => show({ size })}
                reset={5}
              />
              <div className="modes">
                <button aria-pressed={!paint.erase} onClick={() => show({ erase: false })}>
                  Paint
                </button>
                <button aria-pressed={paint.erase} onClick={() => show({ erase: true })}>
                  Erase
                </button>
                <button aria-pressed={paint.show} onClick={() => show({ show: !paint.show })}>
                  Show mask
                </button>
                {!spec.brush && hasDepth && (
                  <>
                    <div className="modes">
                      <button aria-pressed={!current.smart} onClick={() => set({ smart: undefined })}>
                        All
                      </button>
                      <button
                        aria-pressed={current.smart === 'subject'}
                        onClick={() => set({ smart: 'subject' })}
                      >
                        Subject
                      </button>
                      <button
                        aria-pressed={current.smart === 'background'}
                        onClick={() => set({ smart: 'background' })}
                      >
                        Background
                      </button>
                    </div>
                    {current.smart && (
                      <p>Mask follows the focus depth. Tap the subject in Camera to change it.</p>
                    )}
                  </>
                )}
                {!spec.brush && (
                  <button
                    aria-pressed={!!current.inverted}
                    onClick={() => set({ inverted: !current.inverted })}
                  >
                    Invert
                  </button>
                )}
                <button onClick={() => set({ strokes: [], mask: undefined, inverted: false })}>Clear</button>
              </div>
            </>
          )}
        </div>
      )}
      <button className="pill primary done" onClick={() => choose(-1)}>
        <Check />
        Done
      </button>
    </div>
  )
}
export function balance(r: number, g: number, b: number) {
  const clamp = (n: number) => Math.min(100, Math.max(-100, Math.round(n)))
  return [
    clamp(Math.log2((b + 1) / (r + 1)) * 83),
    clamp(Math.log2((g + 1) / Math.sqrt((r + 1) * (b + 1))) * 133),
  ]
}

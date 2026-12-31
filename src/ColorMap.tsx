import { useRef, useState, type PointerEvent } from 'react'
import { RotateCcw, RefreshCw } from 'lucide-react'
import { hsl, type Cluster, type Triple } from './palette'
import { Slider } from './controls'

const clamp = (v: number, max = 100) => Math.min(max, Math.max(0, v))
function target(c: Cluster): Triple {
  const [h, s, l] = hsl(c.rgb)
  return [(h + c.delta[0] + 360) % 360, clamp(s + c.delta[1]), clamp(l + c.delta[2])]
}
const paint = ([h, s, l]: Triple) => `hsl(${h} ${s}% ${l}%)`
export function ColorMap({
  items,
  change,
  resample,
}: {
  items: Cluster[]
  change: (colors: Cluster[], key?: string) => void
  resample: () => void
}) {
  const [selected, select] = useState(0),
    [axis, setAxis] = useState<1 | 2>(1)
  const drag = useRef<{ index: number; x: number; y: number; start: Triple; token: string } | null>(null)
  const active = Math.min(selected, items.length - 1)
  const current = items[active]
  if (!current)
    return (
      <button className="chip" onClick={resample}>
        Analyze colors
      </button>
    )
  const total = items.reduce((s, c) => s + c.count, 0)
  const apply = (index: number, delta: Triple, key = '') =>
    change(
      items.map((c, i) => (index === i ? { ...c, delta } : c)),
      key,
    )
  function move(e: PointerEvent<HTMLDivElement>) {
    const state = drag.current
    if (!state || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const rect = e.currentTarget.getBoundingClientRect(),
      src = hsl(items[state.index].rgb)
    const delta = state.start.slice() as Triple
    const h = clamp(((src[0] + delta[0] + 360) % 360) + (360 * (e.clientX - state.x)) / rect.width, 359.99)
    delta[0] = ((h - src[0] + 540) % 360) - 180
    delta[axis] = Math.round(
      clamp(src[axis] + delta[axis] - (100 * (e.clientY - state.y)) / rect.height) - src[axis],
    )
    apply(state.index, delta, state.token)
  }
  const value = target(current)
  return (
    <>
      <div className="line">
        <div className="modes">
          <button aria-pressed={axis === 1} onClick={() => setAxis(1)}>
            Saturation
          </button>
          <button aria-pressed={axis === 2} onClick={() => setAxis(2)}>
            Lightness
          </button>
        </div>
        <button
          className="icon small"
          aria-label="Resample colors and clear map changes"
          title="Resample colors and clear map changes"
          onClick={() => {
            select(0)
            resample()
          }}
        >
          <RefreshCw size={14} />
        </button>
      </div>
      <div className="chart-pad">
        <div
          className="color-map"
          aria-label="Color clusters by hue and vertical axis"
          onPointerMove={move}
          onLostPointerCapture={() => {
            drag.current = null
          }}
        >
          {items.map((c, i) => {
            const t = target(c),
              d = 12 + Math.sqrt(c.count / total) * 26
            return (
              <button
                key={i}
                aria-label={'Cluster ' + (i + 1)}
                aria-pressed={active === i}
                className="cluster"
                style={{
                  left: t[0] / 3.6 + '%',
                  top: 100 - t[axis] + '%',
                  background: paint(t),
                  width: d,
                  height: d,
                }}
                onClick={() => select(i)}
                onPointerDown={(e) => {
                  select(i)
                  e.currentTarget.parentElement!.setPointerCapture(e.pointerId)
                  drag.current = {
                    index: i,
                    x: e.clientX,
                    y: e.clientY,
                    start: c.delta,
                    token: 'drag' + e.timeStamp,
                  }
                }}
              />
            )
          })}
        </div>
      </div>
      <div className="cluster-row">
        {items.map((c, i) => (
          <button
            key={i}
            style={{ background: paint(target(c)) }}
            onClick={() => select(i)}
            aria-pressed={i === active}
            aria-label={'Select cluster ' + (i + 1)}
          />
        ))}
      </div>
      <div className="line cluster-stat">
        <span>{Math.round((current.count / total) * 100)}% of sampled pixels</span>
        <button className="chip" onClick={() => apply(active, [0, 0, 0])}>
          <RotateCcw size={12} />
          Reset color
        </button>
      </div>
      <div className="settings">
        {['Hue', 'Saturation', 'Lightness'].map((name, k) => (
          <Slider
            key={name}
            label={name}
            min={0}
            max={k ? 100 : 359}
            reset={Math.round(hsl(current.rgb)[k])}
            value={Math.min(k ? 100 : 359, Math.round(value[k]))}
            display={Math.round(value[k]) + (k ? '%' : '°')}
            change={(v) => {
              const delta = current.delta.slice() as Triple
              const shift = v - hsl(current.rgb)[k]
              delta[k] = k ? shift : ((shift + 540) % 360) - 180
              apply(active, delta, 'cluster' + active + name)
            }}
          />
        ))}
      </div>
    </>
  )
}

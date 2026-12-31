import { useRef, useState, type PointerEvent } from 'react'
import { RotateCcw } from 'lucide-react'
import { evaluate, type Pair } from './space'
import { clamp, place, identityCurve, recover, samples } from './curves'
import { Slider } from './controls'
import type { Layer } from './stack'

type Props = {
  points: Pair[]
  sample: number
  pick: (x: number) => void
  update: (p: Pair[], key?: string) => void
  label: string
  bins?: number[]
  tint?: string
  table?: number[]
}
const X = (x: number) => 12 + 256 * x
export function CurvePlot({ points, sample, pick, update, label, bins, tint = '#fff', table }: Props) {
  const floor = bins ? -1 : 0
  const Y = (y: number) => 12 + (156 * (1 - y)) / (1 - floor)
  const drag = useRef<{ points: Pair[]; index: number; offset: Pair; id: number; key: string } | null>(null)
  const selected = points.findIndex((p) => Math.abs(p[0] - sample) < 0.0049)
  const at = (x: number) => (table ? table[Math.round(x * 255)] / 255 : evaluate(points, x))
  function pointer(e: PointerEvent<SVGSVGElement>) {
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    const px = ((e.clientX - r.left) * 280) / r.width,
      py = ((e.clientY - r.top) * 180) / r.height
    const x = (px - 12) / 256,
      y = 1 - ((py - 12) / 156) * (1 - floor)
    if (e.type === 'pointerdown') {
      if (!e.isPrimary || e.button !== 0) return
      el.setPointerCapture(e.pointerId)
      let near = -1,
        best = e.pointerType === 'touch' ? 20 : 12
      points.forEach(([a, b], i) => {
        const distance = Math.hypot(((X(a) - px) * r.width) / 280, ((Y(b) - py) * r.height) / 180)
        if (distance < best) {
          best = distance
          near = i
        }
      })
      const offset: Pair = near >= 0 ? [points[near][0] - x, points[near][1] - y] : [0, 0]
      drag.current = { points, index: near, offset, id: e.pointerId, key: 'curve-' + e.timeStamp }
      if (near >= 0) {
        pick(points[near][0])
        return
      }
    }
    const d = drag.current
    if (!d || e.pointerId !== d.id || !el.hasPointerCapture(e.pointerId)) return
    const result = place(d.points, d.index, clamp(x + d.offset[0]), y + d.offset[1], floor)
    if (!result) return
    d.points = result.next
    d.index = result.index
    pick(result.z)
    update(result.next, d.key)
  }
  return (
    <svg
      className="node-curve"
      viewBox="0 0 280 180"
      aria-label={label}
      role="img"
      onPointerDown={pointer}
      onPointerMove={pointer}
      onLostPointerCapture={() => (drag.current = null)}
    >
      {bins?.map((h, i) => (
        <rect key={i} x={12 + i * 3.2} y={168 - h} width={3} height={h} fill="#ffffff26" />
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((n) => (
        <path key={n} d={'M' + X(n) + ' 12v156M12 ' + (12 + n * 156) + 'h256'} stroke="#ffffff1c" />
      ))}
      <path d={bins ? 'M12 90h256' : 'M12 168L268 12'} stroke="#ffffff68" strokeDasharray="3 3" />
      <path d={'M' + X(sample) + ' 12v156'} stroke="#ffc083" strokeDasharray="3 3" />
      <path
        d={Array.from({ length: 256 }, (_, i) => (i ? 'L' : 'M') + X(i / 255) + ',' + Y(at(i / 255))).join(
          ' ',
        )}
        stroke={tint}
        strokeWidth={2.1}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      />
      {points.map(([x, y], i) => (
        <circle
          key={i}
          cx={X(x)}
          cy={Y(y)}
          r={i === selected ? 6 : 4.5}
          fill={i === selected ? '#ffc083' : tint}
        />
      ))}
      {selected < 0 && <circle cx={X(sample)} cy={Y(at(sample))} r={3.8} fill="#ffc083" />}
    </svg>
  )
}

export function ToneGraph({ l, set }: { l: Layer; set: (p: Partial<Layer>, key?: string) => void }) {
  const [sample, pick] = useState(0.5)
  const curves = l.curves ?? Array.from({ length: 5 }, () => samples(identityCurve()))
  const rows = l.nodes ?? Array.from({ length: 5 }, () => null)
  const nodes = rows[l.mode] ?? recover(curves[l.mode])
  const selected = nodes.findIndex((p) => Math.abs(p[0] - sample) < 0.0049)
  const value =
    selected >= 0 ? Math.round(nodes[selected][1] * 255) : curves[l.mode][Math.round(255 * sample)]
  function update(next: Pair[], key = '') {
    set(
      {
        curves: curves.map((c, i) => (i === l.mode ? samples(next) : c)),
        nodes: rows.map((r, i) => (i === l.mode ? next : r)),
      },
      key,
    )
  }
  function adjust(x: number, y: number, key: string) {
    const result = place(nodes, selected, x, y, 0)
    if (result) {
      pick(result.z)
      update(result.next, key + l.mode)
    }
  }
  return (
    <>
      <div className="depth-graph">
        <CurvePlot
          label="Tone curve"
          points={nodes}
          sample={sample}
          pick={pick}
          update={update}
          table={rows[l.mode] ? undefined : curves[l.mode]}
          tint={['white', '#ff9484', '#86e9a1', '#8cbfff', '#eee'][l.mode]}
        />
        <div className="line">
          <small>Shadows</small>
          <small>
            {Math.round(sample * 255)} → {value}
          </small>
          <small>Highlights</small>
        </div>
      </div>
      <Slider
        label="Input"
        min={0}
        max={255}
        value={Math.round(sample * 255)}
        reset={128}
        change={(x) => pick(x / 255)}
      />
      <Slider
        label="Output"
        min={0}
        max={255}
        value={value}
        reset={Math.round(sample * 255)}
        change={(v) => adjust(sample, v / 255, 'output')}
      />
      <div className="modes">
        <button
          disabled={selected <= 0 || selected === nodes.length - 1}
          onClick={() => update(nodes.filter((_, i) => i !== selected))}
        >
          Remove point
        </button>
        <button onClick={() => update(identityCurve())}>
          <RotateCcw />
          Reset channel
        </button>
      </div>
      {selected < 0 && nodes.length >= 16 && (
        <p>Select a point to move or remove it. This channel has 16 points.</p>
      )}
    </>
  )
}

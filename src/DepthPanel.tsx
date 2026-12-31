import { CurvePlot } from './CurvePlot'
import { place, clamp as bound } from './curves'
import { useMemo, useState } from 'react'
import { Box, RotateCcw, ScanLine, Sun, Move3D, ChartSpline } from 'lucide-react'
import type { Depth } from './grade'
import { Slider, Options, ColorControl } from './controls'
import {
  bent,
  channels,
  emptySpace,
  evaluate,
  flat,
  isolatePlane,
  lampDefaults,
  hexColor,
  viewDefaults,
  viewpoint,
  type Space,
  type Pair,
  type View,
  type Lamp,
} from './space'

export const spaces = ['Curves', 'Relight', 'Perspective'] as const
export type Mode = (typeof spaces)[number]
type Props = {
  depth: Depth
  space: Space
  mode: Mode
  switchMode: (mode: Mode) => void
  change: (space: Space, key?: string) => void
  sample: number
  pick: (z: number) => void
  map: boolean
  toggleMap: () => void
  stock: number
  strength: number
  grain: number
  launchFlito: () => void
  busy: boolean
}
const fmt = (n: number) => (n > 0 ? '+' : '') + Number(n.toFixed(2))
function DepthGraph({ space, change, sample, pick, depth, stock, strength, grain }: Props) {
  const [channel, setChannel] = useState(0)
  const c = space.curves[channel]
  const bins = useMemo(() => {
    const bins = new Float32Array(80)
    for (const v of depth.map) bins[Math.min(79, Math.floor(v * 80))]++
    const peak = Math.max(1, ...bins)
    return Array.from(bins, (n) => Math.sqrt(n / peak) * 146)
  }, [depth])
  const selected = c.findIndex(([x]) => Math.abs(sample - x) < 0.0049)
  const value = evaluate(c, sample)
  const base = channel === 5 ? strength : channel === 6 ? grain : undefined
  const amount = base !== undefined && base > 65 ? -0.35 : 0.35
  const unit = channel === 0 ? 3 : 100
  const label = (y: number) => fmt(y * unit) + (channel === 0 ? ' EV' : '%')
  const update = (next: Pair[], key = '') =>
    change({ ...space, curves: space.curves.map((r, i) => (i === channel ? next : r)) }, key)
  function put(x: number, y: number, i: number, key: string) {
    const result = place(c, i, x, y, -1)
    if (result) {
      pick(result.z)
      update(result.next, key)
    }
  }
  return (
    <>
      <Options
        label="Depth curve channel"
        items={channels.map(
          (n, i) =>
            (n === 'Film strength'
              ? 'Film'
              : n === 'Temperature'
                ? 'Warmth'
                : n === 'Sharpness'
                  ? 'Detail'
                  : n) + (bent(space.curves[i]) ? ' •' : ''),
        )}
        selected={channel}
        choose={setChannel}
      />
      <div className="depth-graph">
        <CurvePlot
          key={channel}
          label={channels[channel] + ' by depth'}
          points={c}
          bins={bins}
          sample={sample}
          pick={pick}
          update={update}
        />
        <div className="line">
          <small>Far</small>
          <small>Depth {Math.round(sample * 100)}%</small>
          <small>Near</small>
        </div>
      </div>
      <p>Tap the photo to sample depth. Drag the curve to add or move a point.</p>
      <div className="settings">
        <Slider
          label="Sample depth"
          value={Math.round(sample * 1000) / 10}
          step={0.1}
          display={Math.round(sample * 100) + '%'}
          change={(x) => pick(x / 100)}
          reset={50}
        />
        <Slider
          label={channels[channel]}
          value={Math.round(value * 100)}
          min={-100}
          max={100}
          display={label(value)}
          change={(y) => put(sample, y / 100, selected, 'curveAmount' + channel)}
        />
      </div>
      {channel === 5 && !stock ? (
        <p>Select a film stock to see this curve.</p>
      ) : (
        base !== undefined && (
          <p>
            At this depth · {Math.round(bound(base + value * 100, 0, 100))}% from a base of {base}%
          </p>
        )
      )}
      <div className="modes">
        <button
          disabled={selected <= 0 || selected === c.length - 1}
          onClick={() => update(c.filter((_, i) => i !== selected))}
        >
          Remove point
        </button>
        <button onClick={() => update(flat())}>Reset channel</button>
        <button
          disabled={!space.curves.some(bent)}
          onClick={() => change({ ...space, curves: emptySpace.curves })}
        >
          Reset all curves
        </button>
      </div>
      {selected < 0 && c.length >= 16 && <p>16 points used. Select a point to move or remove it.</p>}
      <div className="depth-presets">
        <small>Curve presets</small>
        <div className="modes">
          {(
            [
              [
                amount > 0 ? 'Lift near' : 'Ease near',
                [
                  [0, 0],
                  [0.42, 0],
                  [1, amount],
                ],
              ],
              [
                base !== undefined && base < 35 ? 'Lift far' : 'Fade far',
                [
                  [0, base !== undefined && base < 35 ? 0.35 : -0.5],
                  [0.6, 0],
                  [1, 0],
                ],
              ],
              ['Isolate plane', isolatePlane(sample, amount)],
            ] as [string, Pair[]][]
          ).map(([name, points]) => (
            <button key={name} onClick={() => update(points)}>
              {name}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
function Relight({ space, change }: Props) {
  const l = space.lamp
  const set = (patch: Partial<Lamp>, key = '') =>
    change({ ...space, lamp: { ...l, power: l.power || 70, ...patch } }, key)
  const slider = (key: keyof Lamp, label: string, min = 0, max = 100, step = 1, suffix = '%') => (
    <Slider
      label={label}
      value={l[key]}
      min={min}
      max={max}
      step={step}
      display={l[key] + suffix}
      reset={lampDefaults[key]}
      change={(n) => set({ [key]: n }, 'lamp' + key)}
    />
  )
  return (
    <>
      <div className="modes">
        <button onClick={() => set({ ...lampDefaults, power: 72, x: 12, y: 10, kelvin: 4500, ambient: -22 })}>
          Window
        </button>
        <button
          onClick={() =>
            set({ ...lampDefaults, power: 90, x: 50, y: 45, height: 15, falloff: 95, soft: 10, ambient: -36 })
          }
        >
          Flash
        </button>
        <button
          onClick={() =>
            set({
              ...lampDefaults,
              power: 105,
              x: 113,
              y: 14,
              kelvin: 3000,
              ambient: -15,
              rim: 94,
              falloff: 22,
            })
          }
        >
          Golden rim
        </button>
      </div>
      <div className="gel">
        <ColorControl
          label="Light color"
          value={hexColor(l.gel)}
          change={(v) => set({ gel: parseInt(v.slice(1), 16) }, 'gel')}
        />
        <div className="gel-row">
          {Object.entries({
            White: 0xffffff,
            Amber: 0xffa857,
            Coral: 0xff695e,
            Rose: 0xff80b8,
            Violet: 0xb599ff,
            Blue: 0x68acff,
            Cyan: 0x59e4ff,
            Mint: 0x65ffb1,
          }).map(([label, gel]) => (
            <button
              key={label}
              title={label}
              aria-label={label + ' light'}
              aria-pressed={l.gel === gel}
              style={{ background: hexColor(gel) }}
              onClick={() => set({ gel })}
            >
              {l.gel === gel ? '✓' : ''}
            </button>
          ))}
        </div>
      </div>
      <p>Drag on the photo to position the light. Use the sliders to move it outside the frame.</p>
      <div className="settings">
        {slider('power', 'Intensity', 0, 200)}
        {slider('x', 'Horizontal', -50, 150)}
        {slider('y', 'Vertical', -50, 150)}
        {slider('height', 'Distance', 5)}
        {slider('kelvin', 'Temperature', 2000, 10000, 100, ' K')}
        {slider('beam', 'Spot focus')}
        {slider('soft', 'Softness')}
        {slider('gloss', 'Highlights')}
        {slider('falloff', 'Falloff')}
        {slider('shadow', 'Shadows')}
        {slider('ambient', 'Ambient', -100)}
        {slider('rim', 'Rim light')}
      </div>
    </>
  )
}
function Perspective({ space, change, depth, sample, launchFlito, busy }: Props) {
  const v = space.view
  const set = (patch: Partial<View>, key = '') => change({ ...space, view: { ...v, ...patch } }, key)
  const slider = (key: keyof View, label: string, min = -100, max = 100, unit = '%', step = 1) => (
    <Slider
      label={label}
      min={min}
      max={max}
      step={step}
      value={v[key]}
      display={v[key] + unit}
      reset={viewDefaults[key]}
      change={(n) => set({ [key]: n }, 'view' + key)}
    />
  )
  const zoom = viewpoint(v, depth.width, depth.height).zoom
  return (
    <>
      <button className="glass pill" disabled={busy} onClick={launchFlito}>
        <Box /> FLiTo · 3D object
      </button>
      <small>Whole photo · Depth Pro 2</small>
      <p>Drag the photo to move the camera. Tap a subject to lock its depth. Edges crop automatically.</p>
      <div className="settings">
        {slider('pivot', 'Anchor depth', 0)}
        {slider('x', 'Move right')}
        {slider('y', 'Move down')}
        {slider('dolly', 'Dolly')}
        {slider('yaw', 'Yaw', -18, 18, '°', 0.1)}
        {slider('pitch', 'Pitch', -18, 18, '°', 0.1)}
        {slider('roll', 'Roll', -15, 15, '°', 0.1)}
        {slider('zoom', 'Zoom', 100, 180)}
      </div>
      <div className="line">
        <small>Effective zoom · {zoom.toFixed(2)}×</small>
        <button className="chip" onClick={() => set({ pivot: Math.round(sample * 100) })}>
          Use curve sample
        </button>
      </div>
      <p>Small moves work best. A single photo cannot show hidden surfaces.</p>
    </>
  )
}
export function DepthPanel(props: Props) {
  const { space, mode, switchMode, change, map, toggleMap } = props
  const Icon = mode === 'Curves' ? ChartSpline : mode === 'Relight' ? Sun : Move3D
  return (
    <section className="depth-studio">
      <div className="choices">
        {spaces.map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => switchMode(m)}>
            {m}
          </button>
        ))}
      </div>
      <div className="line">
        <h2>
          <Icon />
          {mode === 'Curves' ? 'Depth curves' : mode}
        </h2>
        <button className={'chip' + (map ? ' active' : '')} aria-pressed={map} onClick={toggleMap}>
          <ScanLine />
          Map
        </button>
        {mode !== 'Curves' && (
          <button
            className="icon small"
            title={'Reset ' + mode}
            aria-label={'Reset ' + mode}
            onClick={() =>
              change(mode === 'Relight' ? { ...space, lamp: lampDefaults } : { ...space, view: viewDefaults })
            }
          >
            <RotateCcw />
          </button>
        )}
      </div>
      {mode === 'Curves' ? (
        <DepthGraph {...props} />
      ) : mode === 'Relight' ? (
        <Relight {...props} />
      ) : (
        <Perspective {...props} />
      )}
    </section>
  )
}

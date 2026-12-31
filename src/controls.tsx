import { useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { ChevronDown, RotateCcw, type LucideIcon } from 'lucide-react'
export function Section({
  title,
  icon: Icon,
  reset,
  children,
  extra,
}: {
  title: string
  icon: LucideIcon
  reset?: () => void
  children: ReactNode
  extra?: ReactNode
}) {
  const [open, set] = useState(true)
  return (
    <section>
      <div className="section-head">
        <button className="heading" aria-expanded={open} onClick={() => set(!open)}>
          <Icon size={17} />
          {title}
          <ChevronDown size={14} className={open ? '' : 'closed'} />
        </button>
        {extra}
        {reset && (
          <button
            title={'Reset ' + title}
            aria-label={'Reset ' + title}
            className="icon small"
            onClick={reset}
          >
            <RotateCcw size={14} />
          </button>
        )}
      </div>
      {open && <div className="settings">{children}</div>}
    </section>
  )
}
type Props = {
  value: number
  change: (n: number) => void
  min?: number
  max?: number
  step?: number
  label: string
  display?: string
  reset?: number
  gradient?: string
}
export function Slider({
  value,
  change,
  min = 0,
  max = 100,
  step = 1,
  label,
  display,
  reset = 0,
  gradient,
}: Props) {
  const offset = useRef(0)
  const span = Math.max(max - min, Number.EPSILON)
  const bounded = (v: number) => Math.max(min, Math.min(max, v))
  const percent = (100 * (bounded(value) - min)) / span
  const zero = (100 * (bounded(0) - min)) / span
  const background =
    gradient ||
    `linear-gradient(90deg,var(--track) ${Math.min(zero, percent)}%,var(--accent) ${Math.min(zero, percent)}% ${Math.max(zero, percent)}%,var(--track) ${Math.max(zero, percent)}%)`
  function adjust(v: number) {
    const n = bounded(Number((min + Math.round((v - min) / step) * step).toFixed(5)))
    if (n !== value) change(n)
  }
  function slide(e: PointerEvent<HTMLDivElement>) {
    if (e.currentTarget.closest('fieldset:disabled')) return
    const rect = e.currentTarget.firstElementChild!.getBoundingClientRect()
    if (!rect.width) return
    if (e.type === 'pointerdown') {
      if (e.button !== 0 || !e.isPrimary) return
      e.currentTarget.setPointerCapture(e.pointerId)
      const distance = e.clientX - rect.left - (percent / 100) * rect.width
      offset.current = Math.abs(distance) <= 7 ? distance : 0
      if (offset.current) return
    }
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    adjust(min + ((e.clientX - rect.left - offset.current) / rect.width) * span)
  }
  return (
    <div
      className="slider"
      onDoubleClick={(e) => {
        if (!e.currentTarget.closest('fieldset:disabled')) adjust(reset)
      }}
    >
      <span>{label}</span>
      <output>{display ?? value}</output>
      <div
        role="slider"
        tabIndex={0}
        className="slider-track"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={display}
        onPointerDown={slide}
        onPointerMove={slide}
        onKeyDown={(e) => {
          if (e.currentTarget.closest('fieldset:disabled')) return
          const delta = step * (e.shiftKey ? 10 : 1)
          const keys: Record<string, number> = {
            ArrowLeft: value - delta,
            ArrowDown: value - delta,
            ArrowRight: value + delta,
            ArrowUp: value + delta,
            Home: min,
            End: max,
            PageUp: value + step * 10,
            PageDown: value - step * 10,
          }
          if (Object.hasOwn(keys, e.key)) {
            e.preventDefault()
            adjust(keys[e.key])
          }
        }}
      >
        <i style={{ background }}>
          <b style={{ left: percent + '%' }} />
        </i>
      </div>
    </div>
  )
}
export function ColorControl({
  label,
  value,
  change,
}: {
  label: string
  value: string
  change: (v: string) => void
}) {
  const [open, toggle] = useState(false)
  const rgb = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) || 0)
  const replace = (k: number, n: number) =>
    '#' + rgb.map((v, i) => (i === k ? n : v).toString(16).padStart(2, '0')).join('')
  return (
    <div className="color-control">
      <button className="line" aria-expanded={open} onClick={() => toggle(!open)}>
        <span>{label}</span>
        <small>{value.toUpperCase()}</small>
        <i style={{ background: value }} />
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="settings">
          {['Red', 'Green', 'Blue'].map((name, i) => (
            <Slider
              key={name}
              label={name}
              value={rgb[i]}
              max={255}
              reset={255}
              gradient={'linear-gradient(90deg,' + replace(i, 0) + ',' + replace(i, 255) + ')'}
              change={(n) => change(replace(i, n))}
            />
          ))}
        </div>
      )}
    </div>
  )
}
export function Options({
  label,
  items,
  selected,
  choose,
}: {
  label: string
  items: readonly string[]
  selected: number
  choose: (i: number) => void
}) {
  return (
    <div role="group" aria-label={label} className="option-grid">
      {items.map((name, i) => (
        <button key={i} aria-pressed={i === selected} onClick={() => choose(i)}>
          {name}
        </button>
      ))}
    </div>
  )
}
export function histogram(image: HTMLCanvasElement, canvas: HTMLCanvasElement) {
  const t = canvas.getContext('2d', { willReadFrequently: true })!,
    w = canvas.width,
    h = canvas.height
  t.drawImage(image, 0, 0, w, h)
  const pixels = t.getImageData(0, 0, w, h).data
  const bins = [new Float32Array(256), new Float32Array(256), new Float32Array(256)]
  for (let i = 0; i < pixels.length; i += 4) for (let c = 0; c < 3; c++) bins[c][pixels[i + c]]++
  t.clearRect(0, 0, w, h)
  t.save()
  t.strokeStyle = '#343436'
  t.lineWidth = 1
  for (let i = 1; i < 4; i++) {
    t.beginPath()
    t.moveTo((w * i) / 4, 0)
    t.lineTo((w * i) / 4, h)
    t.stroke()
    t.beginPath()
    t.moveTo(0, (h * i) / 4)
    t.lineTo(w, (h * i) / 4)
    t.stroke()
  }
  t.globalCompositeOperation = 'screen'
  const peak = Math.max(...bins.flatMap((x) => [...x.slice(4, -4)]))
  bins.forEach((arr, k) => {
    const color = ['#ff5039', '#36d78b', '#518dff'][k]
    t.fillStyle = color + '77'
    t.strokeStyle = color + 'ed'
    t.lineWidth = 1.6
    t.beginPath()
    t.moveTo(0, h)
    arr.forEach((v, i) => {
      const smoothed = (2 * v + (arr[i - 1] ?? v) + (arr[i + 1] ?? v)) / 4
      t.lineTo((w * i) / 255, h - h * 0.99 * Math.pow(smoothed / Math.max(peak, 1), 0.62))
    })
    t.lineTo(w, h)
    t.fill()
    t.stroke()
  })
  t.restore()
}

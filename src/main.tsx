import { Enhance, EnhanceList } from './Enhance'
import type { Task } from './vision'
import { Flito } from './Flito'
import { DepthPanel, type Mode } from './DepthPanel'
import { emptySpace, usesSpace, moved, sampleDepth, viewpoint, type Space, type Pair } from './space'
import { sampleLimit, type ColorSample } from './color'
import { skinFor, type Skin } from './skin'
import { denoise } from './denoise'
import { ColorMap } from './ColorMap'
import { cluster, type Cluster } from './palette'
import { layer } from './stack'
import { Live } from './Live'
import { portable, readLook, download, gallery } from './looks'
import { detectFace } from './face'
import { useRef, useEffect, useState, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Ellipsis,
  PanelRightClose,
  PanelRightOpen,
  ChartScatter,
  ShieldCheck,
  WandSparkles,
  Aperture,
  Camera,
  ChevronLeft,
  ChevronRight,
  Check,
  Download,
  Film,
  Focus,
  FolderOpen,
  History,
  ImagePlus,
  Layers,
  Maximize,
  Minimize,
  Palette,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Undo2,
  X,
  Columns2,
  Wind,
  LoaderCircle,
  Grid2x2,
  ChevronDown,
} from 'lucide-react'
import { Section, Slider, histogram, Options } from './controls'
import { formats, loadPhoto, depthFor, segment, size, type Photo } from './image'
import { Renderer } from './render'
import {
  initial,
  neutral,
  stocks,
  apertures,
  lengths,
  shutters,
  sensitivities,
  focalPlane,
  transfer,
  type Control,
  type Params,
  type Analysis,
  type Depth,
  type Recipe,
} from './grade'
import './style.css'

import { Toolbox, RawPanel, balance, type PaintOptions } from './Toolbox'
import { paint as drawMask } from './post'
import { tools, project, pipelineSize, unproject, type Size, type Layer, type Stroke } from './stack'
import type { RawOptions } from './raw'
const defaultPaint = { size: 5, show: false, erase: false, masking: false }
const tabs = [
  ['Tap to focus', Focus],
  ['Adjust', SlidersHorizontal],
  ['Color match', Palette],
  ['Tools', Grid2x2],
  ['Depth', Layers],
  ['Color map', ChartScatter],
  ['Camera', Camera],
  ['Enhance', WandSparkles],
] as const

type Match = {
  photo: Photo
  source: Analysis
  reference: Analysis
  pca: boolean
  recipe: Recipe
  neural: boolean
}
type Edit = { p: Params; match?: Match; layers: Layer[]; photo?: Photo }
const defaults: Edit = { p: initial, layers: [] }
let renderer: Renderer
const extraTabs = [7, 1, 6, 3]
const depthStages = ['Loading Depth Pro 2', 'Preparing the model', 'Mapping the scene', 'Refining edges']

// The inline shell covers module loading, film profiles and the first canvas draw.
function revealEditor() {
  const shell = document.getElementById('startup')
  if (!shell || shell.inert) return
  shell.inert = true
  const root = document.getElementById('root')!
  const intro = document.getElementById('intro')!
  const finish = () => {
    intro.hidden = true
    shell.remove()
    root.inert = false
  }
  if (!shell.animate || !intro.getAnimations) {
    finish()
    return
  }
  // The transparent pupil reveals the rendered photo as soon as it is ready.
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200
  const fade = shell.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: 'forwards' })
  Promise.allSettled([fade.finished, ...intro.getAnimations().map((a) => a.finished)]).then(finish)
}

function replayAperture() {
  const intro = document.getElementById('intro')
  if (!intro || !intro.hidden || !intro.getAnimations) return
  intro.hidden = false
  const animations = intro.getAnimations()
  Promise.allSettled(animations.map((a) => a.finished)).then(() => {
    intro.hidden = true
  })
}

function Studio() {
  const [enhance, setEnhance] = useState<Task | null>(null)
  const [flito, setFlito] = useState(false)
  const [live, setLive] = useState(false),
    [managing, manage] = useState(false)
  const recipeFile = useRef<HTMLInputElement>(null),
    batchFiles = useRef<HTMLInputElement>(null)
  const [index, selectLayer] = useState(-1),
    [paint, setPaint] = useState<PaintOptions>(defaultPaint)
  const [collapsed, collapse] = useState(true),
    [working, setWorking] = useState('')
  const stroke = useRef<Stroke | null>(null)
  function choose(i: number) {
    selectLayer(i)
    setPaint(defaultPaint)
    setCompare(false)
    setMap(false)
  }

  const [history, setHistory] = useState({ items: [defaults] as Edit[], index: 0 })
  const { p, match, layers, photo } = history.items[history.index]
  const last = useRef({ key: '', time: 0 })
  const [depth, setDepth] = useState<Depth | null>()
  const [depthStage, setDepthStage] = useState(0)
  const [depthRetry, retryDepth] = useState(0)
  const [tab, setTab] = useState(0),
    [full, setFull] = useState(false),
    [map, setMap] = useState(false)
  const [compare, setCompare] = useState(false),
    [split, setSplit] = useState(50)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false)
  const [type, setType] = useState('jpeg')
  const [limit, setLimit] = useState(4096)
  const original = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null),
    preview = useRef<HTMLCanvasElement>(null),
    graph = useRef<HTMLCanvasElement>(null)
  const upload = useRef<HTMLInputElement>(null),
    reference = useRef<HTMLInputElement>(null),
    roll = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null),
    serial = useRef(0)
  const [dimensions, setDimensions] = useState([0, 0])
  const img = photo?.img
  const [sidebar, setSidebar] = useState(true)
  const [sigma, setSigma] = useState(15)
  const [cleaning, setCleaning] = useState<AbortController | null>(null)
  const [skinResult, setSkin] = useState<{ img: HTMLImageElement; mask: Skin | null }>()
  const skin = skinResult?.img === img ? skinResult?.mask : undefined
  const needSkin = !!p.skin && !!(p.stock || match)
  const [depthMode, setDepthMode] = useState<Mode>('Curves')
  const [sample, pickDepth] = useState(0.5)
  const space = p.space ?? emptySpace
  const needsDepth = !!p.bokeh || usesSpace(p.space) || layers.some((l) => l.smart)
  const view =
    depth && img && moved(space.view) ? viewpoint(space.view, img.naturalWidth, img.naturalHeight) : undefined
  const viewDrag = useRef<{ x: number; y: number; start: Pair; moved: boolean } | null>(null)
  const depthHint =
    depthMode === 'Curves'
      ? 'Tap to sample depth'
      : depthMode === 'Relight'
        ? 'Drag to place light'
        : 'Drag to move camera'
  function changeSpace(space: Space, key = '') {
    setMap(false)
    edit({ space }, match, key)
  }
  const [draftColors, setDraftColors] = useState<Cluster[]>([])
  const mapIndex = layers.findIndex((l) => l.name === 'Color map')
  const mapped = layers[mapIndex]
  const secondary = extraTabs.includes(tab)
  const active = tab === 3 ? layers[index] : undefined
  const inputSize: Size = img ? size(img, 4096) : [1, 1]
  const shape = pipelineSize(inputSize, layers, 4096)
  function position(x: number, y: number) {
    const pair: Pair = view && depth ? view.project(x, y, sampleDepth(depth, x, y)) : [x, y]
    return project(inputSize, layers, ...pair)
  }
  const focused = position(p.focusX / 100, p.focusY / 100)
  const lightPoint = position(space.lamp.x / 100, space.lamp.y / 100)
  const highlight =
    tab === 4 && map
      ? depthMode === 'Curves'
        ? sample
        : depthMode === 'Perspective'
          ? space.view.pivot / 100
          : undefined
      : undefined
  const saveSize = pipelineSize(inputSize, layers, limit)
  const viewLayers = map ? layers.filter((l) => tools[l.name].geometry) : layers
  const previewBounds = img ? Math.max(720, Math.min(1640, Math.max(...dimensions) * devicePixelRatio)) : 720
  function output(max: number, showMap = false, stack = layers, selection?: Layer) {
    if (!img) throw Error('No photo')
    const [w, h] = size(img, max)
    return renderer.render(
      img,
      p,
      w,
      h,
      depth ?? undefined,
      match?.source,
      match?.recipe,
      showMap,
      showMap ? viewLayers : stack,
      selection,
      skin ?? undefined,
      showMap ? highlight : undefined,
    )
  }
  function analyzeColors(end: number) {
    const input = output(208, false, layers.slice(0, end))
    const canvas = document.createElement('canvas')
    canvas.width = input.width
    canvas.height = input.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(input, 0, 0)
    return cluster(ctx.getImageData(0, 0, canvas.width, canvas.height))
  }
  function changeColors(palette: Cluster[], key = '') {
    const stack = mapped
      ? layers.map((item, i) => (i === mapIndex ? { ...item, palette, hidden: false } : item))
      : [...layers, { ...layer('Color map'), palette }]
    edit({}, match, key, stack)
  }
  useEffect(() => {
    if (tab !== 5 || !img || mapped || live) return
    const id = requestAnimationFrame(() => setDraftColors(analyzeColors(layers.length)))
    return () => cancelAnimationFrame(id)
  }, [tab, img, mapped, p, depth, skin, match, layers, live])
  function renderCandidate(patch: Partial<Params>) {
    const [w, h] = size(img!, 720)
    const src = renderer.render(
      img!,
      { ...p, ...patch },
      w,
      h,
      depth ?? undefined,
      match?.source,
      match?.recipe,
      false,
      layers,
      undefined,
      skin ?? undefined,
    )
    const c = document.createElement('canvas')
    c.width = src.width
    c.height = src.height
    c.getContext('2d')!.drawImage(src, 0, 0)
    return c
  }
  async function applyEnhanced(file: File) {
    if (!photo) return
    const { img } = await loadPhoto(file)
    const next: Photo = {
      ...photo,
      img,
      original: photo.original ?? photo,
      sigma: undefined,
      denoiseSource: undefined,
    }
    let updated = match
    if (match) {
      const source = await segment(img)
      updated = {
        ...match,
        source,
        recipe: transfer(source, match.reference, match.pca),
        neural: source.neural && match.reference.neural,
      }
    }
    edit({}, updated, '', layers, next)
    setEnhance(null)
    choose(-1)
    setDepth(undefined)
    setLimit(4096)
  }
  async function cleanPhoto(noise: number) {
    if (!photo || busy) return
    const controller = new AbortController()
    const id = ++serial.current
    setCleaning(controller)
    setBusy(true)
    setWorking('Denoising…')
    try {
      const clean = await denoise(photo, noise, (n) => setWorking('Denoising ' + n + '%'), controller.signal)
      const source = match ? await segment(clean.img) : undefined
      if (id !== serial.current || controller.signal.aborted) return
      const next =
        match && source
          ? {
              ...match,
              source,
              recipe: transfer(source, match.reference, match.pca),
              neural: source.neural && match.reference.neural,
            }
          : match
      edit({}, next, '', layers, clean)
      setDepth(undefined)
      setMap(false)
    } catch (e) {
      if (!controller.signal.aborted) setError(String(e))
    } finally {
      setCleaning(null)
      if (id === serial.current) setBusy(false)
    }
  }
  function saveLook() {
    try {
      localStorage.setItem('iris-lab-look', portable(p, layers))
      setError(
        'Look saved on this device. Reference photos, LUTs, portraits and overlays stay with this image.',
      )
    } catch {
      setError('Could not store this look on your device.')
    }
  }
  function applyLook() {
    try {
      const text = localStorage.getItem('iris-lab-look') ?? localStorage.getItem('grainroom-look'),
        saved = text && readLook(text)
      if (!saved) {
        setError('Save a look before applying one.')
        return
      }
      edit({ space: undefined, ...saved.p }, null, '', saved.layers)
      choose(-1)
    } catch {
      setError('Unable to read this look.')
    }
  }

  function edit(
    patch: Partial<Params>,
    ref: Match | null | undefined = match,
    key = '',
    stack?: Layer[],
    developed?: Photo,
  ) {
    const now = performance.now(),
      merge = !!key && last.current.key === key && now - last.current.time < 430
    last.current = { key, time: now }
    setHistory((old) => {
      const items = old.items.slice(0, old.index + (merge && old.index > 0 ? 0 : 1)).slice(-45)
      items.push({
        p: { ...old.items[old.index].p, ...patch },
        match: ref ?? undefined,
        layers: stack ?? old.items[old.index].layers,
        photo: developed ?? old.items[old.index].photo,
      })
      return { items, index: items.length - 1 }
    })
  }
  function move(by: number) {
    last.current.key = ''
    setHistory((h) => ({ ...h, index: Math.max(0, Math.min(h.items.length - 1, h.index + by)) }))
  }
  function reset(...keys: Control[]) {
    return () => edit(Object.fromEntries(keys.map((k) => [k, initial[k]])))
  }
  async function open(file: File | string, asRef = false, raw?: RawOptions, captured?: number) {
    if (cleaning || (asRef && !img)) return
    const id = ++serial.current
    setBusy(true)
    setWorking(
      asRef ? 'Matching scenes…' : typeof file === 'string' ? 'Opening studio…' : 'Developing photo…',
    )
    setError('')
    try {
      if (!renderer.data) await renderer.load()
      const next = await loadPhoto(file, asRef ? 'Blue hour.png' : 'Pacific Coast.png', raw)
      if (id !== serial.current) return
      if (asRef) {
        const a = await segment(img!),
          b = await segment(next.img)
        if (id !== serial.current) return
        const neural = a.neural && b.neural
        const pca = match?.pca ?? true
        edit(
          { match: 85, tone: 70, regions: 80 },
          { photo: next, source: a, reference: b, pca, recipe: transfer(a, b, pca), neural },
        )
      } else {
        if (raw) {
          let updated = match
          if (match) {
            const a = await segment(next.img),
              b = match.reference
            if (id !== serial.current) return
            updated = {
              ...match,
              source: a,
              reference: b,
              recipe: transfer(a, b, match.pca),
              neural: a.neural && b.neural,
            }
          }
          edit({}, updated, '', layers, next)
          setDepth(undefined)
          setMap(false)
          setCompare(false)
          return
        }
        choose(-1)
        setHistory({
          items: [
            { ...defaults, p: captured === undefined ? initial : { ...p, stock: captured }, photo: next },
          ],
          index: 0,
        })
        last.current.key = ''
        setMap(false)
        setCompare(false)
        setDepth(undefined)
        setLimit(4096)
        setDraftColors([])
        setDepthMode('Curves')
        pickDepth(0.5)
        setTab(0)
        setSidebar(true)
        setFull(false)
      }
    } catch (e) {
      if (id === serial.current) {
        setError(e instanceof Error ? e.message : 'Unable to process this photo.')
        revealEditor()
      }
    } finally {
      if (id === serial.current) setBusy(false)
    }
  }
  useEffect(() => {
    open(import.meta.env.BASE_URL + 'coast.png')
  }, [])
  useEffect(() => {
    if (!img) return
    const element = stage.current!
    const update = () => {
      const [w, h] = shape
      const factor = Math.min(element.clientWidth / w, element.clientHeight / h)
      setDimensions([Math.round(w * factor), Math.round(h * factor)])
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    update()
    return () => observer.disconnect()
  }, [img, shape[0], shape[1]])
  useEffect(() => {
    if (!img) return
    setDepth(undefined)
    setDepthStage(0)
    return depthFor(img, setDepth, setDepthStage)
  }, [img, depthRetry])
  useEffect(() => {
    if (!img) return
    let valid = true
    skinFor(img)
      .then((mask) => {
        if (valid) setSkin({ img, mask })
      })
      .catch((e) => {
        console.error(e)
        if (valid) {
          setSkin({ img, mask: null })
          setError('Skin detection unavailable. Turn off skin protection in Adjust to export without it.')
        }
      })
    return () => {
      valid = false
    }
  }, [img])
  useEffect(() => {
    if (!img) return
    const timer = window.setTimeout(() => {
      roll.current!.querySelectorAll('canvas').forEach((el, stock) => {
        const [w, h] = size(img, 248)
        el.width = w
        el.height = h
        el.getContext('2d')!.drawImage(
          renderer.render(
            img,
            { ...neutral, stock, skin: p.skin },
            w,
            h,
            undefined,
            undefined,
            undefined,
            false,
            [],
            undefined,
            skin ?? undefined,
          ),
          0,
          0,
        )
      })
    }, 120)
    return () => clearTimeout(timer)
  }, [img, skin, p.skin])
  useEffect(() => {
    if (!img || live || !compare || !original.current) return
    const target = original.current
    const [w, h] = size(img, previewBounds)
    const source = renderer.render(
      photo.original?.img ?? img,
      neutral,
      w,
      h,
      undefined,
      undefined,
      undefined,
      false,
      layers.filter((l) => tools[l.name].geometry),
    )
    target.width = source.width
    target.height = source.height
    target.getContext('2d')!.drawImage(source, 0, 0)
  }, [img, compare, previewBounds, layers, live])
  useEffect(() => {
    if (!img || live) return
    const id = requestAnimationFrame(() => {
      const el = preview.current!
      try {
        const selection =
          active?.name === 'Color select' && !paint.masking && paint.selection && !compare
            ? active
            : undefined
        const rendered = output(previewBounds, map, layers, selection)
        const w = rendered.width,
          h = rendered.height
        if (el.width !== w || el.height !== h) {
          el.width = w
          el.height = h
        }
        const ctx = el.getContext('2d')!
        ctx.drawImage(rendered, 0, 0)
        if (active && paint.show && (tools[active.name].brush || paint.masking)) {
          const mask = document.createElement('canvas')
          mask.width = w
          mask.height = h
          drawMask(mask, tools[active.name].brush ? active.strokes : (active.mask ?? []))
          const m = mask.getContext('2d')!
          m.globalCompositeOperation = active.inverted ? 'source-out' : 'source-in'
          m.fillStyle = '#ff431488'
          m.fillRect(0, 0, w, h)
          ctx.drawImage(mask, 0, 0)
        }
        if (graph.current) histogram(el, graph.current)
      } catch (e) {
        console.error(e)
        setError('Could not render this change. Undo it or try a smaller image.')
      } finally {
        revealEditor()
      }
    })
    return () => cancelAnimationFrame(id)
  }, [img, p, match, depth, dimensions, map, tab, layers, index, paint, live, compare, skin, highlight])
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      if (live || cleaning || flito || enhance) return
      if (
        dialog.current?.open ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLInputElement && e.target.type === 'text')
      )
        return
      if (e.key === 'Escape') {
        setFull(false)
        setCompare(false)
        setMap(false)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        move(e.shiftKey ? 1 : -1)
      }
      if (e.key.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey) {
        setCompare((x) => !x)
        setMap(false)
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [live, cleaning, flito, enhance])
  function pick(e: PointerEvent<HTMLDivElement>) {
    const el = e.currentTarget,
      rect = el.getBoundingClientRect()
    if (e.type === 'pointerdown') el.setPointerCapture(e.pointerId)
    if (!el.hasPointerCapture(e.pointerId)) return
    const clamp = (n: number) => Math.max(0, Math.min(100, n))
    const x = clamp((100 * (e.clientX - rect.left)) / rect.width),
      y = clamp((100 * (e.clientY - rect.top)) / rect.height)
    if (compare) setSplit(x)
    else if (tab === 4 && depth) {
      const [a, b] = unproject(inputSize, layers, x / 100, y / 100)
      const [u, v] = view ? view.source(a, b, depth) : [a, b]
      const z = sampleDepth(depth, u, v)
      if (depthMode === 'Curves') {
        pickDepth(z)
      } else if (depthMode === 'Relight') {
        changeSpace(
          {
            ...space,
            lamp: {
              ...space.lamp,
              x: Math.round(clamp(u * 100)),
              y: Math.round(clamp(v * 100)),
              power: space.lamp.power || 70,
            },
          },
          'moveLight',
        )
      } else if (e.type === 'pointerdown') {
        viewDrag.current = { x, y, start: [space.view.x, space.view.y], moved: false }
      } else if (viewDrag.current) {
        const start = viewDrag.current
        if (!start.moved && Math.hypot(x - start.x, y - start.y) < 0.6) return
        start.moved = true
        const shift = (v: number) => Math.max(-100, Math.min(100, Math.round(v)))
        changeSpace(
          {
            ...space,
            view: {
              ...space.view,
              x: shift(start.start[0] - 4 * (x - start.x)),
              y: shift(start.start[1] - 4 * (y - start.y)),
            },
          },
          'moveCamera',
        )
      }
    } else if (active) {
      const spec = tools[active.name]
      let update: Partial<Layer>
      const [u, v] = unproject(inputSize, layers.slice(index + 1), x / 100, y / 100)
      const ax = clamp(100 * u) / 100,
        ay = clamp(100 * v) / 100
      if (paint.masking || spec.brush) {
        const key = spec.brush ? 'strokes' : 'mask'
        let list = active[key] ?? []
        if (e.type === 'pointerdown' || !stroke.current) {
          last.current.key = ''
          stroke.current = { width: paint.size, erase: paint.erase, points: [ax, ay] }
        } else {
          stroke.current = { ...stroke.current, points: [...stroke.current.points, ax, ay] }
          list = list.slice(0, -1)
        }
        update = { [key]: [...list, stroke.current] }
      } else if (active.name === 'Color select') {
        if (e.type !== 'pointerdown' || saving || busy) return
        // Render only the input to this layer. The displayed image can be
        // recolored, masked or transformed by later layers.
        try {
          const source = output(previewBounds, false, layers.slice(0, index))
          const gl = renderer.gl
          const x0 = Math.min(source.width - 1, Math.floor(ax * source.width))
          const y0 = source.height - 1 - Math.min(source.height - 1, Math.floor(ay * source.height))
          const left = Math.max(0, x0 - 1),
            bottom = Math.max(0, y0 - 1)
          const w = Math.min(source.width, x0 + 2) - left,
            h = Math.min(source.height, y0 + 2) - bottom
          const pixels = new Uint8Array(w * h * 4)
          gl.readPixels(left, bottom, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          const median = (k: number) =>
            Array.from({ length: w * h }, (_, i) => pixels[i * 4 + k]).sort((a, b) => a - b)[
              Math.floor((w * h) / 2)
            ]
          const rgb: ColorSample['rgb'] = [median(0), median(1), median(2)]
          const samples = (active.samples ?? []).filter((s) => s.rgb.some((v, i) => v !== rgb[i]))
          if (samples.length >= sampleLimit) {
            setError('Remove a swatch before adding another color.')
            return
          }
          update = { samples: [...samples, { rgb, protect: !!paint.protect }], hidden: false }
        } catch {
          setError('Unable to sample this color. Try again after rendering finishes.')
          return
        }
      } else if (spec.position) {
        update = { x: ax, y: ay }
        if (active.name === 'White balance') {
          const c = preview.current!,
            ctx = c.getContext('2d')!
          const [red, green, blue] = ctx.getImageData(
            Math.min(c.width - 1, Math.floor((x * c.width) / 100)),
            Math.min(c.height - 1, Math.floor((y * c.height) / 100)),
            1,
            1,
          ).data
          const values = balance(red, green, blue)
          update.v = values.map((v, i) => Math.min(100, Math.max(-100, v + active.v[i])))
        }
      } else return
      edit(
        {},
        match,
        active.name === 'Color select' && !paint.masking ? '' : 'canvas' + index,
        layers.map((l, i) => (i === index ? { ...l, ...update } : l)),
      )
    } else {
      const [a, b] = unproject(inputSize, layers, x / 100, y / 100)
      const [u, v] = view && depth ? view.source(a, b, depth) : [a, b]
      edit({ focusX: clamp(100 * u), focusY: clamp(100 * v), plane: -1 }, match, 'pick')
    }
  }
  function finishPick() {
    const start = viewDrag.current
    viewDrag.current = null
    if (!start || start.moved || !depth || compare || tab !== 4 || depthMode !== 'Perspective') return
    const [a, b] = unproject(inputSize, layers, start.x / 100, start.y / 100)
    const [u, v] = view ? view.source(a, b, depth) : [a, b]
    const pivot = Math.round(sampleDepth(depth, u, v) * 100)
    edit({ space: { ...space, view: { ...space.view, pivot } } }, match, 'pivot')
  }
  async function batch(files: File[]) {
    if (!files.length) return
    setSaving(true)
    setBusy(true)
    const archive: Record<string, Uint8Array> = {},
      issues: string[] = []
    try {
      const { zipSync } = await import('fflate')
      for (const [i, file] of files.entries()) {
        setWorking('Processing ' + (i + 1) + ' of ' + files.length)
        try {
          const input = await loadPhoto(file, undefined, photo?.options)
          const { img } = photo?.sigma
            ? await denoise(input, photo.sigma, (n) =>
                setWorking('Denoising ' + (i + 1) + ' of ' + files.length + ' · ' + n + '%'),
              )
            : input
          const protectedSkin = needSkin ? await skinFor(img) : undefined
          const d = needsDepth ? await new Promise<Depth | null>((resolve) => depthFor(img, resolve)) : null
          if (!d && needsDepth) throw Error('Depth unavailable')
          const subject = match ? await segment(img) : undefined
          const reference = match?.reference
          const faces = layers.some((l) => l.face) ? await detectFace(img) : []
          const stack = layers.map((l) => {
            if (!l.face) return l
            const face = faces[l.faceIndex ?? 0]
            if (!face) throw Error('Face unavailable')
            return { ...l, face }
          })
          const [w, h] = size(img, 4096)
          const rendered = renderer.render(
            img,
            p,
            w,
            h,
            d ?? undefined,
            subject,
            subject && reference ? transfer(subject, reference, match?.pca) : undefined,
            false,
            stack,
            undefined,
            protectedSkin,
          )
          const blob = await new Promise<Blob | null>((resolve) =>
            rendered.toBlob(resolve, 'image/jpeg', 0.96),
          )
          if (!blob) throw Error('Encoding failed')
          archive[i + 1 + '-' + file.name.replace(/\.[^.]+$/, '') + '.jpg'] = new Uint8Array(
            await blob.arrayBuffer(),
          )
        } catch (e) {
          issues.push(file.name + ' — ' + String(e))
        }
      }
      if (!Object.keys(archive).length) throw Error(issues[0] || 'No pictures selected')
      if (issues.length) archive['skipped.txt'] = new TextEncoder().encode(issues.join('\n'))
      const zipped = zipSync(archive, { level: 0 })
      download(new Blob([new Uint8Array(zipped)], { type: 'application/zip' }), 'Iris-Lab-batch.zip')
      setError(
        String(files.length - issues.length) +
          ' photos exported.' +
          (issues.length ? ' See skipped.txt in the ZIP for exceptions.' : ''),
      )
    } catch (e) {
      setError(String(e))
    } finally {
      setSaving(false)
      setBusy(false)
      dialog.current?.close()
    }
  }
  async function save() {
    if (!img) return
    setSaving(true)
    try {
      let rendered = output(4096)
      if (rendered.width !== saveSize[0] || rendered.height !== saveSize[1]) {
        const canvas = document.createElement('canvas')
        ;[canvas.width, canvas.height] = saveSize
        const ctx = canvas.getContext('2d')!
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(rendered, 0, 0, ...saveSize)
        rendered = canvas
      }
      const blob = await new Promise<Blob | null>((resolve) =>
        rendered.toBlob(resolve, 'image/' + type, 0.96),
      )
      if (!blob) throw Error()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = photo.name.replace(/\.[^.]*$/, '') + '-iris-lab.' + (type === 'jpeg' ? 'jpg' : 'png')
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    } catch {
      setError('Export failed. Try a smaller size.')
    } finally {
      setSaving(false)
      dialog.current?.close()
    }
  }
  function slider(
    key: Control,
    label: string,
    display?: string,
    min = 0,
    max = 100,
    step = 1,
    gradient?: string,
  ) {
    return (
      <Slider
        value={p[key]}
        label={label}
        change={(v) => edit({ [key]: v }, match, key)}
        display={display}
        min={min}
        max={max}
        step={step}
        reset={initial[key]}
        gradient={gradient}
      />
    )
  }
  const exposure = slider(
    'exposure',
    'Exposure',
    (p.exposure > 0 ? '+' : '') + p.exposure.toFixed(1) + ' EV',
    -3,
    3,
    0.1,
  )
  const plane = Math.round(focalPlane(p, depth ?? undefined) * 100)
  const select = (n: number) => {
    setSidebar(true)
    setTab(n)
    choose(-1)
  }
  const protectControls = (
    <div className="skin-control">
      <div className="line">
        <button
          className={'toggle ' + (p.skin ? 'on' : '')}
          aria-pressed={!!p.skin}
          onClick={() => edit({ skin: p.skin ? 0 : 85 })}
        >
          <ShieldCheck size={15} /> Protect skin <i />
        </button>
        <small>
          {!p.skin
            ? 'Off'
            : skin === undefined
              ? 'Scanning…'
              : skin === null
                ? 'Unavailable'
                : skin.found
                  ? 'Skin detected'
                  : 'No skin found'}
        </small>
      </div>
      {!!p.skin && skin?.found && slider('skin', 'Protection', p.skin + '%', 1, 100)}
    </div>
  )
  const navigation = (
    <nav aria-label="Editing tools">
      {[0, 4, 2, 5].map((i) => {
        const [name, Icon] = tabs[i]
        return (
          <button
            key={name}
            aria-label={name}
            aria-pressed={tab === i && sidebar && enhance !== 'rate'}
            disabled={i === 5 && (!img || busy)}
            onClick={() => select(i)}
          >
            <Icon />
            <span className="long-name">{name}</span>
            <span className="short-name">
              {i === 0 ? 'Focus' : i === 2 ? 'Match' : i === 5 ? 'Color map' : name}
            </span>
          </button>
        )
      })}
      <button
        className="suggestions-trigger"
        aria-label="Edit Suggestions"
        aria-haspopup="dialog"
        aria-expanded={enhance === 'rate'}
        disabled={!img || busy}
        onClick={() => setEnhance('rate')}
      >
        <Sparkles />
        <span className="long-name">Edit Suggestions</span>
        <span className="short-name">Suggest</span>
      </button>
      <button
        className="more-tools"
        aria-label="More tools"
        title="More tools"
        aria-pressed={secondary && sidebar && enhance !== 'rate'}
        onClick={() => select(secondary ? tab : 7)}
      >
        <Ellipsis />
      </button>
    </nav>
  )
  const sizes = [
    4096,
    ...[2048, 1280, 720].filter((n) => img && n < Math.max(img.naturalWidth, img.naturalHeight)),
  ]
  return (
    <div
      className={'app' + (full ? ' full' : '') + (!sidebar ? ' sidebar-hidden' : '')}
      onCopy={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || e.buttons) return
        const panel = (e.target as Element).closest<HTMLElement>('.glass,header nav')
        if (panel) {
          const rect = panel.getBoundingClientRect()
          panel.style.setProperty('--shine-x', Math.round(e.clientX - rect.left) + 'px')
          panel.style.setProperty('--shine-y', Math.round(e.clientY - rect.top) + 'px')
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (flito || enhance) return
        const f = e.dataTransfer.files[0]
        if (f) open(f)
      }}
    >
      <div className="backdrop" style={{ backgroundImage: img ? 'url("' + img.src + '")' : undefined }} />
      <input
        hidden
        ref={upload}
        type="file"
        accept={formats}
        onChange={(e) => {
          if (e.target.files?.[0]) open(e.target.files[0])
          e.target.value = ''
        }}
      />
      <input
        hidden
        ref={reference}
        type="file"
        accept={formats}
        onChange={(e) => {
          if (e.target.files?.[0]) open(e.target.files[0], true)
          e.target.value = ''
        }}
      />
      {enhance && img && (
        <Enhance
          task={enhance}
          waiting={enhance === 'rate' && (depth === undefined || (needSkin && skin === undefined))}
          img={img}
          p={p}
          close={() => setEnhance(null)}
          render={renderCandidate}
          apply={applyEnhanced}
          adjust={(patch) => {
            setMap(false)
            setCompare(false)
            edit(patch)
            setEnhance(null)
          }}
        />
      )}
      {flito && img && (
        <Flito
          image={img}
          close={() => setFlito(false)}
          apply={async (file) => {
            const rendered = await loadPhoto(file)
            edit({ ...neutral, skin: p.skin, space: undefined }, null, '', [], rendered)
            choose(-1)
            setDepth(undefined)
            setFlito(false)
            setTab(1)
          }}
        />
      )}
      {live && (
        <Live
          renderer={renderer}
          p={p}
          close={() => setLive(false)}
          capture={(file, stock) => {
            setLive(false)
            open(file, false, undefined, stock)
          }}
        />
      )}
      <header>
        <div className="identity">
          <button
            className="brand"
            type="button"
            onClick={replayAperture}
            title="Replay aperture animation"
            aria-label="Iris Lab · Replay aperture animation"
          >
            <img src={import.meta.env.BASE_URL + 'iris.svg'} alt="" />
            <span>Iris Lab</span>
          </button>
          <div className="filename" title={photo?.name}>
            {photo?.name}
            <span>{img && img.naturalWidth + ' × ' + img.naturalHeight}</span>
          </div>
        </div>
        {navigation}
        <div className="actions">
          {!full && (
            <button
              className="glass icon panel-toggle"
              aria-label={sidebar ? 'Hide sidebar' : 'Show sidebar'}
              title={sidebar ? 'Hide sidebar' : 'Show sidebar'}
              aria-expanded={sidebar}
              aria-controls="inspector"
              onClick={() => setSidebar(!sidebar)}
            >
              {sidebar ? <PanelRightClose /> : <PanelRightOpen />}
            </button>
          )}
          <button
            className="glass icon capture"
            aria-label="Open live camera"
            title="Live camera"
            disabled={busy}
            onClick={() => setLive(true)}
          >
            <Camera />
          </button>
          <button
            className="glass pill"
            aria-label="Open photo"
            disabled={busy}
            onClick={() => upload.current?.click()}
          >
            <FolderOpen />
            <span>Open photo</span>
          </button>
          <button
            className="primary pill"
            aria-label="Export"
            disabled={
              !img || busy || (needSkin && !skin) || depth === undefined || (depth === null && needsDepth)
            }
            onClick={() => {
              manage(false)
              dialog.current?.showModal()
            }}
          >
            <Download />
            <span>Export</span>
          </button>
        </div>
      </header>
      <main>
        <div className="workspace">
          <div className="stage" ref={stage}>
            {img && depth === undefined && (
              <div className="depth-progress" role="status" aria-live="polite" aria-atomic="true">
                <div className="depth-status">
                  <Focus size={24} aria-hidden="true" />
                  <div>
                    <strong>Estimating depth</strong>
                    <span>{depthStages[depthStage]}</span>
                  </div>
                  <small>{depthStage + 1} / {depthStages.length}</small>
                </div>
                <div className="depth-steps" aria-hidden="true">
                  {depthStages.map((label, i) => (
                    <i key={label} className={i < depthStage ? 'done' : i === depthStage ? 'running' : ''} />
                  ))}
                </div>
              </div>
            )}
            {img && (
              <div
                className={'photo' + (compare ? ' compare' : '')}
                style={{ width: dimensions[0], height: dimensions[1] }}
                onPointerDown={pick}
                onPointerMove={pick}
                onPointerUp={finishPick}
                onPointerCancel={() => {
                  viewDrag.current = null
                }}
                title={compare ? 'Drag to compare' : tab === 4 ? depthHint : 'Tap or drag to focus'}
              >
                <canvas ref={preview} aria-label="Edited photo" />
                {compare ? (
                  <>
                    <canvas
                      ref={original}
                      className="before"
                      style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}
                      aria-label="Original"
                    />
                    <span className="divider" style={{ left: split + '%' }}>
                      <b>
                        <ChevronLeft />
                        <ChevronRight />
                      </b>
                    </span>
                    <span className="tag">Before</span>
                    <span className="tag after">After</span>
                  </>
                ) : (
                  tab === 0 &&
                  p.plane < 0 &&
                  !full &&
                  !!depth && (
                    <div
                      className="reticle"
                      style={{ left: focused[0] * 100 + '%', top: focused[1] * 100 + '%' }}
                    >
                      <i />
                    </div>
                  )
                )}
                {tab === 4 && depthMode === 'Relight' && !map && !compare && !full && !!space.lamp.power && (
                  <div
                    className="lamp-marker"
                    style={{ left: lightPoint[0] * 100 + '%', top: lightPoint[1] * 100 + '%' }}
                  >
                    <Sun />
                  </div>
                )}
                {active && tools[active.name].position && !compare && !paint.masking && !full && (
                  <div className="reticle" style={{ left: active.x * 100 + '%', top: active.y * 100 + '%' }}>
                    <i />
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="tools">
            <div className="undo">
              <button title="Undo" aria-label="Undo" disabled={!history.index} onClick={() => move(-1)}>
                <Undo2 />
              </button>
              <button
                title="Redo"
                aria-label="Redo"
                disabled={history.index === history.items.length - 1}
                onClick={() => move(1)}
              >
                <Redo2 />
              </button>
              <button
                className="reset-all"
                title="Reset all"
                aria-label="Reset all"
                onClick={() => {
                  edit({ ...initial, space: undefined }, null, '', [], photo?.original)
                  choose(-1)
                  setMap(false)
                  setCompare(false)
                }}
              >
                <History size={15} />
                <span>Reset all</span>
              </button>
            </div>
            <div className="caption" role="status">
              {busy ? (
                <>
                  <LoaderCircle className="spin" />
                  {working}
                </>
              ) : img && depth === undefined ? (
                'Preparing focus…'
              ) : needSkin && skin === undefined ? (
                'Finding skin tones…'
              ) : compare ? (
                'Drag to compare'
              ) : map ? (
                highlight !== undefined ? (
                  'Orange marks selected depth'
                ) : (
                  'Orange marks the focus plane'
                )
              ) : tab === 4 && depth ? (
                depthHint
              ) : active ? (
                paint.masking || tools[active.name].brush ? (
                  'Paint on photo'
                ) : active.name === 'Color select' ? (
                  paint.protect ? (
                    'Tap to protect'
                  ) : (
                    'Tap to select'
                  )
                ) : tools[active.name].position ? (
                  'Drag to position'
                ) : (
                  active.name
                )
              ) : (
                <>
                  <Focus /> {depth ? 'Tap to focus' : 'Depth unavailable'}
                </>
              )}
            </div>
            <div className="view-controls">
              <button
                className={'tool glass ' + (compare ? 'active' : '')}
                aria-label="Compare"
                aria-pressed={compare}
                onClick={() => {
                  setMap(false)
                  setCompare(!compare)
                  setSplit(50)
                }}
              >
                <Columns2 />
                <span>Compare</span>
              </button>
              <button
                className="icon glass"
                aria-label={full ? 'Exit full view' : 'Full view'}
                onClick={() => setFull(!full)}
              >
                {full ? <Minimize /> : <Maximize />}
              </button>
            </div>
          </div>
          <div className={'film glass' + (collapsed ? ' collapsed' : '')}>
            <div className="film-head">
              <h2>
                <button
                  className="film-toggle"
                  aria-expanded={!collapsed}
                  onClick={() => collapse(!collapsed)}
                >
                  <Film />
                  {collapsed ? stocks[p.stock].name : 'Film stocks'}
                  <ChevronDown />
                </button>
              </h2>
              {slider('strength', 'Intensity', p.strength + '%')}
              <div className="nav">
                <button
                  aria-label="Previous stocks"
                  onClick={() => roll.current?.scrollBy({ left: -350, behavior: 'smooth' })}
                >
                  <ChevronLeft />
                </button>
                <button
                  aria-label="More stocks"
                  onClick={() => roll.current?.scrollBy({ left: 350, behavior: 'smooth' })}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
            <div className="roll" ref={roll}>
              {stocks.map((s, i) => (
                <button
                  key={s.name}
                  title={s.fullName + ' · ' + s.type + (s.paper ? ' · ' + s.paper.replaceAll('_', ' ') : '')}
                  aria-pressed={p.stock === i}
                  onClick={() => edit({ stock: i })}
                >
                  <div className="thumbnail">
                    <canvas />
                    {p.stock === i && (
                      <span>
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        </div>
        <aside className="glass" id="inspector" inert={!sidebar}>
          {secondary && (
            <div className="secondary-tabs">
              <Options
                label="More tools"
                items={extraTabs.map((i) => tabs[i][0])}
                selected={extraTabs.indexOf(tab)}
                choose={(i) => select(extraTabs[i])}
              />
            </div>
          )}
          <div className="panel" key={tab}>
            {tab === 7 && <EnhanceList disabled={!img || busy} open={setEnhance} />}
            {tab === 5 && (
              <section className="toolbox map-editor">
                <div className="line">
                  <h2>
                    <ChartScatter />
                    Color map
                  </h2>
                  {mapped && (
                    <button
                      className="chip"
                      onClick={() =>
                        edit(
                          {},
                          match,
                          '',
                          layers.filter((_, i) => i !== mapIndex),
                        )
                      }
                    >
                      Reset map
                    </button>
                  )}
                </div>
                <p>Drag a color sideways for hue, or vertically for saturation or lightness.</p>
                {mapped?.hidden && (
                  <button className="chip" onClick={() => changeColors(mapped.palette ?? draftColors)}>
                    Show color map
                  </button>
                )}
                <ColorMap
                  items={mapped?.palette ?? draftColors}
                  change={changeColors}
                  resample={() => {
                    const palette = analyzeColors(mapped ? mapIndex : layers.length)
                    if (mapped) changeColors(palette)
                    else setDraftColors(palette)
                  }}
                />
                {mapped && (
                  <button
                    className="chip"
                    onClick={() => {
                      setTab(3)
                      choose(mapIndex)
                    }}
                  >
                    Edit layer mask and strength
                  </button>
                )}
              </section>
            )}
            {(tab === 1 || tab === 6) && (
              <div className="hist">
                <canvas ref={graph} width={570} height={130} aria-label="RGB histogram" />
              </div>
            )}
            {tab === 4 &&
              (depth ? (
                <DepthPanel
                  launchFlito={() => setFlito(true)}
                  busy={busy}
                  depth={depth}
                  mode={depthMode}
                  space={space}
                  change={changeSpace}
                  sample={sample}
                  pick={pickDepth}
                  switchMode={(m) => {
                    setMap(false)
                    setDepthMode(m)
                  }}
                  map={map}
                  toggleMap={() => {
                    setCompare(false)
                    setMap(!map)
                  }}
                  stock={p.stock}
                  strength={p.strength}
                  grain={p.grain}
                />
              ) : (
                <section>
                  <p>
                    {depth === null
                      ? 'Depth unavailable. Open Focus to disable depth edits or try another photo.'
                      : 'Estimating depth on this device…'}
                  </p>
                  {img && (
                    <button className="glass pill" disabled={busy} onClick={() => setFlito(true)}>
                      FLiTo · 3D object
                    </button>
                  )}
                </section>
              ))}
            {tab === 0 && (
              <>
                <Section
                  title="Tap to focus"
                  icon={Focus}
                  extra={
                    <button
                      disabled={!depth}
                      aria-pressed={map}
                      className={'chip ' + (map ? 'active' : '')}
                      onClick={() => {
                        setCompare(false)
                        setMap(!map)
                      }}
                    >
                      <Layers size={14} />
                      Depth map
                    </button>
                  }
                  reset={reset('aperture', 'focal', 'plane', 'focusX', 'focusY', 'bokeh', 'blades', 'boost')}
                >
                  <p>Tap a subject or drag across the photo to move focus.</p>
                  {slider('aperture', 'Aperture', 'ƒ/' + apertures[p.aperture], 0, apertures.length - 1)}
                  {slider('focal', 'Focal length', lengths[p.focal] + ' mm', 0, lengths.length - 1)}
                  {depth ? (
                    <Slider
                      label="Focus plane"
                      value={plane}
                      display={plane < 30 ? 'Far' : plane > 70 ? 'Near' : 'Midrange'}
                      change={(plane) => edit({ plane }, match, 'plane')}
                      reset={50}
                    />
                  ) : depth === null ? (
                    <p>
                      Depth estimation failed.{' '}
                      <button className="chip" onClick={() => retryDepth((n) => n + 1)}>
                        Retry
                      </button>{' '}
                      <button
                        className="chip"
                        onClick={() =>
                          edit(
                            { bokeh: 0, space: undefined },
                            match,
                            '',
                            layers.map((l) => ({ ...l, smart: undefined })),
                          )
                        }
                      >
                        Disable depth edits
                      </button>
                    </p>
                  ) : (
                    img && [0, 1, 2, 3].map((row) => (
                      <div key={row} className="slider depth-placeholder" aria-hidden="true">
                        <i /><i /><i />
                      </div>
                    ))
                  )}
                  {depth && p.plane >= 0 && (
                    <button className="chip" onClick={() => edit({ plane: -1 })}>
                      Return to tap focus
                    </button>
                  )}
                  {depth && (
                    <>
                      {slider('bokeh', 'Bokeh strength', p.bokeh + '%')}
                      {slider('boost', 'Bokeh boost', p.boost + '%')}
                      {slider('blades', 'Aperture blades', String(p.blades), 5, 16)}
                    </>
                  )}
                </Section>
                <a
                  className="depth-credit"
                  target="_blank"
                  rel="noreferrer"
                  href={import.meta.env.BASE_URL + 'model/APPLE_LICENSE.txt'}
                >
                  Depth Pro 2 S · Research use only
                </a>
              </>
            )}
            {tab === 6 && (
              <>
                {photo?.raw && (
                  <Section title="RAW development" icon={SlidersHorizontal}>
                    <RawPanel
                      key={photo.img.src}
                      photo={photo}
                      busy={busy}
                      develop={(opts) => open(photo.raw!, false, opts)}
                    />
                  </Section>
                )}
                <Section
                  title="Camera"
                  icon={Aperture}
                  extra={
                    <button
                      title="When locked, ISO, shutter speed and aperture preserve brightness"
                      className={'toggle ' + (p.auto ? 'on' : '')}
                      aria-pressed={!!p.auto}
                      onClick={() => edit({ auto: 1 - p.auto })}
                    >
                      Lock EV
                      <i />
                    </button>
                  }
                  reset={reset('aperture', 'shutter', 'iso', 'auto', 'exposure', 'focal')}
                >
                  {slider(
                    'aperture',
                    'Aperture',
                    'ƒ/' + apertures[p.aperture].toFixed(1),
                    0,
                    apertures.length - 1,
                  )}
                  {slider(
                    'shutter',
                    'Shutter speed',
                    p.shutter === shutters.length - 1 ? '1 s' : '1/' + shutters[p.shutter] + ' s',
                    0,
                    shutters.length - 1,
                  )}
                  {slider('iso', 'ISO', String(sensitivities[p.iso]), 0, sensitivities.length - 1)}
                  {slider('focal', 'Focal length', lengths[p.focal] + ' mm', 0, lengths.length - 1)}
                  {exposure}
                </Section>
                <Section title="Motion blur" icon={Wind} reset={reset('motion', 'angle')}>
                  <p>Set a shutter speed slower than 1/250 s to reveal movement.</p>
                  {slider('motion', 'Camera movement', p.motion + '%')}
                  {slider('angle', 'Direction', p.angle + '°', -90, 90)}
                </Section>
              </>
            )}
            {tab === 1 && (
              <>
                <section className="assist">{protectControls}</section>
                <Section title="Denoise" icon={WandSparkles} extra={<small>FFDNet</small>}>
                  <Slider label="Noise level" value={sigma} min={1} max={75} reset={15} change={setSigma} />
                  <div className="modes">
                    <button
                      className="chip"
                      disabled={busy || !photo || photo.sigma === sigma}
                      onClick={() => cleanPhoto(sigma)}
                    >
                      {photo?.sigma === sigma ? 'Applied · ' + sigma : 'Apply denoise'}
                    </button>
                    {photo?.sigma && (
                      <button disabled={busy} onClick={() => cleanPhoto(0)}>
                        Remove denoise
                      </button>
                    )}
                  </div>
                </Section>
                <Section
                  title="Light"
                  icon={Sun}
                  reset={reset('exposure', 'contrast', 'highlights', 'shadows')}
                >
                  {exposure}
                  {slider('contrast', 'Contrast', undefined, -100)}
                  {slider('highlights', 'Highlights', undefined, -100)}
                  {slider('shadows', 'Shadows', undefined, -100)}
                </Section>
                <Section
                  title="Color"
                  icon={Palette}
                  reset={reset('temperature', 'tint', 'saturation', 'vibrance')}
                >
                  {slider(
                    'temperature',
                    'Temperature',
                    undefined,
                    -100,
                    100,
                    1,
                    'linear-gradient(90deg,#69afff,#ffbc69)',
                  )}
                  {slider('tint', 'Tint', undefined, -100, 100, 1, 'linear-gradient(90deg,#68ce95,#ec88d1)')}
                  {slider('saturation', 'Saturation', undefined, -100)}
                  {slider('vibrance', 'Vibrance', undefined, -100)}
                </Section>
                <Section
                  title="Film effects"
                  icon={Film}
                  reset={reset('grain', 'grainSize', 'halation', 'fade', 'vignette')}
                >
                  {slider('grain', 'Grain')}
                  {slider('grainSize', 'Grain size')}
                  {slider('halation', 'Halation')}
                  {slider('fade', 'Fade')}
                  {slider('vignette', 'Vignette')}
                </Section>
              </>
            )}
            {tab === 3 && photo && (
              <Toolbox
                manage={() => {
                  manage(true)
                  dialog.current?.showModal()
                }}
                hasDepth={!!depth}
                key={photo.img.src}
                photo={photo}
                stack={layers}
                index={index}
                choose={choose}
                paint={paint}
                changePaint={setPaint}
                report={setError}
                preview={preview.current}
                analyzeColors={analyzeColors}
                commit={(stack, key) => edit({}, match, key, stack)}
                saveLook={saveLook}
                loadLook={applyLook}
              />
            )}
            {tab === 2 && (
              <div className="match">
                <h2>Color match</h2>
                {protectControls}
                <p>Transfer the colors and light of a reference photo. Both images stay on this device.</p>
                <button
                  disabled={busy}
                  className="drop"
                  onClick={() => reference.current?.click()}
                  onDrop={(e) => {
                    e.stopPropagation()
                    e.preventDefault()
                    if (flito || enhance) return
                    const f = e.dataTransfer.files[0]
                    if (f) open(f, true)
                  }}
                >
                  {busy ? (
                    <>
                      <LoaderCircle className="spin" />
                      Matching scenes…
                    </>
                  ) : match ? (
                    <>
                      <img src={match.photo.img.src} alt="Reference" />
                      <span>Change reference</span>
                    </>
                  ) : (
                    <>
                      <ImagePlus size={28} />
                      Open reference photo
                    </>
                  )}
                </button>
                {!match && !busy && (
                  <button
                    className="example"
                    onClick={() => open(import.meta.env.BASE_URL + 'dusk.png', true)}
                  >
                    <img src={import.meta.env.BASE_URL + 'dusk.png'} alt="Blue hour" />
                    Try blue hour sample
                    <ChevronRight />
                  </button>
                )}
                {match && !busy && (
                  <>
                    <div className="line">
                      <strong>{match.photo.name}</strong>
                      <button
                        className="icon"
                        aria-label="Remove reference"
                        onClick={() => edit({ match: 0 }, null)}
                      >
                        <X />
                      </button>
                    </div>
                    <p>
                      {match.neural && match.recipe.matched.length
                        ? 'Matched ' + match.recipe.matched.join(' · ')
                        : 'Using whole-image color statistics.'}
                    </p>
                    <div className="choices" role="group" aria-label="Color transfer method">
                      {[false, true].map((pca) => (
                        <button
                          key={String(pca)}
                          aria-pressed={match.pca === pca}
                          onClick={() => {
                            if (match.pca !== pca)
                              edit(
                                {},
                                { ...match, pca, recipe: transfer(match.source, match.reference, pca) },
                              )
                          }}
                        >
                          {pca ? 'PCA match' : 'Classic'}
                        </button>
                      ))}
                    </div>
                    <p>
                      {match.pca
                        ? 'Match how colors vary between shadows and highlights. Set brightness match to zero to keep the original lightness.'
                        : 'Match the average and spread of each color channel separately.'}
                    </p>
                    <div className="settings">
                      {slider('match', 'Match strength', p.match + '%')}
                      {slider('tone', 'Brightness match', p.tone + '%')}
                      {!!match.recipe.matched.length && slider('regions', 'Region priority', p.regions + '%')}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </main>
      {cleaning && (
        <div className="cleaning">
          <div className="glass">
            <LoaderCircle className="spin" />
            <span role="status">{working}</span>
            <button className="chip" onClick={() => cleaning.abort()}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <dialog
        ref={dialog}
        className="glass"
        onCancel={(e) => {
          if (saving) e.preventDefault()
        }}
      >
        {managing ? (
          <div className="toolbox">
            <div className="line">
              <h2>Looks & batch editing</h2>
              <button
                className="icon"
                disabled={saving}
                aria-label="Close"
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </div>
            <p>Choose an editable look for this image.</p>
            <div className="modes">
              {Object.entries(gallery).map(([name, look]) => (
                <button
                  disabled={saving}
                  key={name}
                  onClick={() => {
                    choose(-1)
                    edit({ space: undefined, ...look.p }, null, '', look.layers)
                    dialog.current?.close()
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <p>
              Look files include sliders and brushes. Private reference images, face data, LUTs and overlays
              stay out.
            </p>
            <input
              type="file"
              accept=".irislab,.grainroom,.json"
              hidden
              ref={recipeFile}
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                e.target.value = ''
                try {
                  const look = readLook(await f.text())
                  edit({ space: undefined, ...look.p }, null, '', look.layers)
                  choose(-1)
                } catch {
                  setError('Could not read this Iris Lab look.')
                }
                dialog.current?.close()
              }}
            />
            <div className="modes">
              <button disabled={saving} onClick={() => recipeFile.current?.click()}>
                Import look
              </button>
              <button
                disabled={saving}
                onClick={() =>
                  download(new Blob([portable(p, layers)], { type: 'application/json' }), 'Iris Lab.irislab')
                }
              >
                Export look
              </button>
            </div>
            <p>
              Apply the current edits to multiple photos and download a ZIP of JPEGs. Each image gets a new
              depth map.
            </p>
            <input
              hidden
              multiple
              type="file"
              ref={batchFiles}
              accept={formats}
              onChange={(e) => {
                batch(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
            />
            <button className="pill primary" disabled={saving} onClick={() => batchFiles.current?.click()}>
              {saving ? working : 'Choose batch photos'}
            </button>
          </div>
        ) : (
          <>
            <div className="line">
              <h2>Export photo</h2>
              <button className="icon" aria-label="Close" onClick={() => dialog.current?.close()}>
                <X />
              </button>
            </div>
            <p>Choose a format and maximum size.</p>
            <div className="choices">
              {['jpeg', 'png'].map((t) => (
                <button key={t} aria-pressed={t === type} onClick={() => setType(t)}>
                  {t.toUpperCase()}
                </button>
              ))}
            </div>
            <Options
              label="Export size"
              items={sizes.map((n) => (n === 4096 ? 'Full · 4096 max' : n + ' px'))}
              selected={sizes.indexOf(limit)}
              choose={(i) => setLimit(sizes[i])}
            />
            <button className="primary pill" disabled={saving} onClick={save}>
              <Download />
              {saving ? 'Rendering…' : 'Save ' + saveSize.join(' × ')}
            </button>
            <a
              className="licenses"
              href={import.meta.env.BASE_URL + 'credits.txt'}
              target="_blank"
              rel="noreferrer"
            >
              Film and software licenses
            </a>
          </>
        )}
      </dialog>
      {error && (
        <button className="toast glass" onClick={() => setError('')}>
          {error}
          <X />
        </button>
      )}
    </div>
  )
}

async function startStudio() {
  // WebGL context creation and shader compilation can stall the main thread.
  // Let the first zoom reach the skeleton before asking for a GPU context.
  const intro = document.getElementById('intro')
  await Promise.allSettled((intro?.getAnimations?.() ?? []).map((a) => a.finished))
  try {
    renderer = new Renderer()
    createRoot(document.getElementById('root')!).render(<Studio />)
    if (import.meta.env.PROD && 'serviceWorker' in navigator)
      navigator.serviceWorker
        .register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' })
        .catch(console.warn)
  } catch (e) {
    document.getElementById('root')!.textContent = String(e)
    revealEditor()
  }
}
void startStudio()

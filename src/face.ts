// The JS, WASM and model are same-origin static files. Load them only on portrait edits.
export type Landmark = { x: number; y: number; z: number }
type Detector = {
  detect: (source: HTMLCanvasElement) => { faceLandmarks: Landmark[][] }
  close: () => void
}

let loading: Promise<Detector> | undefined
let releaseTimer: number | undefined
const results = new WeakMap<HTMLImageElement, Promise<Landmark[][]>>()

async function createDetector(): Promise<Detector> {
  const base = import.meta.env.BASE_URL + 'face'
  const moduleURL = base + '/vision_bundle.mjs'
  const { FaceLandmarker, FilesetResolver } = await import(/* @vite-ignore */ moduleURL)
  const files = await FilesetResolver.forVisionTasks(base)
  return FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + '/face_landmarker.task', delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 5,
  })
}

async function run(img: HTMLImageElement): Promise<Landmark[][]> {
  if (!img.complete || !img.naturalWidth) await img.decode()
  // Bound the input canvas even for a full-resolution sensor capture. MediaPipe
  // returns coordinates relative to the source, so no inverse resize is needed.
  const detector = await (loading ??= createDetector().catch((error) => {
    loading = undefined
    throw error
  }))
  window.clearTimeout(releaseTimer)
  const frame = document.createElement('canvas')
  const factor = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
  frame.width = Math.max(1, Math.round(img.naturalWidth * factor))
  frame.height = Math.max(1, Math.round(img.naturalHeight * factor))
  try {
    const ctx = frame.getContext('2d')
    if (!ctx) throw new Error('Could not allocate a canvas for face detection.')
    ctx.drawImage(img, 0, 0, frame.width, frame.height)
    return detector.detect(frame).faceLandmarks.map((points) => points.map(({ x, y, z }) => ({ x, y, z })))
  } finally {
    frame.width = frame.height = 1
    // The landmark cache survives disposing the graph and its WebGL resources.
    releaseTimer = window.setTimeout(() => {
      loading = undefined
      detector.close()
    }, 20_000)
  }
}

/** Up to five faces with 478 landmarks each. A valid image without a face yields []. */
export function detectFace(img: HTMLImageElement): Promise<Landmark[][]> {
  let request = results.get(img)
  if (!request) {
    request = run(img).catch((error) => {
      results.delete(img)
      throw error
    })
    results.set(img, request)
  }
  return request
}

import { Scene, PerspectiveCamera, WebGLRenderer } from 'three'
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark'

export type Pose = { yaw: number; pitch: number; zoom: number; background: string }
export async function createView(canvas: HTMLCanvasElement, file: File) {
  const scene = new Scene()
  const camera = new PerspectiveCamera(60, 1, 0.05, 100)
  const renderer = new WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true })
  const spark = new SparkRenderer({ renderer, autoUpdate: false })
  spark.defaultView.setAutoUpdate(false)
  const mesh = new SplatMesh({ fileBytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name })
  mesh.rotation.x = -Math.PI / 2
  scene.add(spark, mesh)
  let busy = false,
    closing = false
  function dispose() {
    closing = true
    if (busy) return
    mesh.dispose()
    spark.defaultView.dispose()
    spark.material.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  try {
    await mesh.initialized
    if (!mesh.packedSplats.numSplats) throw Error('The file contains no Gaussian splats.')
  } catch (e) {
    dispose()
    throw e
  }
  async function draw(pose: Pose, size: number) {
    const yaw = (pose.yaw * Math.PI) / 180,
      pitch = (pose.pitch * Math.PI) / 180
    camera.position
      .set(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch))
      .multiplyScalar(2.5)
    camera.lookAt(0, 0, 0)
    camera.zoom = pose.zoom / 100
    camera.updateProjectionMatrix()
    scene.updateMatrixWorld(true)
    if (canvas.width !== size) renderer.setSize(size, size, false)
    renderer.setClearColor(pose.background)
    spark.needsUpdate = true
    await spark.defaultView.prepare({ scene, camera, forceOrigin: true })
    // Spark 0.1.10 retains the sort input as well as the displayed
    // accumulator during manual prepare(). Only active + display own it now.
    if (spark.active.refCount > 2) spark.releaseAccumulator(spark.active)
    if (!closing) {
      spark.prepareViewpoint(spark.defaultView)
      renderer.render(scene, camera)
    }
  }
  // Coalesce pointer moves while the previous view is sorting on the GPU.
  let next: Pose | undefined
  let pending: Promise<void> = Promise.resolve()
  function preview(pose: Pose) {
    next = pose
    if (!busy) {
      busy = true
      pending = (async () => {
        try {
          while (next && !closing) {
            const requested = next
            next = undefined
            await draw(requested, 896)
          }
        } finally {
          busy = false
          if (closing) dispose()
        }
      })()
    }
    return pending
  }
  async function capture(pose: Pose) {
    await pending
    if (closing) throw Error('Closed')
    busy = true
    try {
      await draw(pose, 2048)
      return await new Promise<File>((resolve, reject) =>
        canvas.toBlob(
          (b) =>
            b
              ? resolve(new File([b], 'FLiTo perspective.png', { type: 'image/png' }))
              : reject(Error('Could not capture view.')),
          'image/png',
        ),
      )
    } finally {
      busy = false
      if (closing) dispose()
    }
  }
  return { preview, capture, dispose }
}

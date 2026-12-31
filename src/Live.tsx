import { Options } from './controls'
import { useEffect, useRef, useState } from 'react'
import { Camera, SwitchCamera, X } from 'lucide-react'
import { skinScanner, type Skin } from './skin'
import type { Renderer } from './render'
import { stocks, type Params } from './grade'
export function Live({
  renderer,
  p,
  close,
  capture,
}: {
  renderer: Renderer
  p: Params
  close: () => void
  capture: (file: File, stock: number) => void
}) {
  const [facing, setFacing] = useState('environment'),
    [stock, setStock] = useState(p.stock)
  const current = useRef(stock),
    display = useRef<HTMLCanvasElement>(null),
    video = useRef<HTMLVideoElement>(null)
  const [error, message] = useState(''),
    [ready, setReady] = useState(false)
  current.current = stock
  useEffect(() => {
    const v = video.current!,
      c = display.current!,
      ctx = c.getContext('2d')!
    let stream: MediaStream | undefined,
      frame = 0,
      stop = false,
      last = 0
    let scanner: Awaited<ReturnType<typeof skinScanner>> | undefined
    let mask: Skin | undefined,
      lastScan = -Infinity
    function tick(time: number) {
      if (stop) return
      frame = requestAnimationFrame(tick)
      if (!v.videoWidth || time - last < 65) return
      last = time
      const ratio = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight))
      const w = Math.round(v.videoWidth * ratio),
        h = Math.round(v.videoHeight * ratio)
      if (c.width !== w || c.height !== h) {
        c.width = w
        c.height = h
      }
      if (scanner && current.current && time - lastScan > 300) {
        lastScan = time
        try {
          mask = scanner.scan(v, 256)
        } catch (e) {
          console.error(e)
          scanner.close()
          scanner = undefined
          mask = undefined
        }
      }
      ctx.drawImage(
        renderer.render(
          v,
          { ...p, stock: current.current, bokeh: 0 },
          w,
          h,
          undefined,
          undefined,
          undefined,
          false,
          [],
          undefined,
          mask,
        ),
        0,
        0,
      )
      setReady(true)
    }
    async function start() {
      message('')
      setReady(false)
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } },
          audio: false,
        })
        if (stop) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        v.srcObject = stream
        await v.play()
        if (stop) return
        tick(0)
        if (p.skin)
          skinScanner()
            .then((result) => {
              if (stop) result.close()
              else scanner = result
            })
            .catch(console.error)
      } catch {
        if (!stop) message('The browser could not open your camera. Check this site’s camera permissions.')
      }
    }
    start()
    return () => {
      stop = true
      scanner?.close()
      cancelAnimationFrame(frame)
      stream?.getTracks().forEach((t) => t.stop())
      v.srcObject = null
    }
  }, [facing])
  function shutter() {
    const v = video.current!,
      c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    c.toBlob((b) => {
      if (b)
        capture(
          new File([b], 'Camera ' + new Date().toISOString().slice(0, 10) + '.png', { type: 'image/png' }),
          stock,
        )
    })
  }
  return (
    <div className="live" role="dialog" aria-label="Camera">
      <div className="line">
        <button className="icon" onClick={close} aria-label="Close camera">
          <X />
        </button>
        <span>Live film preview</span>
        <button
          aria-label="Switch camera"
          className="icon"
          onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}
        >
          <SwitchCamera />
        </button>
      </div>
      <video playsInline muted autoPlay hidden ref={video} />
      {error ? <p>{error}</p> : <canvas ref={display} />}
      <Options
        label="Live film stock"
        selected={stock}
        items={stocks.map((s) => s.fullName)}
        choose={setStock}
      />
      <button className="primary pill" disabled={!ready} onClick={shutter}>
        <Camera />
        Capture photo
      </button>
    </div>
  )
}

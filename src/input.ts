import { ceiling, floor, radiusAt, type Grab } from './physics'
import type { Camera } from './render'

export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
export const initialCamera = { yaw: 0, pitch: 0.078, zoom: 1 }
export function fit(w: number, h: number) {
  // Reserve room below the foot for the dock except in landscape mode.
  const side = h <= 680 && w >= 600
  const inset = side ? 0 : clamp(104 / h - 0.134, 0, 0.3)
  return { center: 0.044 + inset * 0.5, focal: 1.565 * Math.min(1, (w / h) * 2.35) * (1 - inset * 1.28) }
}
export function gestures(
  canvas: HTMLCanvasElement,
  camera: Camera,
  wake: () => void,
  isPaused: () => boolean,
) {
  type Point = { x: number; y: number }
  const pointers = new Map<number, Point>()
  let grab: Grab | undefined
  let lastTap = 0,
    lastPoint = { x: 0, y: 0 },
    travel = 0
  function lampPoint({ x, y }: Point) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const { center, focal } = fit(w, h)
    const bounds = canvas.getBoundingClientRect()
    x -= bounds.left
    y -= bounds.top
    const v = (0.5 - y / h - center) / (focal * camera.zoom)
    const py = -0.19 + (12.5 * v) / (Math.cos(camera.pitch) + v * Math.sin(camera.pitch))
    const px =
      (((x - 0.5 * w) / h) * (12.5 - (py + 0.19) * Math.sin(camera.pitch))) / (focal * camera.zoom)
    const r = radiusAt(clamp(py, floor, ceiling))
    // The cylindrical lens magnifies the apparent transverse position.
    const lateral = clamp(px * 0.78, -r * 0.85, r * 0.85)
    return {
      inside: Math.abs(px) < r + 0.07 && py > floor - 0.08 && py < ceiling + 0.12,
      x: lateral * Math.cos(camera.yaw),
      y: clamp(py, floor + 0.06, ceiling - 0.06),
      z: lateral * Math.sin(camera.yaw),
    }
  }
  function pinch() {
    const [a, b] = pointers.values()
    return Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))
  }
  function zoom(factor: number) {
    camera.zoom = clamp(camera.zoom * factor, 0.65, 2.75)
    wake()
  }
  function orbit(dx: number, dy: number) {
    camera.yaw += dx
    camera.pitch = clamp(camera.pitch + dy, -0.185, 0.5)
    wake()
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    const p = { x: e.clientX, y: e.clientY }
    const hit = lampPoint(p)
    pointers.set(e.pointerId, p)
    grab = undefined
    if (pointers.size > 1) {
      travel = 99
      return
    }
    travel = 0
    if (hit.inside && !isPaused()) {
      grab = { ...hit, strength: 74 }
      wake()
    } else if (
      performance.now() - lastTap < 350 &&
      Math.hypot(lastPoint.x - p.x, lastPoint.y - p.y) < 26
    ) {
      Object.assign(camera, initialCamera)
      wake()
    }
  })
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId)
    const p = { x: e.clientX, y: e.clientY }
    if (!prev) return
    const before = pointers.size > 1 ? pinch() : 1
    pointers.set(e.pointerId, p)
    const dx = p.x - prev.x,
      dy = p.y - prev.y
    travel += Math.hypot(dx, dy)
    if (pointers.size > 1) zoom(pinch() / before)
    else if (grab) {
      Object.assign(grab, lampPoint(p))
      wake()
    } else orbit(dx * 0.009, dy * 0.004)
  })
  const release = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return
    if (!grab && travel < 6 && e.type === 'pointerup') {
      lastTap = performance.now()
      lastPoint = pointers.get(e.pointerId)!
    }
    pointers.delete(e.pointerId)
    grab = undefined
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener('lostpointercapture', release)
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.035 : e.ctrlKey ? 0.01 : 0.0013)))
    },
    { passive: false },
  )
  canvas.addEventListener('keydown', (e) => {
    switch (e.key) {
      case 'ArrowLeft':
        orbit(-0.12, 0)
        break
      case 'ArrowRight':
        orbit(0.12, 0)
        break
      case 'ArrowUp':
        orbit(0, 0.05)
        break
      case 'ArrowDown':
        orbit(0, -0.05)
        break
      case '+':
      case '=':
        zoom(1.1)
        break
      case '-':
        zoom(1 / 1.1)
        break
      case '0':
        Object.assign(camera, initialCamera)
        wake()
        break
      default:
        return
    }
    e.preventDefault()
  })
  return () => grab
}

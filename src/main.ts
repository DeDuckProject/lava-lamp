import { Wax, dt } from './physics'
import { palettes, renderer } from './render'
import { gestures, initialCamera } from './input'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = document.querySelector('canvas')!
const ui = $('ui')
const scene = { ...initialCamera, palette: 0, power: 1, exposure: 0.93, speed: 1 }
const wax = new Wax()
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches
let gpu: ReturnType<typeof renderer>
let quality = 2,
  frameId = 0,
  time = 0,
  accumulated = 0,
  slow = 0,
  quick = 0
let lost = false
function wake() {
  if (!frameId && !lost && !document.hidden) frameId = requestAnimationFrame(frame)
}
const grab = gestures(canvas, scene, wake, () => paused)
function frame(now: number) {
  frameId = 0
  const elapsed = time ? Math.max(0, Math.min(0.1, (now - time) / 1000)) : 0
  time = now
  if (!paused) {
    const handle = grab()
    // Slow the scaled simulation clock for a relaxed cycle. While stirring,
    // keep enough physics ticks to follow the pointer responsively.
    const speed = handle ? Math.max(0.9, scene.speed * 0.3) : scene.speed * 0.3
    accumulated += elapsed * speed
    while (accumulated >= dt) {
      wax.step(scene.power, handle)
      accumulated -= dt
    }
    // React to sustained load, ignoring isolated stalls and tab switches.
    slow = elapsed > 0.029 ? slow + 1 : Math.max(0, slow - 1)
    quick = elapsed < 0.019 ? quick + 1 : 0
    if (slow > 12 && quality > 0.72) {
      quality = Math.max(0.72, Math.min(quality, devicePixelRatio) * 0.8)
      slow = 0
    } else if (quick > 300 && quality < Math.min(2, devicePixelRatio)) {
      quality = Math.min(quality * 1.12, 2)
      quick = 0
    }
  }
  gpu.resize(canvas.clientWidth, canvas.clientHeight, quality)
  gpu.draw(wax, scene, 1 - accumulated / dt)
  if (!paused) wake()
}

const colors = $('colors')
function choose(index: number) {
  scene.palette = index
  for (const [i, button] of Array.from(colors.children).entries())
    button.setAttribute('aria-pressed', String(index === i))
  const [hi, mid, lo] = palettes[index].swatch
  const style = document.documentElement.style
  style.setProperty('--hot', hi)
  style.setProperty('--glow', mid)
  style.setProperty('--cool', lo)
  wake()
}
palettes.forEach(({ name, swatch: [hi, mid, lo] }, index) => {
  const button = document.createElement('button')
  button.setAttribute('aria-label', name)
  button.dataset.tip = name
  const orb = document.createElement('span')
  orb.className = 'orb'
  orb.style.cssText = '--hi:' + hi + ';--mid:' + mid + ';--lo:' + lo
  button.append(orb)
  button.onclick = () => choose(index)
  colors.append(button)
})

const pause = $('pause')
function setPaused(value: boolean) {
  paused = value
  time = 0
  pause.classList.toggle('paused', paused)
  pause.setAttribute('aria-label', (pause.dataset.tip = paused ? 'Play' : 'Pause'))
  wake()
}
pause.onclick = () => setPaused(!paused)
const panels = [
  ['settings', 'tune'],
  ['guide', 'help'],
] as const
function showPanel(active = '') {
  for (const [panel, button] of panels) {
    $(panel).hidden = active !== panel
    $(button).setAttribute('aria-expanded', String(active === panel))
  }
}
for (const [panel, button] of panels) {
  $(button).onclick = () => {
    showPanel($(panel).hidden ? panel : '')
    if (!$(panel).hidden) $(panel).querySelector<HTMLElement>('.close')?.focus({ preventScroll: true })
  }
  $(panel).querySelector<HTMLButtonElement>('.close')!.onclick = () => {
    showPanel()
    $(button).focus()
  }
}
document.addEventListener('pointerdown', (e) => {
  if (!(e.target as Element).closest('.panel,#help,#tune')) showPanel()
})

function sliders(reset = false) {
  for (const key of ['power', 'speed', 'exposure'] as const) {
    const input = $<HTMLInputElement>(key)
    if (reset) input.value = input.defaultValue
    const value = input.valueAsNumber / 100
    scene[key] = value * (key === 'exposure' ? 0.93 : 1)
    document.querySelector('output[for="' + key + '"]')!.textContent =
      key === 'speed' ? value + '×' : input.value + '%'
  }
  wake()
}
$('settings').oninput = () => sliders()
$('reset-view').onclick = () => {
  Object.assign(scene, initialCamera)
  wake()
}
$('reset').onclick = () => {
  wax.reset()
  accumulated = 0
  Object.assign(scene, initialCamera)
  sliders(true)
  choose(0)
  setPaused(paused)
}
function conceal(value: boolean) {
  showPanel()
  ui.classList.toggle('concealed', value)
  ui.inert = value
  if (value) canvas.focus({ preventScroll: true })
}
let idleTimer = 0
function reveal() {
  clearTimeout(idleTimer)
  if (ui.inert) conceal(false)
  if (document.fullscreenElement) {
    idleTimer = window.setTimeout(() => {
      if (document.fullscreenElement && !ui.querySelector('.panel:not([hidden]), button:hover'))
        conceal(true)
    }, 2500)
  }
}
function fullscreenChanged() {
  const full = !!document.fullscreenElement
  $('expand').classList.toggle('full', full)
  $('expand').setAttribute(
    'aria-label',
    ($('expand').dataset.tip = full ? 'Exit fullscreen' : 'Enter fullscreen'),
  )
  reveal()
  wake()
}
$('expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (document.fullscreenEnabled) await document.documentElement.requestFullscreen()
    else conceal(true)
  } catch {
    // Some embedded browsers advertise fullscreen but reject the request.
    $('expand').setAttribute('aria-label', ($('expand').dataset.tip = 'Hide controls'))
    conceal(true)
  }
}
if (!document.fullscreenEnabled) {
  $('expand').setAttribute('aria-label', ($('expand').dataset.tip = 'Hide controls'))
}
document.addEventListener('fullscreenchange', fullscreenChanged)
document.addEventListener('pointermove', () => {
  if (document.fullscreenElement) reveal()
})
document.addEventListener('pointerdown', reveal)
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const key = event.key.toLowerCase()
  if (key === 'escape') conceal(false)
  if (key === 'c') conceal(!ui.inert)
  if (key === 'h' || key === '?') {
    if (ui.inert) conceal(false)
    $('help').click()
  }
  if (key === 'f') {
    if (ui.inert && !document.fullscreenElement) conceal(false)
    else $('expand').click()
  }
  if (key === ' ' && !(event.target instanceof HTMLButtonElement)) {
    event.preventDefault()
    if (!event.repeat) setPaused(!paused)
  }
  if (/^[1-5]$/.test(key)) choose(Number(key) - 1)
})
function start() {
  try {
    gpu = renderer(canvas)
    lost = false
    $('error').hidden = true
    ui.hidden = false
    time = 0
    wake()
  } catch (error) {
    console.error(error)
    lost = true
    cancelAnimationFrame(frameId)
    frameId = 0
    $('error').hidden = false
    ui.hidden = true
  }
}
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault()
  lost = true
  cancelAnimationFrame(frameId)
  frameId = 0
})
canvas.addEventListener('webglcontextrestored', start)
window.addEventListener('resize', wake)
document.addEventListener('visibilitychange', () => {
  time = 0
  if (!document.hidden) wake()
})
sliders()
setPaused(paused)
choose(0)
start()

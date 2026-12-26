import { mkdirSync } from 'node:fs'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { existsSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

const bundle = await build({
  entryPoints: ['src/physics.ts', 'src/render.ts'],
  bundle: true,
  write: false,
  outdir: 'out',
  loader: { '.glsl': 'text' },
  globalName: 'LumaModule',
})
const browser = await chromium.launch({
  channel: existsSync(chromium.executablePath()) ? 'chromium' : 'chrome',
  args: ['--enable-gpu'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 })
  const html = readFileSync('dist/index.html', 'utf8')
  await page.setContent(html.replace(/<script>[\s\S]*?<\/script>/, ''))
  for (const file of bundle.outputFiles)
    await page.addScriptTag({ content: file.text + ';Object.assign(window,LumaModule)' })
  await page.addStyleTag({
    content: `
 #ui > :not(header), header > :not(.brand){display:none}
 header {left:140px;top:194px;display:block}
 .brand {font-size:148px;letter-spacing:-9px;gap:24px;line-height:1.2}
 .brand svg {width:123px;height:140px}
 header:after {content:"An interactive 3D lava lamp";display:block;font-size:35px;letter-spacing:-1px;margin:14px 0 0 8px;color:#f4e1dc}
 canvas{width:1760px;height:680px}
 `,
  })
  await page.evaluate(async () => {
    const canvas = document.querySelector('canvas')
    const wax = new Wax(),
      gpu = renderer(canvas)
    const scene = { power: 1, exposure: 0.93, yaw: 0, pitch: 0.078, zoom: 1.04, palette: 0 }
    window.paint = () => gpu.draw(wax, scene, 0)
    gpu.resize(1760, 680, 2)
    paint()
    await document.fonts.ready
    const blend = structuredClone(palettes[0])
    scene.palette = palettes.push(blend) - 1
    const sequence = [0, 2, 3, 1]
    window.capture = (frame) => {
      if (frame === 0) {
        canvas.style.cssText = 'width:1080px;height:1460px'
        gpu.resize(1080, 1460, 1.5)
      }
      const i = Math.floor(frame / 60)
      const u = Math.min(1, ((frame % 60) + 1) / 10)
      const t = u * u * (3 - 2 * u)
      for (const key of ['glow', 'hot', 'dye', 'room']) {
        const a = palettes[sequence[Math.max(0, i - 1)]][key],
          b = palettes[sequence[i]][key]
        blend[key] = a.map((v, k) => v + (b[k] - v) * t)
      }
      scene.yaw = 0.23 * Math.sin(frame / 51)
      paint()
      wax.step(1)
      wax.step(1)
      return canvas.toDataURL('image/jpeg', 0.98).split(',')[1]
    }
  })
  if (!process.argv.includes('--video-only')) {
    for (const [file, height, y] of [
      ['share.png', 630, 0],
      ['share-x.png', 600, 15],
    ]) {
      await page.screenshot({
        path: 'dist/' + file,
        clip: { x: 0, y, width: 1200, height },
        scale: 'css',
      })
    }
  }
  if (process.argv.includes('--video-only')) {
    mkdirSync('media', { recursive: true })
    const ff = spawn(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        '30',
        '-c:v',
        'mjpeg',
        '-i',
        'pipe:0',
        '-vf',
        'scale=1080:1460:flags=lanczos:out_color_matrix=bt709:out_range=tv,crop=1080:1350:0:0,format=yuv420p',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '16',
        '-movflags',
        '+faststart',
        'media/luma.mp4',
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
    const done = once(ff, 'close')
    for (let i = 0; i < 240; i++) {
      const frame = Buffer.from(await page.evaluate((i) => capture(i), i), 'base64')
      if (!ff.stdin.write(frame)) await once(ff.stdin, 'drain')
    }
    ff.stdin.end()
    if ((await done)[0]) throw Error('MP4 encoding failed')
  }
} finally {
  await browser.close()
}

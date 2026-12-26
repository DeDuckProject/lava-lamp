import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { PNG } from 'pngjs'

const url = new URL('../dist/index.html', import.meta.url).href
const render = async (p) =>
  p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )

test('standalone WebGL and controls in Chromium', { timeout: 45000 }, async (t) => {
  const browser = await chromium.launch({
    channel: existsSync(chromium.executablePath()) ? 'chromium' : 'chrome',
    args: ['--enable-gpu'],
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 960, height: 800 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  await page.goto(url)
  await render(page)
  assert.deepEqual(errors, [])
  assert.equal(await page.isVisible('#error'), false)
  assert.equal(await page.getAttribute('#pause', 'aria-label'), 'Play')
  const social = page.getByRole('navigation', { name: 'Social profiles' })
  assert.deepEqual(await social.locator('a').evaluateAll((links) => links.map((a) => a.href)), [
    'https://x.com/QuantumYakar',
    'https://bsky.app/profile/quantumyakar.bsky.social',
    'https://github.com/DeDuckProject',
    'https://www.linkedin.com/in/iftach-yakar-1511b344/',
  ])
  const shot = async () => {
    await render(page)
    return page.screenshot({ clip: { x: 405, y: 170, width: 150, height: 335 } })
  }
  const initial = await shot()
  const { data } = PNG.sync.read(initial)
  let red = 0,
    dark = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 200 && data[i + 2] < 110) red++
    if (data[i] < 130) dark++
  }
  assert.ok(red > 3000 && dark > 2000, 'frame should contain illuminated wax and dark liquid')
  assert.ok(initial.equals(await shot()), 'paused frames must be stable')

  await page.keyboard.press('4')
  assert.equal(await page.getAttribute('[aria-label="Lagoon"]', 'aria-pressed'), 'true')
  const lagoon = await shot()
  assert.ok(!initial.equals(lagoon))
  await page.mouse.move(130, 205)
  await page.mouse.down()
  await page.mouse.move(359, 380, { steps: 5 })
  await page.mouse.up()
  assert.ok(!lagoon.equals(await shot()), 'orbit should change the view')
  await page.mouse.wheel(0, -300)
  await page.click('#tune')
  await page.locator('#speed').press('End')
  assert.equal(await page.locator('output[for="speed"]').textContent(), '3×')
  await page.locator('#power').press('Home')
  await page.locator('#exposure').press('ArrowLeft')
  await page.click('#reset')
  await page.click('#tune')
  assert.equal(await page.inputValue('#power'), '100')
  assert.ok(initial.equals(await shot()), 'reset must restore the first frame')

  await page.click('#pause')
  await page.mouse.move(450, 397)
  await page.mouse.down()
  await page.mouse.move(510, 245, { steps: 9 })
  await page.mouse.up()
  await page.click('#pause')
  assert.ok(!initial.equals(await shot()), 'simulation should advance')
  await page.keyboard.press('h')
  assert.ok(await page.isVisible('#guide'))
  await page.keyboard.press('Escape')
  assert.equal(await page.isVisible('#guide'), false)
  await page.keyboard.press('c')
  assert.ok(await page.locator('#ui').evaluate((el) => el.inert))
  await page.keyboard.press('c')
  await page.click('#expand')
  await page.waitForFunction(() => !!document.fullscreenElement || document.querySelector('#ui').inert)
  if (await page.evaluate(() => !!document.fullscreenElement)) {
    await page.click('#expand')
  } else {
    await page.mouse.click(36, 235)
  }
  await page.waitForFunction(() => !document.fullscreenElement && !document.querySelector('#ui').inert)
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [667, 375],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await render(page)
    assert.ok(
      await social.evaluate((nav) =>
        [...nav.children].every((a) => {
          const { x, y, width, height } = a.getBoundingClientRect()
          return (
            x >= 0 &&
            x + width <= innerWidth &&
            a.target === '_blank' &&
            a.relList.contains('noopener') &&
            a.contains(document.elementFromPoint(x + width / 2, y + height / 2))
          )
        }),
      ),
    )
    const box = await page.locator('.dock').boundingBox()
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height)
    assert.equal(await page.locator('canvas').evaluate((c) => c.getContext('webgl2').getError()), 0)
  }
  assert.deepEqual(errors, [])
})

test(
  'touch pinch zooms the paused lamp and double-tap restores the view',
  { timeout: 30000 },
  async (t) => {
    const browser = await chromium.launch({
      channel: existsSync(chromium.executablePath()) ? 'chromium' : 'chrome',
      args: ['--enable-gpu'],
    })
    t.after(() => browser.close())
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    await page.goto(url)
    await render(page)
    const shot = async () => {
      await render(page)
      return page.screenshot({ clip: { x: 70, y: 102, width: 250, height: 540 } })
    }
    const start = await shot()
    const cdp = await page.context().newCDPSession(page)
    const send = (type, d) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: d
          ? [
              { x: 195 - d, y: 430, id: 1 },
              { x: 195 + d, y: 430, id: 2 },
            ]
          : [],
      })
    await send('touchStart', 60)
    await send('touchMove', 90)
    await send('touchMove', 120)
    await send('touchEnd', 0)
    assert.ok(!(await shot()).equals(start))
    await page.touchscreen.tap(25, 322)
    await page.touchscreen.tap(25, 322)
    assert.ok((await shot()).equals(start))
  },
)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({ entryPoints: ['src/physics.ts'], format: 'esm', write: false })
const { Wax, dt, radiusAt, floor, ceiling } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
)

function checkState(wax, count) {
  assert.equal(wax.count, count)
  for (let i = 0; i < count; i++) {
    const { x, y, z, heat } = wax
    assert.ok(y[i] > floor && y[i] < ceiling)
    assert.ok(x[i] ** 2 + z[i] ** 2 < radiusAt(y[i]) ** 2)
    assert.ok(heat[i] >= 0 && heat[i] <= 1)
  }
}
test('wax stays inside the glass and keeps circulating for two simulated minutes', () => {
  const wax = new Wax()
  const count = wax.count
  let up = 0,
    down = 0
  for (let step = 1; step <= 120 / dt; step++) {
    wax.step(1)
    if (step % 80 === 0) checkState(wax, count)
    if (step > 60 / dt) {
      for (let i = 0; i < count; i++) {
        if (wax.y[i] > 0 && wax.y[i] - dt * wax.vy[i] <= 0) up++
        if (wax.y[i] < 0 && wax.y[i] - dt * wax.vy[i] >= 0) down++
      }
    }
  }
  assert.ok(up > count * 0.5 && down > count * 0.5, 'both flows must persist after the first minute')
})

test('heater changes the energy of the wax, reset restores the initial condition', () => {
  const cold = new Wax(),
    hot = new Wax()
  const initial = hot.vertices().slice()
  for (let i = 0; i < 120; i++) {
    cold.step(0)
    hot.step(2)
  }
  const energy = (w) => w.heat.reduce((a, b) => a + b)
  assert.ok(energy(hot) > energy(cold) + 30)
  hot.reset()
  assert.deepEqual(hot.vertices(), initial)
})

test('the same grab pulls a drop along, survives rapid reversals and conserves particles', () => {
  const wax = new Wax(),
    count = wax.count
  const handle = { x: -0.28, y: -0.6, z: 0, strength: 74 }
  const selected = []
  for (let i = 0; i < count; i++)
    if (Math.hypot(wax.x[i] - handle.x, wax.y[i] - handle.y, wax.z[i]) < 0.25) selected.push(i)
  assert.ok(selected.length > 10)
  wax.step(1, handle)
  handle.y = 0.42
  for (let i = 0; i < 56; i++) wax.step(1, handle)
  const mean = selected.reduce((s, i) => s + wax.y[i], 0) / selected.length
  assert.ok(mean > -0.04, 'the selected group should follow the drag')
  for (let i = 0; i < 600; i++) {
    handle.x = 0.66 * Math.cos(i * 0.11)
    handle.y = 1.72 * Math.sin(i * 0.12)
    wax.step(2, handle)
    if (i % 10 === 0) checkState(wax, count)
  }
})

test('render interpolation is continuous across fixed physics ticks', () => {
  const wax = new Wax()
  const before = wax.vertices().slice()
  wax.step(1)
  const after = wax.vertices().slice()
  const mid = wax.vertices(0.5)
  for (let i = 0; i < mid.length; i++) {
    if (i % 4 !== 3) assert.ok(Math.abs(mid[i] - (before[i] + after[i]) * 0.5) < 1e-6)
  }
})

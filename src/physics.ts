// Lengths are in scene units. The fluid occupies the space between the heater
// and the meniscus. The shoulder is a second, steeper section of the bottle.
export const floor = -1.77
export const ceiling = 2.08
export function radiusAt(y: number) {
  return Math.min(0.978 - 0.137 * (y + 1.34), 0.978 + 0.405 * (y + 1.34))
}

const spacing = 0.118
const h = 0.24
const h2 = h * h
const mass = spacing ** 3
const w0 = (315 / (64 * Math.PI * h ** 3)) * mass
const capacity = 1600
export const dt = 1 / 80

export interface Grab {
  x: number
  y: number
  z: number
  strength: number
}

function randomGenerator(state: number) {
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) | 0
    return (state >>> 0) / 4294967296
  }
}

// Weakly compressible SPH. Use a linked cell list and evaluate each
// interacting pair once. Pressure, attraction, heat and momentum exchange
// are equal and opposite within a pair.
export class Wax {
  count = 0
  time = 0
  x = new Float32Array(capacity)
  y = new Float32Array(capacity)
  z = new Float32Array(capacity)
  // Components keep the bulk heat exchange local after a drop splits.
  private group = new Uint16Array(capacity)
  private energy = new Float32Array(capacity)
  private size = new Uint16Array(capacity)
  private previous = new Float32Array(capacity * 3)
  private held?: Grab
  private grip = new Float32Array(capacity)
  private phase = new Uint8Array(capacity)
  heat = new Float32Array(capacity)
  vx = new Float32Array(capacity)
  vy = new Float32Array(capacity)
  vz = new Float32Array(capacity)
  private ax = new Float32Array(capacity)
  private ay = new Float32Array(capacity)
  private az = new Float32Array(capacity)
  private dh = new Float32Array(capacity)
  private rho = new Float32Array(capacity)
  private head = new Int32Array(16 * 16 * 24)
  private next = new Int32Array(capacity)
  private pairI = new Uint16Array(capacity * 48)
  private pairJ = new Uint16Array(capacity * 48)
  private distances = new Float32Array(capacity * 48)
  private neighbors = new Int32Array(27)
  readonly packed = new Float32Array(capacity * 4)

  constructor() {
    let n = 0
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++)
        for (let x = -1; x <= 1; x++) this.neighbors[n++] = x + z * 16 + y * 256
    this.reset()
  }

  reset() {
    this.count = this.time = 0
    this.held = undefined
    const random = randomGenerator(8128)
    // Start with a hot lamp halfway through its convection cycle. These
    // volumes seed particles only. There are no prescribed paths or emitters.
    // The phase label approximates a carrier-fluid film that resists
    // immediate coalescence when two separate drops touch.
    const drops = [
      // x, y, z, radii, temperature, vertical velocity
      [-0.2, -1.36, 0.04, 0.35, 0.39, 0.35, 0.76, 0.13],
      [-0.3, -1.03, 0.05, 0.23, 0.45, 0.24, 0.69, 0.24],
      [-0.27, -0.57, 0.08, 0.405, 0.48, 0.398, 0.73, 0.28],
      [0.45, -0.89, 0.18, 0.213, 0.22, 0.21, 0.26, -0.22],
      [0.4, 0.085, 0.1, 0.249, 0.255, 0.248, 0.34, -0.16],
      [-0.37, 0.256, 0.03, 0.177, 0.177, 0.177, 0.64, 0.14],
      [0.04, 0.715, -0.08, 0.228, 0.35, 0.22, 0.59, 0.21],
      [0.07, 1.045, -0.04, 0.366, 0.405, 0.351, 0.58, 0.16],
      [-0.25, 1.78, 0.02, 0.192, 0.2, 0.2, 0.23, -0.2],
      [0.245, 2.07, -0.01, 0.27, 0.175, 0.31, 0.3, -0.08],
    ]
    for (let j = 0; j < 42; j++)
      for (let k = -10; k <= 10; k++)
        for (let i = -10; i <= 10; i++) {
          // Close-packed layers, jittered to break symmetry.
          const s = spacing * 1.115
          const a = s * (i + (k & 1) * 0.5 + (j & 1) * 0.5 + 0.13 * (random() - 0.5))
          const b = floor + 0.048 + s * (j * 0.8164966 + 0.1 * (random() - 0.5))
          const c = s * (0.8660254 * k + (j & 1) * 0.288675 + 0.13 * (random() - 0.5))
          if (b > ceiling - 0.03 || Math.hypot(a, c) > radiusAt(b) - 0.06) continue
          let temp = b < -1.45 - 0.08 * a ? 0.32 + 0.18 * random() : 0
          let velocity = 0,
            phase = a > 0 ? 1 : 3,
            drop = 0
          for (const [x, y, z, rx, ry, rz, t, v] of drops) {
            drop++
            if (((a - x) / rx) ** 2 + ((b - y) / ry) ** 2 + ((c - z) / rz) ** 2 < 1) {
              phase = drop <= 3 ? 2 : drop === 8 ? 7 : drop
              temp = t
              velocity = v
            }
          }
          if (!temp) continue
          const idx = this.count++
          this.phase[idx] = phase
          this.x[idx] = a
          this.y[idx] = b
          this.z[idx] = c
          this.vx[idx] = 0
          this.vy[idx] = velocity
          this.vz[idx] = 0
          this.heat[idx] = temp + 0.035 * (random() - 0.5)
        }
  }

  // Interleaved vertex data for splatting the continuous density field.
  vertices(lag = 0) {
    if (!this.time) lag = 0
    for (let i = 0; i < this.count; i++) {
      this.packed[4 * i + 0] = this.x[i] * (1 - lag) + this.previous[3 * i + 0] * lag
      this.packed[4 * i + 1] = this.y[i] * (1 - lag) + this.previous[3 * i + 1] * lag
      this.packed[4 * i + 2] = this.z[i] * (1 - lag) + this.previous[3 * i + 2] * lag
      this.packed[4 * i + 3] = this.heat[i]
    }
    return this.packed.subarray(0, 4 * this.count)
  }

  private root(i: number) {
    while (this.group[i] !== i) {
      this.group[i] = this.group[this.group[i]]
      i = this.group[i]
    }
    return i
  }

  private findPairs() {
    const { count, x, y, z, rho, head, next, neighbors, pairI, pairJ, distances } = this
    head.fill(-1)
    rho.fill(w0, 0, count)
    let pairs = 0
    for (let i = 0; i < count; i++) {
      this.group[i] = i
      const cell = ((8 + x[i] / h) | 0) + ((8 + z[i] / h) | 0) * 16 + ((10 + y[i] / h) | 0) * 256
      for (let n = 0; n < 27; n++) {
        for (let j = head[cell + neighbors[n]]; j >= 0; j = next[j]) {
          const dx = x[j] - x[i],
            dy = y[j] - y[i],
            dz = z[j] - z[i]
          const r2 = dx * dx + dy * dy + dz * dz
          if (r2 >= h2) continue
          if (this.phase[i] === this.phase[j] && r2 < 0.0324) {
            const a = this.root(i),
              b = this.root(j)
            if (a !== b) this.group[a] = b
          }
          const w = 1 - r2 / h2,
            d = w * w * w * w0
          rho[i] += d
          rho[j] += d
          pairI[pairs] = i
          pairJ[pairs] = j
          distances[pairs++] = Math.sqrt(r2)
        }
      }
      next[i] = head[cell]
      head[cell] = i
    }
    return pairs
  }

  step(power: number, grab?: Grab) {
    const { count, x, y, z, vx, vy, vz, heat, ax, ay, az, dh, rho, pairI, pairJ, distances } = this
    const pairs = this.findPairs()
    const { energy, size, group } = this
    energy.fill(0)
    size.fill(0)
    for (let i = 0; i < count; i++) {
      group[i] = this.root(i)
      energy[group[i]] += heat[i]
      size[group[i]]++
      if (grab && grab !== this.held) {
        const r2 = (x[i] - grab.x) ** 2 + (y[i] - grab.y) ** 2 + (z[i] - grab.z) ** 2
        this.grip[i] = Math.exp(-4.5 * r2)
      }
    }
    this.held = grab
    const hx = 0.28 * Math.sin(this.time * 0.47),
      hz = 0.28 * Math.cos(this.time * 0.39)
    const rollX = 0.53 * Math.cos(this.time * 0.35),
      rollZ = 0.49 * Math.sin(this.time * 0.29)
    for (let i = 0; i < count; i++) {
      const r2 = x[i] * x[i] + z[i] * z[i]
      const center = Math.exp(-r2 * 4)
      const focus = (x[i] - hx) ** 2 + (z[i] - hz) ** 2
      const heater = Math.exp(-(y[i] - floor) * 6 - 6 * focus)
      const cooler = Math.exp((y[i] - ceiling) * 5.1)
      const wall = Math.min(1, r2 / radiusAt(y[i]) ** 2)
      // Energy enters at the center of the metal plate. Cool carrier fluid
      // returns down the sides, removing heat even on the upward journey.
      dh[i] = power * 2.15 * heater * (1 - heat[i]) - (0.002 + 0.009 * wall + 1.5 * cooler) * heat[i]
      dh[i] += 1.5 * (energy[group[i]] / size[group[i]] - heat[i])
      const drag = 2.5 + wall
      ax[i] = -drag * vx[i] + rollX * (heat[i] - 0.48) - z[i] * 0.24
      az[i] = -drag * vz[i] + rollZ * (heat[i] - 0.48) + x[i] * 0.24
      ay[i] = 6.4 * (heat[i] - 0.48) - drag * vy[i] + 0.62 * power * (center - 0.36)
      if (grab) {
        const dx = grab.x - x[i],
          dy = grab.y - y[i],
          dz = grab.z - z[i]
        // The grab follows the same material, with additional local
        // entrainment as the pointer moves through the carrier liquid.
        const r2 = dx * dx + dy * dy + dz * dz
        const influence = 0.77 * this.grip[i] + 0.54 * Math.exp(-3.1 * r2)
        const pull = (grab.strength * influence) / Math.sqrt(1 + 3 * r2)
        const damp = 7 * influence
        ax[i] += pull * dx - damp * vx[i]
        ay[i] += pull * dy - damp * vy[i]
        az[i] += pull * dz - damp * vz[i]
      }
      // Equation of state with tensile instability suppressed.
      rho[i] = Math.max(0, rho[i] - 0.94) * 18
    }
    for (let k = 0; k < pairs; k++) {
      const i = pairI[k],
        j = pairJ[k],
        r = distances[k]
      const u = 1 - r / h
      const w = u * u
      const diffusion = (this.phase[i] === this.phase[j] ? 0.28 : 0.002) * w * (heat[j] - heat[i])
      dh[i] += diffusion
      dh[j] -= diffusion
      // Spiky pressure gradient, short-range repulsion, cohesive surface
      // force and viscosity. The cohesion kernel vanishes at the cutoff.
      const f =
        ((this.phase[i] === this.phase[j] ? 4.1 : -2.5) * u * (1 - u) -
          (rho[i] + rho[j]) * w -
          Math.max(0, 0.112 - r) * 200) /
        (r + 1e-5)
      const mu = 2.5 * w
      const fx = f * (x[j] - x[i]) + mu * (vx[j] - vx[i])
      const fy = f * (y[j] - y[i]) + mu * (vy[j] - vy[i])
      const fz = f * (z[j] - z[i]) + mu * (vz[j] - vz[i])
      ax[i] += fx
      ax[j] -= fx
      ay[i] += fy
      ay[j] -= fy
      az[i] += fz
      az[j] -= fz
    }
    for (let i = 0; i < count; i++) {
      this.previous[3 * i] = x[i]
      this.previous[3 * i + 1] = y[i]
      this.previous[3 * i + 2] = z[i]
      heat[i] += dh[i] * dt
      vx[i] += ax[i] * dt
      vy[i] += ay[i] * dt
      vz[i] += az[i] * dt
      x[i] += vx[i] * dt
      y[i] += vy[i] * dt
      z[i] += vz[i] * dt
      // Slip boundaries, with the normal component of velocity removed.
      if (y[i] < floor + 0.044) {
        y[i] = floor + 0.044
        vy[i] = Math.max(0, vy[i])
      }
      if (y[i] > ceiling - 0.044) {
        y[i] = ceiling - 0.044
        vy[i] = Math.min(0, vy[i])
      }
      const rad = radiusAt(y[i]) - 0.058
      const rr = x[i] * x[i] + z[i] * z[i]
      if (rr > rad * rad) {
        const r = Math.sqrt(rr)
        const nx = x[i] / r,
          nz = z[i] / r,
          ny = y[i] > -1.34 ? 0.137 : -0.405
        const vn = Math.max(0, (vx[i] * nx + vy[i] * ny + vz[i] * nz) / (1 + ny * ny))
        x[i] = nx * rad
        z[i] = nz * rad
        vx[i] -= vn * nx
        vy[i] -= vn * ny
        vz[i] -= vn * nz
      }
    }
    this.time += dt
  }
}

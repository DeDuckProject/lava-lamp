import quad from './shaders/quad.vert.glsl'
import field from './shaders/field.glsl'
import spill from './shaders/spill.glsl'
import scene from './shaders/scene.glsl'
import splatVert from './shaders/splat.vert.glsl'
import splatFrag from './shaders/splat.frag.glsl'
import blur from './shaders/blur.glsl'
import post from './shaders/post.glsl'
import { fit } from './input'
import type { Wax } from './physics'

export const palettes = [
  {
    name: 'Solar',
    swatch: ['#ffed87', '#ff7834', '#ef2747'],
    glow: [1, 0.022, 0.001],
    hot: [1, 0.52, 0.048],
    dye: [0.227, 0.004, 0.034],
    room: [0.091, 0.028, 0.091],
  },
  {
    name: 'Rose',
    swatch: ['#ffe1cd', '#ff5498', '#be186d'],
    glow: [1, 0.018, 0.18],
    hot: [1, 0.5, 0.41],
    dye: [0.16, 0.004, 0.078],
    room: [0.1, 0.024, 0.082],
  },
  {
    name: 'Violet',
    swatch: ['#f9baff', '#aa75ff', '#6643eb'],
    glow: [0.32, 0.038, 1],
    hot: [1, 0.52, 1],
    dye: [0.033, 0.008, 0.23],
    room: [0.053, 0.029, 0.135],
  },
  {
    name: 'Lagoon',
    swatch: ['#b1fff6', '#28ceef', '#1263ef'],
    glow: [0.006, 0.55, 1],
    hot: [0.23, 1, 0.81],
    dye: [0.004, 0.046, 0.22],
    room: [0.017, 0.049, 0.112],
  },
  {
    name: 'Jade',
    swatch: ['#efffa7', '#4aeaac', '#009584'],
    glow: [0.015, 0.79, 0.36],
    hot: [0.77, 1, 0.27],
    dye: [0.002, 0.091, 0.089],
    room: [0.018, 0.078, 0.075],
  },
]

export interface Camera {
  yaw: number
  pitch: number
  zoom: number
}
export interface Settings extends Camera {
  exposure: number
  power: number
  palette: number
}

function program(gl: WebGL2RenderingContext, vert: string, frag: string) {
  const prog = gl.createProgram()!
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const shader = gl.createShader(kind)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) || 'Shader error')
    gl.attachShader(prog, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(prog) || 'Link error')
  const uniforms: Record<string, WebGLUniformLocation> = {}
  for (let i = 0; i < gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(prog, i)!
    uniforms[name] = gl.getUniformLocation(prog, name)!
  }
  return { prog, uniforms }
}

function context(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
  })
  if (!gl) throw new Error('WebGL 2 is unavailable')
  return gl
}

export function renderer(canvas: HTMLCanvasElement) {
  const gl = context(canvas)
  const hdr = !!gl.getExtension('EXT_color_buffer_float')
  const deposit = program(gl, splatVert, splatFrag)
  const trace = program(gl, quad, field + scene)
  const illumination = program(gl, quad, field + spill)
  const filter = program(gl, quad, blur)
  const composite = program(gl, quad, post)
  const points = gl.createVertexArray()
  gl.bindVertexArray(points)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
  gl.enableVertexAttribArray(0)
  gl.bindVertexArray(null)

  function target(width: number, height: number) {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, hdr ? gl.RGBA16F : gl.RGBA8, width, height)
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR)
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
    const fbo = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('Framebuffer allocation failed')
    return { texture, fbo, width, height }
  }
  type Target = ReturnType<typeof target>
  const density = target(512, 1024)
  const irradiance = target(256, 64)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
  const levels: Target[] = []
  function bind(t: Target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo)
    gl.viewport(0, 0, t.width, t.height)
  }
  function input(t: Target, i = 0) {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, t.texture)
  }
  gl.useProgram(composite.prog)
  for (let i = 0; i < 6; i++) gl.uniform1i(composite.uniforms['uBlur' + i], i + 1)
  gl.blendFunc(gl.ONE, gl.ONE)
  return {
    resize(w: number, h: number, quality: number) {
      const scale = Math.min(devicePixelRatio, quality, Math.sqrt(3_800_000 / (w * h)))
      const width = Math.max(1, Math.round(w * scale)),
        height = Math.max(1, Math.round(h * scale))
      if (width === canvas.width && height === canvas.height && levels.length) return
      canvas.width = width
      canvas.height = height
      for (const t of levels) {
        gl.deleteTexture(t.texture)
        gl.deleteFramebuffer(t.fbo)
      }
      levels.length = 0
      for (let i = 0; i <= 6; i++) levels.push(target(Math.max(1, width >> i), Math.max(1, height >> i)))
    },
    draw(wax: Wax, s: Settings, lag: number) {
      bind(density)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.useProgram(deposit.prog)
      gl.bindVertexArray(points)
      gl.bufferData(gl.ARRAY_BUFFER, wax.vertices(lag), gl.DYNAMIC_DRAW)
      gl.enable(gl.BLEND)
      gl.drawArraysInstanced(gl.POINTS, 0, wax.count, 21)
      gl.disable(gl.BLEND)
      gl.bindVertexArray(null)

      bind(irradiance)
      gl.useProgram(illumination.prog)
      input(density)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      bind(levels[0])
      gl.useProgram(trace.prog)
      input(density)
      input(irradiance, 1)
      const u = trace.uniforms,
        palette = palettes[s.palette]
      gl.uniform1i(u.uSpill, 1)
      gl.uniform2f(u.uResolution, canvas.width, canvas.height)
      gl.uniform1f(u.uYaw, s.yaw)
      gl.uniform1f(u.uPitch, s.pitch)
      const { center, focal } = fit(canvas.clientWidth, canvas.clientHeight)
      gl.uniform1f(u.uCenter, center)
      gl.uniform1f(u.uFocal, s.zoom * focal)
      gl.uniform1f(u.uPower, s.power)
      gl.uniform3fv(u.uGlow, palette.glow)
      gl.uniform3fv(u.uHot, palette.hot)
      gl.uniform3fv(u.uDye, palette.dye)
      gl.uniform3fv(u.uRoom, palette.room)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      gl.useProgram(filter.prog)
      for (let i = 1; i < levels.length; i++) {
        bind(levels[i])
        input(levels[i - 1])
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.useProgram(composite.prog)
      levels.forEach(input)
      gl.uniform1f(composite.uniforms.uExposure, s.exposure)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
  }
}

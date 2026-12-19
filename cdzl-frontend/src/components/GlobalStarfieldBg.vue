<!--
  全局星辰背景
  轻量版，用于所有页面的背景装饰
  包含：星云渐变底色、背景星（视差+闪烁）、吸积盘粒子、流星+彗星、鼠标涟漪
-->
<template>
  <canvas ref="canvasRef" class="global-starfield-bg" @mousemove="onMouseMove"></canvas>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'

const canvasRef = ref<HTMLCanvasElement | null>(null)
let animFrame: number | null = null
let detachResize: (() => void) | undefined
let lastTime = 0

// 鼠标位置
let mouseX = -999
let mouseY = -999

// 背景星
interface BgStar {
  baseX: number
  baseY: number
  r: number
  alpha: number
  speed: number
  phase: number
  layer: number
}
const bgStars: BgStar[] = []

// 吸积盘粒子
interface AccParticle {
  angle: number
  dist: number
  size: number
  alpha: number
  hue: number
  speed: number
}
const accParticles: AccParticle[] = []

// 流星/彗星
interface Meteor {
  x: number
  y: number
  vx: number
  vy: number
  length: number
  alpha: number
  life: number
  isComet: boolean
  trail: { x: number; y: number }[]
  color: { r: number; g: number; b: number }
}
const meteors: Meteor[] = []

// 涟漪
interface Ripple {
  x: number
  y: number
  radius: number
  maxRadius: number
  alpha: number
}
const ripples: Ripple[] = []

function onMouseMove(e: MouseEvent) {
  mouseX = e.clientX
  mouseY = e.clientY
}

function initStars(W: number, H: number) {
  bgStars.length = 0
  for (let i = 0; i < 120; i++) {
    const layer = i < 40 ? 0 : i < 90 ? 1 : 2
    const layerMul = layer === 0 ? 0.4 : layer === 1 ? 0.8 : 1.4
    bgStars.push({
      baseX: Math.random() * W,
      baseY: Math.random() * H,
      r: (Math.random() * 0.7 + 0.2) * layerMul,
      alpha: (Math.random() * 0.25 + 0.1) * layerMul,
      speed: Math.random() * 0.0003 + 0.0001,
      phase: Math.random() * Math.PI * 2,
      layer
    })
  }
}

function initAccParticles() {
  accParticles.length = 0
  const hues = [20, 30, 200, 220, 270, 280]
  for (let i = 0; i < 80; i++) {
    accParticles.push({
      angle: Math.random() * Math.PI * 2,
      dist: 0.2 + Math.random() * 0.8,
      size: Math.random() * 2 + 0.5,
      alpha: Math.random() * 0.4 + 0.15,
      hue: hues[Math.floor(Math.random() * hues.length)] + Math.random() * 20,
      speed: 0.00008 + Math.random() * 0.0002
    })
  }
}

function draw(c: CanvasRenderingContext2D, W: number, H: number, t: number, dt: number) {
  c.clearRect(0, 0, W, H)

  const parallaxX = (mouseX - W / 2) / W
  const parallaxY = (mouseY - H / 2) / H
  const farX = parallaxX * -6
  const farY = parallaxY * -6
  const midX = parallaxX * -12
  const midY = parallaxY * -12
  const nearX = parallaxX * -20
  const nearY = parallaxY * -20

  // 背景星
  for (const star of bgStars) {
    const ox = star.layer === 0 ? farX : star.layer === 1 ? midX : nearX
    const oy = star.layer === 0 ? farY : star.layer === 1 ? midY : nearY
    const sx = star.baseX + ox
    const sy = star.baseY + oy
    const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed * 10 + star.phase)
    c.beginPath()
    c.arc(sx, sy, star.r, 0, Math.PI * 2)
    c.fillStyle = `rgba(255,255,255,${star.alpha * twinkle})`
    c.fill()

    // 近层星加光晕
    if (star.layer === 2 && star.r > 0.7) {
      const glowR = star.r * 3
      const glow = c.createRadialGradient(sx, sy, 0, sx, sy, glowR)
      glow.addColorStop(0, `rgba(200, 220, 255, ${star.alpha * twinkle * 0.15})`)
      glow.addColorStop(1, 'transparent')
      c.beginPath()
      c.arc(sx, sy, glowR, 0, Math.PI * 2)
      c.fillStyle = glow
      c.fill()
    }
  }

  // 中心吸积盘光晕
  const centerX = W / 2
  const centerY = H / 2
  const glowPulse = 1 + 0.15 * Math.sin(t * 0.001)
  const glowRadius = Math.min(W, H) * 0.15 * glowPulse
  const centerGlow = c.createRadialGradient(centerX, centerY, 0, centerX, centerY, glowRadius)
  centerGlow.addColorStop(0, 'rgba(80, 50, 120, 0.15)')
  centerGlow.addColorStop(0.4, 'rgba(50, 30, 100, 0.08)')
  centerGlow.addColorStop(1, 'transparent')
  c.beginPath()
  c.arc(centerX, centerY, glowRadius, 0, Math.PI * 2)
  c.fillStyle = centerGlow
  c.fill()

  // 吸积盘粒子
  const accR = Math.min(W, H) * 0.2
  c.globalCompositeOperation = 'lighter'
  for (const p of accParticles) {
    p.angle += p.speed * dt
    const px = centerX + Math.cos(p.angle) * accR * p.dist
    const py = centerY + Math.sin(p.angle) * accR * p.dist * 0.3
    c.globalAlpha = p.alpha
    c.fillStyle = `hsl(${p.hue}, 100%, 70%)`
    c.beginPath()
    c.arc(px, py, p.size, 0, Math.PI * 2)
    c.fill()

    if (p.size > 1.2) {
      const gR = p.size * 3
      const g = c.createRadialGradient(px, py, 0, px, py, gR)
      g.addColorStop(0, `hsla(${p.hue}, 100%, 70%, ${p.alpha * 0.25})`)
      g.addColorStop(1, 'transparent')
      c.beginPath()
      c.arc(px, py, gR, 0, Math.PI * 2)
      c.fillStyle = g
      c.fill()
    }
  }
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'

  // 流星/彗星
  if (Math.random() < 0.005 && meteors.length < 3) {
    const isComet = Math.random() < 0.3
    const colors = [
      { r: 255, g: 255, b: 255 },
      { r: 180, g: 200, b: 255 },
      { r: 200, g: 180, b: 255 },
      { r: 180, g: 255, b: 240 },
    ]
    const col = colors[Math.floor(Math.random() * colors.length)]
    const speed = isComet ? 1.2 + Math.random() * 1.5 : 3 + Math.random() * 4
    const angle = Math.PI * 0.15 + Math.random() * Math.PI * 0.25
    meteors.push({
      x: Math.random() * W * 0.5,
      y: -20 + Math.random() * H * 0.15,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      length: isComet ? 160 + Math.random() * 150 : 80 + Math.random() * 80,
      alpha: 1,
      life: 0,
      isComet,
      trail: [],
      color: col
    })
  }

  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i]
    m.x += m.vx
    m.y += m.vy
    m.life++
    m.trail.push({ x: m.x, y: m.y })
    const maxTrail = m.isComet ? 50 : 20
    if (m.trail.length > maxTrail) m.trail.shift()

    m.alpha = Math.max(0, (m.isComet ? 0.8 : 0.85) - m.life * 0.008)
    if (m.y > H + 50 || m.x > W + 50 || m.alpha <= 0) {
      meteors.splice(i, 1)
      continue
    }

    const col = m.color

    // 尾迹
    if (m.trail.length >= 2) {
      for (let t = 1; t < m.trail.length; t++) {
        const progress = t / m.trail.length
        const a = m.alpha * progress * 0.5
        const w = (m.isComet ? 3 : 1.5) * progress
        c.beginPath()
        c.moveTo(m.trail[t - 1].x, m.trail[t - 1].y)
        c.lineTo(m.trail[t].x, m.trail[t].y)
        c.strokeStyle = `rgba(${col.r}, ${col.g}, ${col.b}, ${a})`
        c.lineWidth = w
        c.lineCap = 'round'
        c.stroke()
      }

      // 彗星模糊尾迹
      if (m.isComet) {
        c.beginPath()
        c.moveTo(m.trail[0].x, m.trail[0].y)
        for (let t = 1; t < m.trail.length; t++) {
          c.lineTo(m.trail[t].x, m.trail[t].y)
        }
        const blurGrad = c.createLinearGradient(
          m.trail[0].x, m.trail[0].y,
          m.trail[m.trail.length - 1].x, m.trail[m.trail.length - 1].y
        )
        blurGrad.addColorStop(0, 'transparent')
        blurGrad.addColorStop(0.5, `rgba(${col.r}, ${col.g}, ${col.b}, ${m.alpha * 0.1})`)
        blurGrad.addColorStop(1, `rgba(${col.r}, ${col.g}, ${col.b}, ${m.alpha * 0.3})`)
        c.strokeStyle = blurGrad
        c.lineWidth = 10
        c.lineCap = 'round'
        c.stroke()
      }
    }

    // 头部光晕
    const headSize = m.isComet ? 10 : 6
    const headGlow = c.createRadialGradient(m.x, m.y, 0, m.x, m.y, headSize * 2)
    headGlow.addColorStop(0, `rgba(255, 255, 255, ${m.alpha * 0.7})`)
    headGlow.addColorStop(0.3, `rgba(${col.r}, ${col.g}, ${col.b}, ${m.alpha * 0.4})`)
    headGlow.addColorStop(1, 'transparent')
    c.beginPath()
    c.arc(m.x, m.y, headSize * 2, 0, Math.PI * 2)
    c.fillStyle = headGlow
    c.fill()

    c.beginPath()
    c.arc(m.x, m.y, m.isComet ? 2.5 : 1.2, 0, Math.PI * 2)
    c.fillStyle = `rgba(255, 255, 255, ${m.alpha})`
    c.fill()
  }

  // 涟漪
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i]
    r.radius += 1.2
    r.alpha -= 0.012
    if (r.alpha <= 0 || r.radius >= r.maxRadius) {
      ripples.splice(i, 1)
      continue
    }
    c.beginPath()
    c.arc(r.x, r.y, r.radius, 0, Math.PI * 2)
    c.strokeStyle = `rgba(255, 255, 255, ${r.alpha * 0.25})`
    c.lineWidth = 0.8
    c.stroke()
  }
}

function addRipple(x: number, y: number) {
  if (ripples.length < 4 && Math.random() < 0.12) {
    ripples.push({
      x, y,
      radius: 0,
      maxRadius: 25 + Math.random() * 15,
      alpha: 0.3
    })
  }
}

let rippleThrottle = 0

onMounted(() => {
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const resize = () => {
    canvas.width = window.innerWidth
    canvas.height = window.innerHeight
    initStars(canvas.width, canvas.height)
  }
  resize()
  initAccParticles()

  const loop = (t: number) => {
    const dt = lastTime ? Math.min(t - lastTime, 50) : 16.67
    lastTime = t

    // 涟漪节流
    if (mouseX > 0 && t - rippleThrottle > 80) {
      addRipple(mouseX, mouseY)
      rippleThrottle = t
    }

    draw(ctx, canvas.width, canvas.height, t, dt)
    animFrame = requestAnimationFrame(loop)
  }
  animFrame = requestAnimationFrame(loop)

  window.addEventListener('resize', resize)
  detachResize = () => window.removeEventListener('resize', resize)
})

onUnmounted(() => {
  detachResize?.()
  if (animFrame !== null) cancelAnimationFrame(animFrame)
})
</script>

<style scoped>
.global-starfield-bg {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  z-index: 0;
  pointer-events: none;
}
</style>

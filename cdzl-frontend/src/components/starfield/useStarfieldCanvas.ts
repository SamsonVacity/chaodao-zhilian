import { ref, shallowRef } from 'vue'
import type { CanvasState, BgStar, ProductStar, Product } from './types'

const CONSTELLATION_MAX_DIST = 120
const CONSTELLATION_LINE_ALPHA = 0.06

export function useStarfieldCanvas() {
  const canvasRef = ref<HTMLCanvasElement | null>(null)
  const isCanvasReady = ref(false)

  const state: CanvasState = {
    ctx: null,
    W: 0,
    H: 0,
    mouseX: -999,
    mouseY: -999,
    needsHoverCheck: false,
  }

  let bgOffscreen: HTMLCanvasElement | null = null
  let bgOffCtx: CanvasRenderingContext2D | null = null
  let animFrame: number | null = null
  let lastTime = 0

  const bgStars: BgStar[] = []
  const productStars: ProductStar[] = []

  function initCanvas(products: Product[]) {
    const canvas = canvasRef.value
    if (!canvas) return
    state.ctx = canvas.getContext('2d')
    if (!state.ctx) return

    state.W = canvas.width = window.innerWidth
    state.H = canvas.height = window.innerHeight

    bgStars.length = 0
    for (let i = 0; i < 150; i++) {
      const layer = i < 60 ? 0 : i < 120 ? 1 : 2
      const layerMul = layer === 0 ? 0.5 : layer === 1 ? 1.0 : 1.8
      bgStars.push({
        x: Math.random() * state.W,
        y: Math.random() * state.H,
        baseX: Math.random() * state.W,
        baseY: Math.random() * state.H,
        r: (Math.random() * 0.8 + 0.2) * layerMul,
        alpha: (Math.random() * 0.3 + 0.15) * layerMul,
        speed: Math.random() * 0.0003 + 0.0001,
        phase: Math.random() * Math.PI * 2,
        inBand: false,
        layer
      })
    }

    productStars.length = 0
    products.forEach((product, index) => {
      const orbitRadius = Math.min(state.W, state.H) * 0.32 + (index % 3) * 30
      const orbitSpeed = 0.00015 + (index % 3) * 0.00003
      const tilt = index % 2 === 0 ? 1 : 0.85

      productStars.push({
        product,
        index,
        orbitRadius,
        orbitSpeed,
        orbitOffset: (index / products.length) * Math.PI * 2,
        tilt,
        size: product.size * 4 + 8,
        glowSize: product.size * 4 * 3,
        x: 0,
        y: 0,
        hovered: false,
        orbitPausedAt: null,
        pulsePhase: Math.random() * Math.PI * 2,
        _glowGrad: null,
        _coreGrad: null,
        _lastGradX: -1,
        _lastGradY: -1,
        _lastGradS: -1,
      })
    })

    bgOffscreen = document.createElement('canvas')
    bgOffscreen.width = state.W
    bgOffscreen.height = state.H
    bgOffCtx = bgOffscreen.getContext('2d')
    if (bgOffCtx) bgOffCtx.clearRect(0, 0, state.W, state.H)
  }

  function drawBackground(c: CanvasRenderingContext2D, t: number) {
    if (!bgOffscreen) return

    const parallaxX = (state.mouseX - state.W / 2) / state.W
    const parallaxY = (state.mouseY - state.H / 2) / state.H
    const farOffsetX = parallaxX * -8
    const farOffsetY = parallaxY * -8
    const midOffsetX = parallaxX * -16
    const midOffsetY = parallaxY * -16
    const nearOffsetX = parallaxX * -30
    const nearOffsetY = parallaxY * -30

    for (const star of bgStars) {
      if (star.layer !== 0) continue
      const sx = star.baseX + farOffsetX
      const sy = star.baseY + farOffsetY
      const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed * 10 + star.phase)
      c.beginPath()
      c.arc(sx, sy, star.r, 0, Math.PI * 2)
      c.fillStyle = `rgba(255,255,255,${star.alpha * twinkle})`
      c.fill()
    }

    for (const star of bgStars) {
      if (star.layer !== 1) continue
      const sx = star.baseX + midOffsetX
      const sy = star.baseY + midOffsetY
      const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed * 10 + star.phase)
      c.beginPath()
      c.arc(sx, sy, star.r, 0, Math.PI * 2)
      c.fillStyle = `rgba(255,255,255,${star.alpha * twinkle})`
      c.fill()
    }

    const centerX = state.W / 2 + midOffsetX * 0.5
    const centerY = state.H / 2 + midOffsetY * 0.5
    const radii = [Math.min(state.W, state.H) * 0.32, Math.min(state.W, state.H) * 0.35, Math.min(state.W, state.H) * 0.38]
    radii.forEach((r, i) => {
      c.beginPath()
      c.ellipse(centerX, centerY, r, r, 0, 0, Math.PI * 2)
      c.strokeStyle = `rgba(255,255,255,${0.04 + 0.02 * i})`
      c.lineWidth = 0.5
      c.stroke()
    })

    const nearStars = bgStars.filter(s => s.layer >= 1)
    c.lineWidth = 0.3
    for (let i = 0; i < nearStars.length; i++) {
      for (let j = i + 1; j < nearStars.length; j++) {
        const si = nearStars[i]
        const sj = nearStars[j]
        const sxi = si.baseX + (si.layer === 1 ? midOffsetX : nearOffsetX)
        const syi = si.baseY + (si.layer === 1 ? midOffsetY : nearOffsetY)
        const sxj = sj.baseX + (sj.layer === 1 ? midOffsetX : nearOffsetX)
        const syj = sj.baseY + (sj.layer === 1 ? midOffsetY : nearOffsetY)
        const dx = sxi - sxj
        const dy = syi - syj
        const dist = Math.sqrt(dx * dx + dy * dy)
        if (dist < CONSTELLATION_MAX_DIST) {
          const alpha = (1 - dist / CONSTELLATION_MAX_DIST) * CONSTELLATION_LINE_ALPHA
          c.strokeStyle = `rgba(255, 255, 255, ${alpha})`
          c.beginPath()
          c.moveTo(sxi, syi)
          c.lineTo(sxj, syj)
          c.stroke()
        }
      }
    }

    for (const star of bgStars) {
      if (star.layer !== 2) continue
      const sx = star.baseX + nearOffsetX
      const sy = star.baseY + nearOffsetY
      const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed * 10 + star.phase)
      c.beginPath()
      c.arc(sx, sy, star.r, 0, Math.PI * 2)
      c.fillStyle = `rgba(255,255,255,${star.alpha * twinkle})`
      c.fill()

      if (star.r > 0.8) {
        const glowR = star.r * 4
        const glow = c.createRadialGradient(sx, sy, 0, sx, sy, glowR)
        glow.addColorStop(0, `rgba(200, 220, 255, ${star.alpha * twinkle * 0.2})`)
        glow.addColorStop(1, 'transparent')
        c.beginPath()
        c.arc(sx, sy, glowR, 0, Math.PI * 2)
        c.fillStyle = glow
        c.fill()
      }
    }
  }

  function drawProductStar(star: ProductStar, t: number, c: CanvasRenderingContext2D) {
    const p = star.product
    const pulsePhase = Math.sin(t * 0.0015 + star.pulsePhase)
    const pulse = 1 + 0.18 * pulsePhase
    const glowPulse = 0.7 + 0.3 * Math.sin(t * 0.0012 + star.pulsePhase + 0.5)
    const s = star.size * (star.hovered ? 1.3 : 1) * pulse

    const outerRingR = s * (2.5 + 0.5 * pulsePhase)
    c.beginPath()
    c.arc(star.x, star.y, outerRingR, 0, Math.PI * 2)
    const outerGrad = c.createRadialGradient(star.x, star.y, s * 1.5, star.x, star.y, outerRingR)
    outerGrad.addColorStop(0, 'transparent')
    outerGrad.addColorStop(0.5, p.color + Math.round(glowPulse * 25).toString(16).padStart(2, '0'))
    outerGrad.addColorStop(1, 'transparent')
    c.fillStyle = outerGrad
    c.fill()

    const glowR = star.glowSize * (star.hovered ? 1.5 : 1) * (0.8 + 0.4 * glowPulse)
    if (!star._glowGrad || star._lastGradX !== star.x || star._lastGradY !== star.y || star._lastGradS !== glowR) {
      star._glowGrad = c.createRadialGradient(star.x, star.y, 0, star.x, star.y, glowR)
      star._glowGrad.addColorStop(0, p.color + '50')
      star._glowGrad.addColorStop(0.3, p.color + '20')
      star._glowGrad.addColorStop(0.6, p.color + '08')
      star._glowGrad.addColorStop(1, 'transparent')
      star._lastGradX = star.x
      star._lastGradY = star.y
      star._lastGradS = glowR
    }
    c.beginPath()
    c.arc(star.x, star.y, glowR, 0, Math.PI * 2)
    c.fillStyle = star._glowGrad
    c.fill()

    if (!star._coreGrad || star._lastGradX !== star.x || star._lastGradY !== star.y || star._lastGradS !== s) {
      star._coreGrad = c.createRadialGradient(star.x, star.y, 0, star.x, star.y, s)
      star._coreGrad.addColorStop(0, '#fff')
      star._coreGrad.addColorStop(0.15, '#fff')
      star._coreGrad.addColorStop(0.3, p.color)
      star._coreGrad.addColorStop(0.7, p.color2 + 'cc')
      star._coreGrad.addColorStop(1, p.color2 + '00')
    }
    c.beginPath()
    c.arc(star.x, star.y, s, 0, Math.PI * 2)
    c.fillStyle = star._coreGrad
    c.fill()

    const rayLen = s * (1.5 + 0.3 * pulsePhase)
    const rayAlpha = 0.15 + 0.1 * pulsePhase
    c.save()
    c.globalAlpha = rayAlpha
    c.strokeStyle = p.color
    c.lineWidth = 0.8
    for (let a = 0; a < 4; a++) {
      const angle = (a * Math.PI) / 2
      c.beginPath()
      c.moveTo(star.x + Math.cos(angle) * s * 0.3, star.y + Math.sin(angle) * s * 0.3)
      c.lineTo(star.x + Math.cos(angle) * rayLen, star.y + Math.sin(angle) * rayLen)
      c.stroke()
    }
    c.restore()

    c.font = `${s * 0.9}px serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(p.icon, star.x, star.y)

    if (star.hovered) {
      const glowCyan = '#67e8f9'
      c.font = 'bold 16px -apple-system, PingFang SC, sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      const nameX = star.x
      const nameY = star.y + s + 24

      c.shadowBlur = 8
      c.shadowColor = p.color
      c.strokeStyle = 'rgba(0,0,0,0.8)'
      c.lineWidth = 2.5
      c.strokeText(p.name, nameX, nameY)
      c.shadowBlur = 0
      c.fillStyle = '#ffffff'
      c.fillText(p.name, nameX, nameY)

      c.font = '500 13px -apple-system, PingFang SC, sans-serif'
      const subY = star.y + s + 46

      c.shadowBlur = 6
      c.shadowColor = glowCyan
      c.strokeStyle = 'rgba(0,0,0,0.8)'
      c.lineWidth = 2
      c.strokeText(p.subtitle, star.x, subY)
      c.shadowBlur = 0
      c.fillStyle = 'rgba(255,255,255,0.92)'
      c.fillText(p.subtitle, star.x, subY)

      c.beginPath()
      c.arc(star.x, star.y, s + 12, 0, Math.PI * 2)
      c.strokeStyle = p.color + '60'
      c.lineWidth = 1
      c.stroke()

      const dashAngle = t * 0.001
      c.save()
      c.translate(star.x, star.y)
      c.rotate(dashAngle)
      c.setLineDash([8, 12])
      c.beginPath()
      c.arc(0, 0, s + 20, 0, Math.PI * 2)
      c.strokeStyle = p.color + '30'
      c.lineWidth = 1
      c.stroke()
      c.setLineDash([])
      c.restore()
    }
  }

  function updateProductStars(t: number) {
    for (const star of productStars) {
      if (star.hovered) {
        if (star.orbitPausedAt === null) {
          star.orbitPausedAt = t * star.orbitSpeed + star.orbitOffset
        }
      } else {
        if (star.orbitPausedAt !== null) {
          star.orbitOffset = star.orbitPausedAt - t * star.orbitSpeed
          star.orbitPausedAt = null
        }
        const angle = t * star.orbitSpeed + star.orbitOffset
        star.x = state.W / 2 + Math.cos(angle) * star.orbitRadius
        star.y = state.H / 2 + Math.sin(angle) * star.orbitRadius * star.tilt
      }
    }
  }

  function checkHover() {
    if (!state.needsHoverCheck) return
    state.needsHoverCheck = false
    for (const star of productStars) {
      star.hovered = false
    }
    let found = false
    for (const star of productStars) {
      const dx = state.mouseX - star.x
      const dy = state.mouseY - star.y
      if (dx * dx + dy * dy < (star.size * 1.5) * (star.size * 1.5)) {
        star.hovered = true
        found = true
        break
      }
    }
    if (canvasRef.value) {
      canvasRef.value.style.cursor = found ? 'pointer' : 'default'
    }
  }

  function startAnimation(
    onFrame: (t: number, dt: number) => void,
    onAfterEffects: (t: number, dt: number) => void
  ) {
    const loop = (t: number) => {
      const dt = lastTime ? t - lastTime : 16.67
      lastTime = t
      const dtCap = Math.min(dt, 50)

      checkHover()

      const c = state.ctx
      if (!c) return
      c.clearRect(0, 0, state.W, state.H)

      drawBackground(c, t)

      onFrame(t, dtCap)

      for (const star of bgStars) {
        if (star.layer >= 1) {
          const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed * 10 + star.phase)
          const a = star.alpha * twinkle
          c.beginPath()
          c.arc(star.x, star.y, star.r, 0, Math.PI * 2)
          c.fillStyle = `rgba(255,255,255,${a})`
          c.fill()
        }
      }

      updateProductStars(t)

      onAfterEffects(t, dtCap)

      for (const star of productStars) {
        drawProductStar(star, t, c)
      }

      animFrame = requestAnimationFrame(loop)
    }
    animFrame = requestAnimationFrame(loop)
  }

  function stopAnimation() {
    if (animFrame !== null) {
      cancelAnimationFrame(animFrame)
      animFrame = null
    }
  }

  function handleResize(products: Product[]) {
    initCanvas(products)
  }

  function findClickedStar(x: number, y: number): number {
    for (let i = 0; i < productStars.length; i++) {
      const star = productStars[i]
      const dx = x - star.x
      const dy = y - star.y
      if (Math.sqrt(dx * dx + dy * dy) < star.size * 1.5) {
        return i
      }
    }
    return -1
  }

  return {
    canvasRef,
    isCanvasReady,
    state,
    productStars,
    initCanvas,
    startAnimation,
    stopAnimation,
    handleResize,
    findClickedStar,
  }
}

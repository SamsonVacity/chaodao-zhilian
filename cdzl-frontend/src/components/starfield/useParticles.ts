import type { Product, ProductStar, StarTrail, TailParticleData, AccretionParticle, Stardust, ShootingStar, Ripple, LightBurst } from './types'

const TAIL_HISTORY_LENGTH = 8
const MAX_TAIL_PARTICLES_PER_STAR = 120

let _blurOffscreens: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }[] | null = null

function getBlurOffscreen(width: number, height: number) {
  if (!_blurOffscreens || _blurOffscreens[0].canvas.width !== width || _blurOffscreens[0].canvas.height !== height) {
    _blurOffscreens = Array.from({ length: 3 }, () => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      return { canvas, ctx: canvas.getContext('2d')! }
    })
  }
  return _blurOffscreens
}

export function useParticles() {
  const starTrails: StarTrail[] = []
  const starTailParticles: TailParticleData[][] = []
  const accretionParticles: AccretionParticle[] = []
  const stardusts: Stardust[] = []
  const shootingStars: ShootingStar[] = []
  const ripples: Ripple[] = []
  const lightBursts: LightBurst[] = []

  function reset() {
    starTrails.length = 0
    starTailParticles.length = 0
  }

  function initEffects(W: number, H: number) {
    accretionParticles.length = 0
    const hues = [20, 30, 40, 200, 220, 240, 270, 280]
    for (let i = 0; i < 120; i++) {
      accretionParticles.push({
        angle: Math.random() * Math.PI * 2,
        dist: 0.2 + Math.random() * 0.8,
        size: Math.random() * 2.5 + 0.5,
        alpha: Math.random() * 0.5 + 0.2,
        hue: hues[Math.floor(Math.random() * hues.length)] + Math.random() * 20,
        speed: 0.00008 + Math.random() * 0.00025
      })
    }

    stardusts.length = 0
    for (let i = 0; i < 30; i++) {
      stardusts.push(createStardust(W, H))
    }
  }

  function createStardust(W: number, H: number): Stardust {
    const isColored = Math.random() < 0.3
    return {
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      size: Math.random() * 2.5 + 0.5,
      alpha: Math.random() * 0.4 + 0.15,
      life: 0,
      maxLife: 100 + Math.random() * 200,
      hue: isColored ? [200, 220, 260, 280, 320, 40][Math.floor(Math.random() * 6)] : undefined
    }
  }

  function updateStarTrail(starObj: ProductStar, starIndex: number) {
    if (!starTrails[starIndex]) starTrails[starIndex] = { points: [] }
    const trail = starTrails[starIndex]
    trail.points.push({ x: starObj.x, y: starObj.y })
    if (trail.points.length > TAIL_HISTORY_LENGTH) trail.points.shift()
  }

  function emitTailParticles(starObj: ProductStar & { _prevX?: number; _prevY?: number }, starIndex: number, products: Product[]) {
    let pool = starTailParticles[starIndex]
    if (!pool) {
      pool = []
      for (let i = 0; i < MAX_TAIL_PARTICLES_PER_STAR; i++) {
        pool.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 0, alpha: 0, color: '', color2: '', trail: [] })
      }
      starTailParticles[starIndex] = pool
    }

    const vx = starObj._prevX !== undefined ? starObj.x - starObj._prevX : 0
    const vy = starObj._prevY !== undefined ? starObj.y - starObj._prevY : 0
    const speed = Math.sqrt(vx * vx + vy * vy)
    const emitCount = speed > 0.3 ? 3 + Math.floor(Math.random() * 2) : 1

    for (let i = 0; i < emitCount; i++) {
      for (const p of pool) {
        if (!p.alive) {
          const angle = Math.atan2(vy, vx) + (Math.random() - 0.5) * 0.6
          const dist = starObj.size * (0.5 + Math.random() * 0.5)
          const px = starObj.x - Math.cos(angle) * dist * 0.3
          const py = starObj.y - Math.sin(angle) * dist * 0.3
          p.alive = true
          p.x = px
          p.y = py
          p.vx = -vx * (0.3 + Math.random() * 0.4) + (Math.random() - 0.5) * 0.8
          p.vy = -vy * (0.3 + Math.random() * 0.4) + (Math.random() - 0.5) * 0.8
          p.life = 0
          p.maxLife = 40 + Math.random() * 50
          p.size = starObj.size * 0.25 * (0.3 + Math.random() * 0.5)
          p.alpha = 0.6 + Math.random() * 0.4
          p.color = starObj.product.color
          p.color2 = starObj.product.color2
          p.trail = [{ x: px, y: py }]
          break
        }
      }
    }

    starObj._prevX = starObj.x
    starObj._prevY = starObj.y
  }

  function drawStarTrails(c: CanvasRenderingContext2D, products: Product[]) {
    const layers = [
      { widthMul: 4, alphaMul: 0.02, blur: 10 },
      { widthMul: 2, alphaMul: 0.04, blur: 4 },
      { widthMul: 1, alphaMul: 0.08, blur: 0 },
    ]

    const offscreens = getBlurOffscreen(c.canvas.width, c.canvas.height)

    for (let si = 0; si < starTrails.length; si++) {
      const trail = starTrails[si]
      if (!trail || trail.points.length < 3) continue
      const product = products[si]
      const pts = trail.points
      const len = pts.length

      c.save()
      for (let li = 0; li < layers.length; li++) {
        const layer = layers[li]

        const buildPath = (ctx: CanvasRenderingContext2D) => {
          ctx.beginPath()
          ctx.moveTo(pts[0].x, pts[0].y)
          for (let i = 1; i < len - 1; i++) {
            const xc = (pts[i].x + pts[i + 1].x) / 2
            const yc = (pts[i].y + pts[i + 1].y) / 2
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc)
          }
          ctx.lineTo(pts[len - 1].x, pts[len - 1].y)
        }

        const grad = c.createLinearGradient(pts[0].x, pts[0].y, pts[len - 1].x, pts[len - 1].y)
        grad.addColorStop(0, 'transparent')
        grad.addColorStop(0.3, product.color2 + Math.round(layer.alphaMul * 80).toString(16).padStart(2, '0'))
        grad.addColorStop(0.7, product.color + Math.round(layer.alphaMul * 160).toString(16).padStart(2, '0'))
        grad.addColorStop(1, product.color + Math.round(layer.alphaMul * 255).toString(16).padStart(2, '0'))

        if (layer.blur > 0) {
          const off = offscreens[li]
          off.ctx.clearRect(0, 0, c.canvas.width, c.canvas.height)
          off.ctx.filter = `blur(${layer.blur}px)`
          off.ctx.strokeStyle = grad
          off.ctx.lineWidth = layer.widthMul
          off.ctx.lineCap = 'round'
          off.ctx.lineJoin = 'round'
          buildPath(off.ctx)
          off.ctx.stroke()
          off.ctx.filter = 'none'
          c.drawImage(off.canvas, 0, 0)
        } else {
          c.strokeStyle = grad
          c.lineWidth = layer.widthMul
          c.lineCap = 'round'
          c.lineJoin = 'round'
          buildPath(c)
          c.stroke()
        }
      }
      c.restore()

      c.beginPath()
      c.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < len - 1; i++) {
        const xc = (pts[i].x + pts[i + 1].x) / 2
        const yc = (pts[i].y + pts[i + 1].y) / 2
        c.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc)
      }
      c.lineTo(pts[len - 1].x, pts[len - 1].y)
      const innerGrad = c.createLinearGradient(pts[0].x, pts[0].y, pts[len - 1].x, pts[len - 1].y)
      innerGrad.addColorStop(0, 'transparent')
      innerGrad.addColorStop(0.5, 'rgba(255,255,255,0.02)')
      innerGrad.addColorStop(1, 'rgba(255,255,255,0.06)')
      c.strokeStyle = innerGrad
      c.lineWidth = 0.8
      c.stroke()
    }
  }

  function updateAndDrawTails(c: CanvasRenderingContext2D, products: Product[]) {
    for (let si = 0; si < starTailParticles.length; si++) {
      const pool = starTailParticles[si]
      if (!pool) continue
      const product = products[si]

      for (const p of pool) {
        if (!p.alive) continue
        p.life++
        if (p.life > p.maxLife) { p.alive = false; continue }

        p.vx *= 0.96
        p.vy *= 0.96
        p.vy += 0.005
        p.x += p.vx
        p.y += p.vy

        p.trail.push({ x: p.x, y: p.y })
        if (p.trail.length > 3) p.trail.shift()

        const lifeRatio = p.life / p.maxLife
        const fade = lifeRatio < 0.15 ? lifeRatio / 0.15 : Math.max(0, 1 - (lifeRatio - 0.15) / 0.85)
        const alpha = p.alpha * fade
        if (alpha < 0.01) { p.alive = false; continue }

        if (p.trail.length >= 2) {
          c.beginPath()
          c.moveTo(p.trail[0].x, p.trail[0].y)
          for (let ti = 1; ti < p.trail.length; ti++) c.lineTo(p.trail[ti].x, p.trail[ti].y)
          const tGrad = c.createLinearGradient(p.trail[0].x, p.trail[0].y, p.trail[p.trail.length - 1].x, p.trail[p.trail.length - 1].y)
          tGrad.addColorStop(0, 'transparent')
          tGrad.addColorStop(1, product.color2 + Math.round(alpha * 180).toString(16).padStart(2, '0'))
          c.strokeStyle = tGrad
          c.lineWidth = p.size * 0.5 * fade
          c.stroke()
        }

        const r = p.size * (0.4 + 0.6 * fade)
        const glowR = r * 3
        const glow = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR)
        glow.addColorStop(0, product.color + Math.round(alpha * 100).toString(16).padStart(2, '0'))
        glow.addColorStop(1, 'transparent')
        c.beginPath()
        c.arc(p.x, p.y, glowR, 0, Math.PI * 2)
        c.fillStyle = glow
        c.fill()

        c.beginPath()
        c.arc(p.x, p.y, r * 0.5, 0, Math.PI * 2)
        c.fillStyle = `rgba(255,255,255,${alpha * 0.7})`
        c.fill()
      }
    }
  }

  function drawEffects(c: CanvasRenderingContext2D, t: number, dt: number, W: number, H: number) {
    const centerX = W / 2
    const centerY = H / 2
    const accR = Math.min(W, H) * 0.25

    const glowPulse = 1 + 0.2 * Math.sin(t * 0.001)
    const glowRadius = Math.min(W, H) * 0.2 * glowPulse
    const centerGlow = c.createRadialGradient(centerX, centerY, 0, centerX, centerY, glowRadius)
    centerGlow.addColorStop(0, 'rgba(100, 60, 140, 0.2)')
    centerGlow.addColorStop(0.3, 'rgba(60, 40, 120, 0.12)')
    centerGlow.addColorStop(0.6, 'rgba(40, 20, 80, 0.06)')
    centerGlow.addColorStop(1, 'transparent')
    c.beginPath()
    c.arc(centerX, centerY, glowRadius, 0, Math.PI * 2)
    c.fillStyle = centerGlow
    c.fill()

    const glow2Radius = Math.min(W, H) * 0.3 * (1 + 0.1 * Math.sin(t * 0.0007 + 1))
    const centerGlow2 = c.createRadialGradient(centerX, centerY, 0, centerX, centerY, glow2Radius)
    centerGlow2.addColorStop(0, 'rgba(80, 120, 200, 0.06)')
    centerGlow2.addColorStop(0.5, 'rgba(120, 80, 180, 0.03)')
    centerGlow2.addColorStop(1, 'transparent')
    c.beginPath()
    c.arc(centerX, centerY, glow2Radius, 0, Math.PI * 2)
    c.fillStyle = centerGlow2
    c.fill()

    c.globalCompositeOperation = 'lighter'
    accretionParticles.forEach(p => {
      p.angle += p.speed * dt
      const px = centerX + Math.cos(p.angle) * accR * p.dist
      const py = centerY + Math.sin(p.angle) * accR * p.dist * 0.3
      c.globalAlpha = p.alpha
      c.fillStyle = `hsl(${p.hue}, 100%, 70%)`
      c.beginPath()
      c.arc(px, py, p.size, 0, Math.PI * 2)
      c.fill()

      if (p.size > 1.5) {
        const glowR = p.size * 4
        const glow = c.createRadialGradient(px, py, 0, px, py, glowR)
        glow.addColorStop(0, `hsla(${p.hue}, 100%, 70%, ${p.alpha * 0.3})`)
        glow.addColorStop(1, 'transparent')
        c.beginPath()
        c.arc(px, py, glowR, 0, Math.PI * 2)
        c.fillStyle = glow
        c.fill()
      }
    })
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'

    for (let i = stardusts.length - 1; i >= 0; i--) {
      const s = stardusts[i]
      s.x += s.vx
      s.y += s.vy
      s.life++
      if (s.life > s.maxLife || s.x < 0 || s.x > W || s.y < 0 || s.y > H) {
        stardusts[i] = createStardust(W, H)
        continue
      }
      const fadeIn = Math.min(s.life / 30, 1)
      const fadeOut = Math.max((s.maxLife - s.life) / 30, 0)
      const alpha = s.alpha * Math.min(fadeIn, fadeOut)

      if (s.size > 1) {
        const gR = s.size * 4
        const g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, gR)
        if (s.hue !== undefined) {
          g.addColorStop(0, `hsla(${s.hue}, 80%, 70%, ${alpha * 0.3})`)
        } else {
          g.addColorStop(0, `rgba(255, 255, 255, ${alpha * 0.3})`)
        }
        g.addColorStop(1, 'transparent')
        c.beginPath()
        c.arc(s.x, s.y, gR, 0, Math.PI * 2)
        c.fillStyle = g
        c.fill()
      }

      c.beginPath()
      c.arc(s.x, s.y, s.size, 0, Math.PI * 2)
      if (s.hue !== undefined) {
        c.fillStyle = `hsla(${s.hue}, 80%, 75%, ${alpha})`
      } else {
        c.fillStyle = `rgba(255, 255, 255, ${alpha})`
      }
      c.fill()
    }

    if (Math.random() < 0.008 && shootingStars.length < 5) {
      const isComet = Math.random() < 0.3
      const colors = [
        { r: 255, g: 255, b: 255 },
        { r: 180, g: 200, b: 255 },
        { r: 255, g: 220, b: 180 },
        { r: 200, g: 180, b: 255 },
        { r: 180, g: 255, b: 240 },
        { r: 255, g: 180, b: 200 },
      ]
      const col = colors[Math.floor(Math.random() * colors.length)]
      const speed = isComet ? 1.5 + Math.random() * 2 : 4 + Math.random() * 6
      const angle = Math.PI * 0.15 + Math.random() * Math.PI * 0.25
      shootingStars.push({
        x: Math.random() * W * 0.6,
        y: -20 + Math.random() * H * 0.2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        length: isComet ? 200 + Math.random() * 200 : 100 + Math.random() * 120,
        alpha: 1,
        life: 0,
        color: col,
        isComet,
        trail: []
      } as any)
    }

    for (let i = shootingStars.length - 1; i >= 0; i--) {
      const s = shootingStars[i] as any
      s.x += s.vx
      s.y += s.vy
      s.life++

      if (!s.trail) s.trail = []
      s.trail.push({ x: s.x, y: s.y })
      const maxTrail = s.isComet ? 60 : 25
      if (s.trail.length > maxTrail) s.trail.shift()

      s.alpha = Math.max(0, (s.isComet ? 0.85 : 0.9) - s.life * 0.008)
      if (s.y > H + 50 || s.x > W + 50 || s.alpha <= 0) {
        shootingStars.splice(i, 1)
        continue
      }

      const col = s.color || { r: 255, g: 255, b: 255 }

      if (s.trail.length >= 2) {
        for (let t = 1; t < s.trail.length; t++) {
          const progress = t / s.trail.length
          const alpha = s.alpha * progress * 0.6
          const width = (s.isComet ? 3.5 : 2) * progress
          c.beginPath()
          c.moveTo(s.trail[t - 1].x, s.trail[t - 1].y)
          c.lineTo(s.trail[t].x, s.trail[t].y)
          c.strokeStyle = `rgba(${col.r}, ${col.g}, ${col.b}, ${alpha})`
          c.lineWidth = width
          c.lineCap = 'round'
          c.stroke()
        }

        if (s.isComet) {
          c.beginPath()
          c.moveTo(s.trail[0].x, s.trail[0].y)
          for (let t = 1; t < s.trail.length; t++) {
            c.lineTo(s.trail[t].x, s.trail[t].y)
          }
          const blurGrad = c.createLinearGradient(
            s.trail[0].x, s.trail[0].y,
            s.trail[s.trail.length - 1].x, s.trail[s.trail.length - 1].y
          )
          blurGrad.addColorStop(0, 'transparent')
          blurGrad.addColorStop(0.5, `rgba(${col.r}, ${col.g}, ${col.b}, ${s.alpha * 0.15})`)
          blurGrad.addColorStop(1, `rgba(${col.r}, ${col.g}, ${col.b}, ${s.alpha * 0.4})`)
          c.strokeStyle = blurGrad
          c.lineWidth = 12
          c.lineCap = 'round'
          c.stroke()
        }
      }

      const headSize = s.isComet ? 14 : 8
      const headGlow = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, headSize * 2)
      headGlow.addColorStop(0, `rgba(255, 255, 255, ${s.alpha * 0.8})`)
      headGlow.addColorStop(0.2, `rgba(${col.r}, ${col.g}, ${col.b}, ${s.alpha * 0.6})`)
      headGlow.addColorStop(0.5, `rgba(${col.r}, ${col.g}, ${col.b}, ${s.alpha * 0.2})`)
      headGlow.addColorStop(1, 'transparent')
      c.beginPath()
      c.arc(s.x, s.y, headSize * 2, 0, Math.PI * 2)
      c.fillStyle = headGlow
      c.fill()

      c.beginPath()
      c.arc(s.x, s.y, s.isComet ? 3 : 1.5, 0, Math.PI * 2)
      c.fillStyle = `rgba(255, 255, 255, ${s.alpha})`
      c.fill()
    }

    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i]
      r.radius += 1.5
      r.alpha -= 0.015
      if (r.alpha <= 0 || r.radius >= r.maxRadius) {
        ripples.splice(i, 1)
        continue
      }
      c.beginPath()
      c.arc(r.x, r.y, r.radius, 0, Math.PI * 2)
      c.strokeStyle = `rgba(255, 255, 255, ${r.alpha * 0.3})`
      c.lineWidth = 1
      c.stroke()
    }

    for (let i = lightBursts.length - 1; i >= 0; i--) {
      const b = lightBursts[i]
      const elapsed = t - b.startTime
      const progress = elapsed / 600
      if (progress >= 1) {
        lightBursts.splice(i, 1)
        continue
      }
      const ease = 1 - Math.pow(1 - progress, 3)
      b.radius = b.maxRadius * ease
      b.alpha = (1 - progress) * 0.4

      c.beginPath()
      c.arc(b.x, b.y, b.radius, 0, Math.PI * 2)
      c.strokeStyle = b.color.replace(')', `, ${b.alpha})`).replace('rgb', 'rgba')
      c.lineWidth = 2 - progress * 1.5
      c.stroke()

      const burstGlow = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.radius * 0.6)
      burstGlow.addColorStop(0, b.color.replace(')', `, ${b.alpha * 0.3})`).replace('rgb', 'rgba'))
      burstGlow.addColorStop(1, 'transparent')
      c.beginPath()
      c.arc(b.x, b.y, b.radius * 0.6, 0, Math.PI * 2)
      c.fillStyle = burstGlow
      c.fill()

      const rayLen = b.radius * 0.8
      const rayAlpha = b.alpha * 0.5
      c.strokeStyle = `rgba(255, 255, 255, ${rayAlpha})`
      c.lineWidth = 1
      for (let a = 0; a < 4; a++) {
        const angle = (a * Math.PI) / 2 + progress * 0.5
        c.beginPath()
        c.moveTo(b.x + Math.cos(angle) * rayLen * 0.2, b.y + Math.sin(angle) * rayLen * 0.2)
        c.lineTo(b.x + Math.cos(angle) * rayLen, b.y + Math.sin(angle) * rayLen)
        c.stroke()
      }
    }
  }

  function addRipple(x: number, y: number) {
    if (ripples.length < 5 && Math.random() < 0.15) {
      ripples.push({
        x, y,
        radius: 0,
        maxRadius: 30 + Math.random() * 20,
        alpha: 0.4,
        color: 'white'
      })
    }
  }

  function addLightBurst(x: number, y: number, size: number, color: string, t: number) {
    const lastBurst = lightBursts.find(b => b.color === color)
    if (!lastBurst || t - lastBurst.startTime > 800) {
      lightBursts.push({
        x, y,
        radius: 0,
        maxRadius: size * 3,
        alpha: 0.5,
        color: `rgb(${parseInt(color.slice(1, 3), 16)}, ${parseInt(color.slice(3, 5), 16)}, ${parseInt(color.slice(5, 7), 16)})`,
        startTime: t
      })
    }
  }

  return {
    starTrails,
    starTailParticles,
    ripples,
    lightBursts,
    reset,
    initEffects,
    updateStarTrail,
    emitTailParticles,
    drawStarTrails,
    updateAndDrawTails,
    drawEffects,
    addRipple,
    addLightBurst,
  }
}

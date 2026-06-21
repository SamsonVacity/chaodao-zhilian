/**
 * 星空背景 composable
 * 复用于所有 PlotPilot 页面
 */
import { ref, onMounted, onUnmounted } from 'vue'

interface BgStar {
  x: number
  y: number
  r: number
  alpha: number
  speed: number
  phase: number
}

export function useStarfield() {
  const bgCanvas = ref<HTMLCanvasElement | null>(null)
  let animFrame: number | null = null
  let W = 0, H = 0
  const bgStars: BgStar[] = []

  const initBg = () => {
    const c = bgCanvas.value
    if (!c) return
    W = c.width = window.innerWidth
    H = c.height = window.innerHeight
    const ctx = c.getContext('2d')
    if (!ctx) return

    bgStars.length = 0
    for (let i = 0; i < 100; i++) {
      bgStars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: Math.random() * 1.5 + 0.3,
        alpha: Math.random() * 0.5 + 0.2,
        speed: Math.random() * 0.0003 + 0.0001,
        phase: Math.random() * Math.PI * 2,
      })
    }
  }

  const drawBg = (t: number) => {
    const c = bgCanvas.value
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, W, H)

    const cx = W / 2
    const cy = H / 2
    const pulse = 1 + 0.1 * Math.sin(t * 0.0005)
    const glowR = Math.min(W, H) * 0.12 * pulse
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
    glow.addColorStop(0, 'rgba(6, 182, 212, 0.08)')
    glow.addColorStop(0.5, 'rgba(6, 182, 212, 0.04)')
    glow.addColorStop(1, 'transparent')
    ctx.beginPath()
    ctx.arc(cx, cy, glowR, 0, Math.PI * 2)
    ctx.fillStyle = glow
    ctx.fill()

    bgStars.forEach((s) => {
      const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase))
      ctx.beginPath()
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(255,255,255,${a})`
      ctx.fill()
    })
  }

  const animate = (t: number) => {
    drawBg(t)
    animFrame = requestAnimationFrame(animate)
  }

  const handleResize = () => initBg()

  onMounted(() => {
    initBg()
    animFrame = requestAnimationFrame(animate)
    window.addEventListener('resize', handleResize)
  })

  onUnmounted(() => {
    if (animFrame) cancelAnimationFrame(animFrame)
    window.removeEventListener('resize', handleResize)
  })

  return { bgCanvas }
}

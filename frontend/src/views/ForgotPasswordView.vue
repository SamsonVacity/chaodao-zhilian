<template>
  <div class="auth-view">
    <!-- 高清黑洞背景图 -->
    <img src="/blackhole-bg.jpg" class="bg-image" alt="" />
    
    <!-- Canvas: 银河效果 -->
    <canvas ref="effectsCanvasRef" class="effects-canvas"></canvas>
    
    <!-- Canvas: 背景星星 -->
    <canvas ref="starsCanvasRef" class="stars-canvas"></canvas>
    
    <!-- 找回密码卡片 -->
    <div class="auth-card">
      <div class="card-header">
        <div class="icon-wrapper">
          <el-icon><Key /></el-icon>
        </div>
        <h1>找回密码</h1>
        <p>输入您的注册邮箱</p>
      </div>
      
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        class="forgot-form"
        @submit.prevent="handleSubmit"
      >
        <el-form-item prop="email">
          <el-input
            v-model="form.email"
            placeholder="请输入注册邮箱"
            size="large"
            :prefix-icon="Message"
            class="custom-input"
          />
        </el-form-item>
        
        <el-form-item>
          <el-button
            type="primary"
            size="large"
            :loading="loading"
            native-type="submit"
            class="submit-btn"
            @click="handleSubmit"
          >
            发送重置链接
          </el-button>
        </el-form-item>
      </el-form>
      
      <div class="form-footer">
        <el-link type="primary" @click="$router.push('/login')">
          <el-icon class="mr-5"><ArrowLeft /></el-icon>
          返回登录
        </el-link>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Key, Message, ArrowLeft } from '@element-plus/icons-vue'
import type { FormInstance, FormRules } from 'element-plus'

const router = useRouter()

const formRef = ref<FormInstance>()
const loading = ref(false)
const effectsCanvasRef = ref<HTMLCanvasElement | null>(null)
const starsCanvasRef = ref<HTMLCanvasElement | null>(null)

let effectsCtx: CanvasRenderingContext2D | null = null
let starsCtx: CanvasRenderingContext2D | null = null
let effectsAnimFrame: number | null = null
let starsAnimFrame: number | null = null
let W = 0
let H = 0

interface BgStar {
  x: number; y: number; r: number; alpha: number; speed: number; phase: number
}

interface AccretionParticle {
  angle: number; dist: number; size: number; alpha: number; hue: number; speed: number
}

interface Stardust {
  x: number; y: number; vx: number; vy: number; size: number; alpha: number; life: number; maxLife: number
}

const bgStars: BgStar[] = []
const accetionParticles: AccretionParticle[] = []
const stardusts: Stardust[] = []

const form = reactive({
  email: ''
})

const rules: FormRules = {
  email: [
    { required: true, message: '请输入邮箱', trigger: 'blur' },
    { type: 'email', message: '请输入正确的邮箱格式', trigger: 'blur' }
  ]
}

const initCanvases = () => {
  const effectsCanvas = effectsCanvasRef.value
  const starsCanvas = starsCanvasRef.value
  if (!effectsCanvas || !starsCanvas) return
  
  effectsCtx = effectsCanvas.getContext('2d')
  starsCtx = starsCanvas.getContext('2d')
  if (!effectsCtx || !starsCtx) return
  
  W = effectsCanvas.width = starsCanvas.width = window.innerWidth
  H = effectsCanvas.height = starsCanvas.height = window.innerHeight
  
  bgStars.length = 0
  for (let i = 0; i < 100; i++) {
    bgStars.push({
      x: Math.random() * W, y: Math.random() * H,
      r: Math.random() * 1.2 + 0.3,
      alpha: Math.random() * 0.4 + 0.2,
      speed: Math.random() * 0.0003 + 0.0001,
      phase: Math.random() * Math.PI * 2
    })
  }
  
  accetionParticles.length = 0
  for (let i = 0; i < 40; i++) {
    accetionParticles.push({
      angle: Math.random() * Math.PI * 2,
      dist: 0.3 + Math.random() * 0.7,
      size: Math.random() * 2 + 1,
      alpha: Math.random() * 0.4 + 0.2,
      hue: 20 + Math.random() * 30,
      speed: 0.0001 + Math.random() * 0.00015
    })
  }
  
  stardusts.length = 0
  for (let i = 0; i < 20; i++) {
    stardusts.push({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.2, vy: (Math.random() - 0.5) * 0.2,
      size: Math.random() * 2 + 0.5, alpha: Math.random() * 0.2 + 0.1,
      life: Math.random() * 100, maxLife: 100 + Math.random() * 150
    })
  }
}

const createStardust = (): Stardust => ({
  x: Math.random() * W, y: Math.random() * H,
  vx: (Math.random() - 0.5) * 0.2, vy: (Math.random() - 0.5) * 0.2,
  size: Math.random() * 2 + 0.5, alpha: Math.random() * 0.2 + 0.1,
  life: 0, maxLife: 100 + Math.random() * 150
})

const animateEffects = (t: number) => {
  if (!effectsCtx) return
  const c = effectsCtx
  const centerX = W / 2, centerY = H / 2, accR = Math.min(W, H) * 0.25
  
  c.clearRect(0, 0, W, H)
  
  accetionParticles.forEach(p => {
    p.angle += p.speed * 16.67
    const px = centerX + Math.cos(p.angle) * accR * p.dist
    const py = centerY + Math.sin(p.angle) * accR * p.dist * 0.3
    const gradient = c.createRadialGradient(px, py, 0, px, py, p.size * 2)
    gradient.addColorStop(0, `hsla(${p.hue}, 100%, 70%, ${p.alpha})`)
    gradient.addColorStop(1, `hsla(${p.hue}, 100%, 50%, 0)`)
    c.beginPath()
    c.arc(px, py, p.size * 2, 0, Math.PI * 2)
    c.fillStyle = gradient
    c.fill()
  })
  
  for (let i = stardusts.length - 1; i >= 0; i--) {
    const s = stardusts[i]
    s.x += s.vx; s.y += s.vy; s.life++
    if (s.life > s.maxLife || s.x < 0 || s.x > W || s.y < 0 || s.y > H) {
      stardusts[i] = createStardust()
      continue
    }
    const fadeIn = Math.min(s.life / 30, 1)
    const fadeOut = Math.max((s.maxLife - s.life) / 30, 0)
    c.beginPath()
    c.arc(s.x, s.y, s.size, 0, Math.PI * 2)
    c.fillStyle = `rgba(255, 255, 255, ${s.alpha * Math.min(fadeIn, fadeOut)})`
    c.fill()
  }
  
  effectsAnimFrame = requestAnimationFrame(animateEffects)
}

const animateStars = (t: number) => {
  if (!starsCtx) return
  starsCtx.clearRect(0, 0, W, H)
  bgStars.forEach(star => {
    const a = star.alpha * (0.5 + 0.5 * Math.sin(t * star.speed + star.phase))
    starsCtx!.beginPath()
    starsCtx!.arc(star.x, star.y, star.r, 0, Math.PI * 2)
    starsCtx!.fillStyle = `rgba(255,255,255,${a})`
    starsCtx!.fill()
  })
  starsAnimFrame = requestAnimationFrame(animateStars)
}

const handleSubmit = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (valid) {
      loading.value = true
      await new Promise(resolve => setTimeout(resolve, 1500))
      loading.value = false
      ElMessage.success('重置链接已发送到您的邮箱，请查收')
      router.push('/login')
    }
  })
}

const handleResize = () => { initCanvases() }

onMounted(() => {
  initCanvases()
  animateEffects(0)
  animateStars(0)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  if (effectsAnimFrame) cancelAnimationFrame(effectsAnimFrame)
  if (starsAnimFrame) cancelAnimationFrame(starsAnimFrame)
  window.removeEventListener('resize', handleResize)
})
</script>

<style lang="scss" scoped>
.auth-view {
  min-height: 100vh;
  width: 100vw;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
}

.bg-image {
  position: fixed;
  top: 0; left: 0;
  width: 100%; height: 100%;
  object-fit: cover;
  object-position: center;
  z-index: 0;
}

.effects-canvas {
  position: fixed;
  top: 0; left: 0;
  width: 100%; height: 100%;
  z-index: 1;
  pointer-events: none;
}

.stars-canvas {
  position: fixed;
  top: 0; left: 0;
  width: 100%; height: 100%;
  z-index: 2;
  pointer-events: none;
}

.auth-card {
  position: relative;
  z-index: 10;
  width: 420px;
  padding: 48px 40px;
  background: rgba(20, 20, 40, 0.75);
  backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 20px;
  box-shadow: 0 8px 40px rgba(0, 0, 0, 0.4);
}

.card-header {
  text-align: center;
  margin-bottom: 40px;
  
  .icon-wrapper {
    width: 72px;
    height: 72px;
    margin: 0 auto 20px;
    border-radius: 50%;
    background: linear-gradient(135deg, #60a5fa 0%, #a78bfa 50%, #f472b6 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 4px 20px rgba(96, 165, 250, 0.3);
    
    .el-icon {
      font-size: 32px;
      color: #fff;
    }
  }
  
  h1 {
    font-size: 28px;
    font-weight: 500;
    color: #fff;
    margin-bottom: 12px;
    letter-spacing: 4px;
  }
  
  p {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.5);
  }
}

.forgot-form {
  :deep(.el-form-item) {
    margin-bottom: 24px;
  }
  
  :deep(.el-input__wrapper) {
    padding: 14px 16px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
    transition: all 0.3s;
    
    &:hover, &.is-focus {
      background: rgba(255, 255, 255, 0.08);
      border-color: rgba(96, 165, 250, 0.5);
    }
  }
  
  :deep(.el-input__inner) {
    color: #fff;
    &::placeholder { color: rgba(255, 255, 255, 0.4); }
  }
  
  :deep(.el-input__prefix) {
    color: rgba(255, 255, 255, 0.4);
  }
}

.submit-btn {
  width: 100%;
  height: 52px;
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 4px;
  border: none;
  border-radius: 12px;
  background: linear-gradient(135deg, #60a5fa 0%, #a78bfa 50%, #f472b6 100%);
  color: #fff;
  cursor: pointer;
  transition: all 0.3s;
  box-shadow: 0 4px 20px rgba(96, 165, 250, 0.3);
  
  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 30px rgba(96, 165, 250, 0.4);
  }
}

.form-footer {
  text-align: center;
  margin-top: 24px;
  
  :deep(.el-link) {
    color: #60a5fa;
    &:hover { color: #93c5fd; }
  }
}

.mr-5 {
  margin-right: 6px;
}
</style>

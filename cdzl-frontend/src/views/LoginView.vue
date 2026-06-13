<!--
  登录页
  包含:用户名/密码登录表单 + Canvas 宇宙背景特效,登录成功后跳转首页
-->
<template>
  <div class="login-view">
    <!-- Canvas: 银河效果 -->
    <canvas ref="effectsCanvasRef" class="effects-canvas"></canvas>

    <!-- Canvas: 背景星星 -->
    <canvas ref="starsCanvasRef" class="stars-canvas"></canvas>

    <!-- 登录卡片 -->
    <div class="login-card">
      <!-- 关闭按钮 -->
      <button class="close-btn" @click="handleClose" title="关闭">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M2 2L14 14M14 2L2 14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>

      <div class="card-header">
        <h1>超导智联</h1>
        <p>开启智慧管理新时代</p>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        class="login-form"
        @submit.prevent="handleLogin"
      >
        <el-form-item prop="username">
          <el-input
            v-model="form.username"
            placeholder="请输入用户名"
            size="large"
            :prefix-icon="User"
            class="custom-input"
          />
        </el-form-item>

        <el-form-item prop="password">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="请输入密码"
            size="large"
            :prefix-icon="Lock"
            show-password
            class="custom-input"
          />
        </el-form-item>

        <div class="form-options">
          <el-checkbox v-model="form.remember">记住我</el-checkbox>
          <!-- 隐藏注册入口，恢复时取消注释即可 -->
          <!-- <el-link type="primary" @click="$router.push('/register')">注册账号</el-link> -->
        </div>

        <el-form-item>
          <el-button
            type="primary"
            size="large"
            :loading="loading"
            native-type="submit"
            class="submit-btn"
            @click="handleLogin"
          >
            登 录
          </el-button>
        </el-form-item>
      </el-form>

    </div>

    <!-- 过渡效果层 -->
    <Transition name="fade-out">
      <div v-if="isLoggingIn" class="login-overlay"></div>
    </Transition>
  </div>
</template>

<!--
  登录页
  包含:用户名/密码登录表单,登录成功后跳转首页
-->
<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useDebounceFn } from '@vueuse/core'
import { ElMessage } from 'element-plus'
import { User, Lock } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import type { FormInstance, FormRules } from 'element-plus'

const router = useRouter()
const authStore = useAuthStore()

const formRef = ref<FormInstance>()
const loading = ref(false)
const isLoggingIn = ref(false)
const effectsCanvasRef = ref<HTMLCanvasElement | null>(null)
const starsCanvasRef = ref<HTMLCanvasElement | null>(null)

let effectsCtx: CanvasRenderingContext2D | null = null
let starsCtx: CanvasRenderingContext2D | null = null
let animFrame: number | null = null
let W = 0
let H = 0
let glowCanvas: HTMLCanvasElement | null = null

interface BgStar {
  x: number
  y: number
  r: number
  alpha: number
  speed: number
  phase: number
}

interface AccretionParticle {
  angle: number
  dist: number
  size: number
  alpha: number
  hue: number
  speed: number
}

interface Stardust {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  life: number
  maxLife: number
}

const bgStars: BgStar[] = []
const accetionParticles: AccretionParticle[] = []
const stardusts: Stardust[] = []

const form = reactive({
  username: '',
  password: '',
  remember: false
})

const rules: FormRules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { min: 3, max: 20, message: '用户名长度为 3-20 个字符', trigger: 'blur' }
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, message: '密码至少 6 个字符', trigger: 'blur' }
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

  // 背景星
  bgStars.length = 0
  for (let i = 0; i < 100; i++) {
    bgStars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.2 + 0.3,
      alpha: Math.random() * 0.4 + 0.2,
      speed: Math.random() * 0.0003 + 0.0001,
      phase: Math.random() * Math.PI * 2
    })
  }

  // 吸积盘粒子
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

  // 星尘
  stardusts.length = 0
  for (let i = 0; i < 20; i++) {
    stardusts.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.2,
      vy: (Math.random() - 0.5) * 0.2,
      size: Math.random() * 2 + 0.5,
      alpha: Math.random() * 0.2 + 0.1,
      life: Math.random() * 100,
      maxLife: 100 + Math.random() * 150
    })
  }
}

const createStardust = (): Stardust => ({
  x: Math.random() * W,
  y: Math.random() * H,
  vx: (Math.random() - 0.5) * 0.2,
  vy: (Math.random() - 0.5) * 0.2,
  size: Math.random() * 2 + 0.5,
  alpha: Math.random() * 0.2 + 0.1,
  life: 0,
  maxLife: 100 + Math.random() * 150
})

const initGlowCanvas = () => {
  const size = 64
  glowCanvas = document.createElement('canvas')
  glowCanvas.width = glowCanvas.height = size
  const gCtx = glowCanvas.getContext('2d')
  if (!gCtx) return
  const half = size / 2
  const grad = gCtx.createRadialGradient(half, half, 0, half, half, half)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  gCtx.fillStyle = grad
  gCtx.fillRect(0, 0, size, size)
}

const animate = (t: number) => {
  if (!effectsCtx || !starsCtx) return
  const c = effectsCtx
  const centerX = W / 2
  const centerY = H / 2
  const accR = Math.min(W, H) * 0.25

  // — effects canvas —
  c.clearRect(0, 0, W, H)

  // 吸积盘粒子（预渲染 glow 贴图，避免每帧 createRadialGradient）
  if (glowCanvas) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    accetionParticles.forEach(p => {
      p.angle += p.speed * 16.67
      const px = centerX + Math.cos(p.angle) * accR * p.dist
      const py = centerY + Math.sin(p.angle) * accR * p.dist * 0.3
      const drawSize = p.size * 4
      c.globalAlpha = p.alpha
      c.drawImage(glowCanvas!, px - drawSize / 2, py - drawSize / 2, drawSize, drawSize)
    })
    c.restore()
  }

  // 星尘
  for (let i = stardusts.length - 1; i >= 0; i--) {
    const s = stardusts[i]
    s.x += s.vx
    s.y += s.vy
    s.life++

    if (s.life > s.maxLife || s.x < 0 || s.x > W || s.y < 0 || s.y > H) {
      stardusts[i] = createStardust()
      continue
    }

    const fadeIn = Math.min(s.life / 30, 1)
    const fadeOut = Math.max((s.maxLife - s.life) / 30, 0)
    const alpha = s.alpha * Math.min(fadeIn, fadeOut)

    c.beginPath()
    c.arc(s.x, s.y, s.size, 0, Math.PI * 2)
    c.fillStyle = `rgba(255, 255, 255, ${alpha})`
    c.fill()
  }

  // — stars canvas —
  starsCtx.clearRect(0, 0, W, H)
  bgStars.forEach(star => {
    const a = star.alpha * (0.5 + 0.5 * Math.sin(t * star.speed + star.phase))
    starsCtx!.beginPath()
    starsCtx!.arc(star.x, star.y, star.r, 0, Math.PI * 2)
    starsCtx!.fillStyle = `rgba(255,255,255,${a})`
    starsCtx!.fill()
  })

  animFrame = requestAnimationFrame(animate)
}

const handleClose = () => {
  if (window.history.length > 1) {
    router.back()
  } else {
    router.push('/')
  }
}

const handleLogin = async () => {
  if (!formRef.value) return

  await formRef.value.validate(async (valid) => {
    if (valid) {
      loading.value = true
      try {
        const success = await authStore.login(form.username, form.password)
        if (success) {
          isLoggingIn.value = true
          await new Promise(resolve => setTimeout(resolve, 600))
          // 跳转到之前的目标页面(双重读取:query param 优先,localStorage 兜底)
          const redirect = (router.currentRoute.value.query.redirect as string)
            || localStorage.getItem('loginRedirect')
            || '/'
          localStorage.removeItem('loginRedirect')
          if (redirect === '/cloudweave') {
            window.location.href = '/cloudweave/'
          } else {
            router.push(redirect)
          }
        } else {
          ElMessage.error('用户名或密码错误')
        }
      } finally {
        loading.value = false
      }
    }
  })
}

const handleResize = useDebounceFn(() => {
  initCanvases()
}, 200)

onMounted(() => {
  initGlowCanvas()
  initCanvases()
  animate(0)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', handleResize)
})
</script>

<style lang="scss" scoped>
.login-view {
  min-height: 100vh;
  width: 100vw;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;

  /* CSS 星云渐变背景 - 深空宇宙 */
  background:
    radial-gradient(ellipse at 50% 50%, rgba(6, 182, 212, 0.06) 0%, transparent 50%),
    radial-gradient(ellipse at 30% 70%, rgba(124, 58, 237, 0.05) 0%, transparent 40%),
    radial-gradient(ellipse at 70% 30%, rgba(8, 8, 20, 0.08) 0%, transparent 45%),
    linear-gradient(180deg, #030308 0%, #050510 50%, #080818 100%);

  /* 星云旋转层 */
  &::before {
    content: '';
    position: absolute;
    inset: -50%;
    width: 200%;
    height: 200%;
    background:
      conic-gradient(from 0deg at 50% 50%,
        transparent 0deg,
        rgba(124, 58, 237, 0.04) 30deg,
        transparent 60deg,
        rgba(6, 182, 212, 0.03) 120deg,
        transparent 150deg,
        rgba(245, 158, 11, 0.02) 210deg,
        transparent 240deg,
        rgba(124, 58, 237, 0.04) 300deg,
        transparent 360deg);
    animation: nebulaRotate 180s linear infinite;
    z-index: 0;
    pointer-events: none;
  }

  /* 流光扫过层 */
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(
      105deg,
      transparent 0%,
      transparent 35%,
      rgba(124, 58, 237, 0.03) 45%,
      rgba(6, 182, 212, 0.04) 50%,
      rgba(124, 58, 237, 0.03) 55%,
      transparent 65%,
      transparent 100%
    );
    animation: lightSweep 12s ease-in-out infinite;
    z-index: 1;
    pointer-events: none;
  }
}

.effects-canvas {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 1;
  pointer-events: none;
}

.stars-canvas {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  pointer-events: none;
}

.login-card {
  position: relative;
  z-index: 10;
  width: 420px;
  padding: 48px 40px;
  background: rgba(8, 8, 20, 0.75);
  backdrop-filter: blur(28px) saturate(180%);
  -webkit-backdrop-filter: blur(28px) saturate(180%);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 20px;
  box-shadow: 0 8px 48px rgba(0, 0, 0, 0.55), 0 0 64px rgba(124, 58, 237, 0.06);

  .close-btn {
    position: absolute;
    top: 16px;
    right: 16px;
    width: 32px;
    height: 32px;
    border: none;
    background: rgba(255, 255, 255, 0.06);
    border-radius: 8px;
    color: rgba(255, 255, 255, 0.4);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.2s;
    z-index: 20;

    &:hover {
      background: rgba(255, 255, 255, 0.12);
      color: rgba(255, 255, 255, 0.85);
    }
  }
}

.card-header {
  text-align: center;
  margin-bottom: 40px;
  padding-top: 8px;


  h1 {
    font-size: 36px;
    font-weight: 300;
    letter-spacing: 8px;
    background: linear-gradient(135deg, #7C3AED 0%, #8B5CF6 30%, #06B6D4 70%, #22D3EE 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    margin-bottom: 12px;
  }

  p {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.45);
    letter-spacing: 4px;
  }
}

.login-form {
  :deep(.el-form-item) {
    margin-bottom: 24px;
  }

  :deep(.el-input__wrapper) {
    padding: 14px 16px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.07);
    box-shadow: none;
    transition: all 0.3s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(124, 58, 237, 0.25);
    }
    &.is-focus {
      background: rgba(255, 255, 255, 0.08);
      border-color: #8B5CF6;
      box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.12);
    }
  }

  :deep(.el-input__inner) {
    color: #fff;

    &::placeholder {
      color: rgba(255, 255, 255, 0.4);
    }
  }

  :deep(.el-input__prefix) {
    color: rgba(255, 255, 255, 0.4);
  }
}

.form-options {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;

  :deep(.el-checkbox__label) {
    color: rgba(255, 255, 255, 0.5);
  }

  :deep(.el-link) {
    color: #818CF8;

    &:hover {
      color: #A5B4FC;
    }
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
  background: linear-gradient(135deg, #7C3AED 0%, #8B5CF6 50%, #06B6D4 100%);
  color: #fff;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 4px 24px rgba(124, 58, 237, 0.35);

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 36px rgba(124, 58, 237, 0.45);
  }

  &:active {
    transform: translateY(0);
  }
}

.form-footer {
  text-align: center;
  margin-top: 30px;
  color: rgba(255, 255, 255, 0.5);
  font-size: 14px;

  :deep(.el-link) {
    color: #60a5fa;
    margin-left: 4px;

    &:hover {
      color: #93c5fd;
    }
  }
}

.login-overlay {
  position: fixed;
  inset: 0;
  background: linear-gradient(135deg, #0a0a1a 0%, #1a1a3a 50%, #0a0a1a 100%);
  z-index: 1000;
}

.fade-out-enter-active,
.fade-out-leave-active {
  transition: opacity 0.6s ease;
}

.fade-out-enter-from,
.fade-out-leave-to {
  opacity: 0;
}

@keyframes nebulaRotate {
  to { transform: rotate(360deg); }
}

@keyframes lightSweep {
  0%, 100% { transform: translateX(-120%); }
  50% { transform: translateX(120%); }
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .login-card {
    width: 90vw;
    max-width: 400px;
    padding: 36px 24px;
    border-radius: 16px;
  }
  .card-header {
    margin-bottom: 32px;
    h1 {
      font-size: 28px;
      letter-spacing: 4px;
    }
    p { font-size: 13px; }
  }
  .login-form :deep(.el-input__wrapper) {
    padding: 12px 14px;
  }
  .submit-btn {
    height: 48px;
    font-size: 15px;
  }
}
</style>

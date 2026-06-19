<!--
  注册页
  包含：用户名/邮箱/密码注册表单
-->
<template>
  <div class="auth-view">
    <!-- Canvas: 银河效果 -->
    <canvas ref="effectsCanvasRef" class="effects-canvas"></canvas>
    
    <!-- Canvas: 背景星星 -->
    <canvas ref="starsCanvasRef" class="stars-canvas"></canvas>
    
    <!-- 注册卡片 -->
    <div class="auth-card">
      <div class="card-header">
        <h1>超导智联</h1>
        <p>加入我们，开启智慧之旅</p>
      </div>
      
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        class="register-form"
        @submit.prevent="handleRegister"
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
        
        <el-form-item prop="email">
          <el-input
            v-model="form.email"
            placeholder="请输入邮箱（选填）"
            size="large"
            :prefix-icon="Message"
            class="custom-input"
          />
        </el-form-item>
        
        <el-form-item prop="inviteCode">
          <el-input
            v-model="form.inviteCode"
            placeholder="请输入邀请码"
            size="large"
            :prefix-icon="Ticket"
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
        
        <el-form-item prop="confirmPassword">
          <el-input
            v-model="form.confirmPassword"
            type="password"
            placeholder="请确认密码"
            size="large"
            :prefix-icon="Lock"
            show-password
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
            @click="handleRegister"
          >
            注 册
          </el-button>
        </el-form-item>
      </el-form>
      
      <div class="form-footer">
        <span>已有账号？</span>
        <el-link type="primary" @click="$router.push('/login')">
          立即登录
        </el-link>
      </div>
      <div class="form-footer" style="margin-top: 12px;">
        <el-link @click="$router.push('/')">← 返回首页</el-link>
      </div>
    </div>
  </div>
</template>

<!--
  注册页
  包含：用户名/邮箱/密码注册表单
-->
<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { User, Lock, Message, Ticket } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import type { FormInstance, FormRules } from 'element-plus'

const router = useRouter()
const authStore = useAuthStore()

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
  username: '',
  email: '',
  inviteCode: '',
  password: '',
  confirmPassword: ''
})

const validateConfirmPassword = (rule: any, value: string, callback: any) => {
  if (value !== form.password) {
    callback(new Error('两次输入的密码不一致'))
  } else {
    callback()
  }
}

const rules: FormRules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { min: 3, max: 20, message: '用户名长度为 3-20 个字符', trigger: 'blur' }
  ],
  email: [
    { type: 'email', message: '请输入正确的邮箱格式', trigger: 'blur' }
  ],
  inviteCode: [
    { required: true, message: '请输入邀请码', trigger: 'blur' },
    { min: 4, max: 32, message: '邀请码格式不正确', trigger: 'blur' }
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, message: '密码至少 6 个字符', trigger: 'blur' }
  ],
  confirmPassword: [
    { required: true, message: '请确认密码', trigger: 'blur' },
    { validator: validateConfirmPassword, trigger: 'blur' }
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

const handleRegister = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (valid) {
      loading.value = true
      try {
        const success = await authStore.register(form.username, form.email, form.password, form.inviteCode)
        if (success) {
          ElMessage.success('注册成功！请登录')
          router.push('/login')
        } else {
          ElMessage.error('注册失败，请重试')
        }
      } finally {
        loading.value = false
      }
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

  /* CSS 星云渐变背景 — 替代 blackhole-bg.jpg */
  background:
    radial-gradient(ellipse at 50% 50%, rgba(96, 165, 250, 0.08) 0%, transparent 50%),
    radial-gradient(ellipse at 30% 70%, rgba(120, 60, 200, 0.06) 0%, transparent 40%),
    radial-gradient(ellipse at 70% 30%, rgba(60, 40, 120, 0.05) 0%, transparent 45%),
    linear-gradient(180deg, #06060f 0%, #0a0a1a 50%, #080818 100%);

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
        rgba(96, 165, 250, 0.04) 30deg,
        transparent 60deg,
        rgba(167, 139, 250, 0.03) 120deg,
        transparent 150deg,
        rgba(244, 114, 182, 0.03) 210deg,
        transparent 240deg,
        rgba(96, 165, 250, 0.04) 300deg,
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
      rgba(96, 165, 250, 0.03) 45%,
      rgba(167, 139, 250, 0.05) 50%,
      rgba(96, 165, 250, 0.03) 55%,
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
  
  h1 {
    font-size: 36px;
    font-weight: 200;
    letter-spacing: 8px;
    background: linear-gradient(135deg, #60a5fa 0%, #a78bfa 40%, #f472b6 70%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    margin-bottom: 12px;
  }
  
  p {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.5);
    letter-spacing: 4px;
  }
}

.register-form {
  :deep(.el-form-item) {
    margin-bottom: 20px;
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
  color: rgba(255, 255, 255, 0.5);
  font-size: 14px;
  
  :deep(.el-link) {
    color: #60a5fa;
    margin-left: 4px;
    &:hover { color: #93c5fd; }
  }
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
  .auth-card {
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

    p {
      font-size: 13px;
    }
  }

  .register-form :deep(.el-input__wrapper) {
    padding: 12px 14px;
  }

  .submit-btn {
    height: 48px;
    font-size: 15px;
  }

  .form-footer {
    font-size: 13px;
  }
}
</style>

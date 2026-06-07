<!--
  3D 星空宇宙组件

  视觉层次：
    1. 2000 颗粒子背景星（深空）
    2. 3D 太阳（中心，金橙渐变 + 外围光晕）
    3. 10 颗 3D 行星（沿轨道运行，产品色）
    4. 轨道环（半透明）
    5. OrbitControls（旋转/缩放）
    6. Raycaster（点击行星弹出详情）

  交互：鼠标拖拽旋转，滚轮缩放，点击行星打开产品弹窗
-->
<template>
  <div ref="containerRef" class="starfield-3d">
    <!-- 3D/2D 切换按钮 -->
    <button class="mode-toggle" @click="$emit('toggle')" title="切换到 2D 视图">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <line x1="3" y1="9" x2="21" y2="9" />
        <line x1="9" y1="21" x2="9" y2="9" />
      </svg>
      <span>3D</span>
    </button>

    <!-- 中心标题覆盖 -->
    <div class="center-overlay">
      <h1>超导智联</h1>
      <div class="sub">CHOUDAO ZHILIAN</div>
    </div>

    <!-- 底部提示 -->
    <div class="hint">— 拖拽旋转 · 滚轮缩放 · 点击行星探索产品 —</div>

    <!-- 产品弹窗（复用 2D 样式） -->
    <Transition name="modal">
      <div v-if="showModal" class="modal-overlay" @click.self="closeModal">
        <div class="modal" :style="{ '--glow': currentProduct?.color }">
          <button class="close-btn" @click="closeModal">×</button>
          <div class="star-icon" :style="{ background: `linear-gradient(135deg, ${currentProduct?.color}, ${currentProduct?.color2})` }">
            {{ currentProduct?.icon }}
          </div>
          <h2>{{ currentProduct?.name }}</h2>
          <div class="subtitle">{{ currentProduct?.subtitle }}</div>
          <div class="desc">{{ currentProduct?.description }}</div>
          <button
            class="action-btn"
            :style="{ background: `linear-gradient(135deg, ${currentProduct?.color}, ${currentProduct?.color2})` }"
            @click="handleAction"
          >
            探 索 此 星
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from 'vue'
import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  SphereGeometry,
  RingGeometry,
  TorusGeometry,
  Mesh,
  MeshStandardMaterial,
  MeshBasicMaterial,
  BufferGeometry,
  Float32BufferAttribute,
  PointsMaterial,
  Points,
  PointLight,
  AmbientLight,
  Raycaster,
  Vector2,
  Color,
  AdditiveBlending,
  Group,
  BackSide,
  FrontSide,
  type Intersection,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import { getStarfieldServices } from '@/api/admin'
import { useAuthStore } from '@/stores/auth'
import { useRouter } from 'vue-router'

interface Product {
  id: string
  name: string
  subtitle: string
  icon: string
  color: string
  color2: string
  description: string
  url: string
  sortOrder: number
}

interface PlanetData {
  product: Product
  orbitRadius: number
  orbitSpeed: number
  orbitOffset: number
  tilt: number
  size: number
  angle: number
  mesh: Mesh
  glowMesh: Mesh
  ringMesh?: Mesh
}

const emit = defineEmits(['toggle'])
const containerRef = ref<HTMLDivElement>()
const showModal = ref(false)
const currentProduct = ref<Product | null>(null)

const auth = useAuthStore()
const router = useRouter()
const isLoggedIn = ref(false)

// Three.js refs
let scene: Scene
let camera: PerspectiveCamera
let renderer: WebGLRenderer
let controls: OrbitControls
let planets: PlanetData[] = []
let animationId: number
let raycaster: Raycaster
let mouse: Vector2

// 产品颜色映射
const colorMap: Record<string, string> = {
  '#60a5fa': '#60a5fa',
  '#f59e0b': '#f59e0b',
  '#10b981': '#10b981',
  '#8b5cf6': '#8b5cf6',
  '#ef4444': '#ef4444',
  '#ec4899': '#ec4899',
  '#06b6d4': '#06b6d4',
  '#f97316': '#f97316',
  '#22c55e': '#22c55e',
  '#6366f1': '#6366f1',
}

const defaultProducts: Product[] = [
  { id: '1', name: 'OpenClaw', subtitle: 'AI Gateway', icon: '🦀', color: '#f59e0b', color2: '#d97706', description: 'AI 网关', url: '#', sortOrder: 1 },
  { id: '2', name: '云锻造', subtitle: 'Cloud Forge', icon: '☁️', color: '#60a5fa', color2: '#3b82f6', description: '云服务', url: '#', sortOrder: 2 },
  { id: '3', name: 'LumenX', subtitle: 'Light Engine', icon: '💡', color: '#22c55e', color2: '#16a34a', description: '渲染引擎', url: '#', sortOrder: 3 },
  { id: '4', name: 'DataVault', subtitle: 'Storage', icon: '🗄️', color: '#8b5cf6', color2: '#7c3aed', description: '数据存储', url: '#', sortOrder: 4 },
  { id: '5', name: 'Nexus', subtitle: 'API Hub', icon: '🔗', color: '#06b6d4', color2: '#0891b2', description: 'API 中心', url: '#', sortOrder: 5 },
  { id: '6', name: 'FrostWall', subtitle: 'Security', icon: '🛡️', color: '#ec4899', color2: '#db2777', description: '安全防护', url: '#', sortOrder: 6 },
  { id: '7', name: 'Pulse', subtitle: 'Analytics', icon: '📊', color: '#f97316', color2: '#ea580c', description: '数据分析', url: '#', sortOrder: 7 },
  { id: '8', name: 'Quantum', subtitle: 'Compute', icon: '⚛️', color: '#6366f1', color2: '#4f46e5', description: '量子计算', url: '#', sortOrder: 8 },
  { id: '9', name: 'Synapse', subtitle: 'AI Model', icon: '🧠', color: '#ef4444', color2: '#dc2626', description: 'AI 模型', url: '#', sortOrder: 9 },
  { id: '10', name: 'Echo', subtitle: 'Messaging', icon: '💬', color: '#10b981', color2: '#059669', description: '消息服务', url: '#', sortOrder: 10 },
]

function createSun(radius: number): Group {
  const sunGroup = new Group()

  // 太阳核心
  const sunGeo = new SphereGeometry(radius, 64, 64)
  const sunMat = new MeshBasicMaterial({ color: 0xff8c00 })
  const sunMesh = new Mesh(sunGeo, sunMat)
  sunGroup.add(sunMesh)

  // 光晕层（大球，外部材质）
  const glowGeo = new SphereGeometry(radius * 2.2, 32, 32)
  const glowMat = new MeshBasicMaterial({
    color: 0xff6600,
    transparent: true,
    opacity: 0.15,
    side: BackSide,
  })
  const glowMesh = new Mesh(glowGeo, glowMat)
  sunGroup.add(glowMesh)

  // 内层光晕
  const innerGlowGeo = new SphereGeometry(radius * 1.4, 32, 32)
  const innerGlowMat = new MeshBasicMaterial({
    color: 0xffa500,
    transparent: true,
    opacity: 0.25,
    side: BackSide,
  })
  const innerGlow = new Mesh(innerGlowGeo, innerGlowMat)
  sunGroup.add(innerGlow)

  // 点光源
  const pointLight = new PointLight(0xff8c00, 2, radius * 10)
  sunGroup.add(pointLight)

  // 日冕环
  const coronaGeo = new TorusGeometry(radius * 1.6, 0.2, 16, 100)
  const coronaMat = new MeshBasicMaterial({
    color: 0xffaa00,
    transparent: true,
    opacity: 0.4,
  })
  const corona = new Mesh(coronaGeo, coronaMat)
  corona.rotation.x = Math.PI * 0.3
  sunGroup.add(corona)

  const corona2Geo = new TorusGeometry(radius * 1.8, 0.15, 16, 80)
  const corona2 = new Mesh(corona2Geo, coronaMat.clone())
  corona2.rotation.x = Math.PI * 0.6
  corona2.rotation.y = Math.PI * 0.25
  sunGroup.add(corona2)

  return sunGroup
}

function createPlanetMesh(product: Product, size: number): { mesh: Mesh; glowMesh: Mesh; ringMesh?: Mesh } {
  const color = product.color || '#60a5fa'
  const c = new Color(color)

  // 行星球体
  const geo = new SphereGeometry(size, 32, 32)
  const mat = new MeshStandardMaterial({
    color: c,
    roughness: 0.5,
    metalness: 0.1,
    emissive: c,
    emissiveIntensity: 0.3,
  })
  const mesh = new Mesh(geo, mat)

  // 光晕
  const glowGeo = new SphereGeometry(size * 2.2, 32, 32)
  const glowMat = new MeshBasicMaterial({
    color: c,
    transparent: true,
    opacity: 0.12,
    blending: AdditiveBlending,
  })
  const glowMesh = new Mesh(glowGeo, glowMat)

  // 部分行星带环（30% 概率）
  let ringMesh: Mesh | undefined
  if (Math.random() > 0.7) {
    const ringGeo = new RingGeometry(size * 1.5, size * 2.2, 64)
    const ringMat = new MeshBasicMaterial({
      color: c,
      side: BackSide,
      transparent: true,
      opacity: 0.5,
    })
    ringMesh = new Mesh(ringGeo, ringMat)
    ringMesh.rotation.x = Math.PI * 0.5 + Math.random() * 0.5
  }

  return { mesh, glowMesh, ringMesh }
}

function createStarField(count: number): Points {
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)

  for (let i = 0; i < count; i++) {
    // 球面均匀分布
    const theta = Math.random() * Math.PI * 2
    const phi = Math.acos(2 * Math.random() - 1)
    const r = 8 + Math.random() * 12
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
    positions[i * 3 + 2] = r * Math.cos(phi)

    colors[i * 3] = 0.8 + Math.random() * 0.2
    colors[i * 3 + 1] = 0.7 + Math.random() * 0.3
    colors[i * 3 + 2] = 0.6 + Math.random() * 0.4
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))

  const mat = new PointsMaterial({
    size: 0.03,
    vertexColors: true,
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.8,
  })

  return new Points(geo, mat)
}

function createOrbitRing(radius: number, opacity: number = 0.15): Mesh {
  const geo = new RingGeometry(radius - 0.02, radius + 0.02, 128)
  const mat = new MeshBasicMaterial({
    color: 0xffffff,
    side: BackSide,
    transparent: true,
    opacity,
  })
  const ring = new Mesh(geo, mat)
  ring.rotation.x = -Math.PI / 2
  return ring
}

async function initScene() {
  if (!containerRef.value) return

  const W = containerRef.value.clientWidth
  const H = containerRef.value.clientHeight

  // Scene
  scene = new Scene()
  scene.background = new Color(0x050510)

  // Camera
  camera = new PerspectiveCamera(50, W / H, 0.1, 100)
  camera.position.set(0, 5, 12)
  camera.lookAt(0, 0, 0)

  // Renderer
  renderer = new WebGLRenderer({ antialias: true, alpha: false })
  renderer.setSize(W, H)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = false
  containerRef.value.appendChild(renderer.domElement)

  // Controls
  controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.minDistance = 4
  controls.maxDistance = 25
  controls.maxPolarAngle = Math.PI * 0.75
  controls.autoRotate = true
  controls.autoRotateSpeed = 0.3
  controls.target.set(0, 0, 0)

  // Lights
  scene.add(new AmbientLight(0x333344, 0.5))

  // Sun at center
  const sun = createSun(1.2)
  scene.add(sun)

  // Background stars
  const stars = createStarField(2000)
  scene.add(stars)

  // ====== 加载产品数据 ======
  let products: Product[] = []
  try {
    const res = await getStarfieldServices()
    if (res && Array.isArray(res) && res.length > 0) {
      products = res as Product[]
    }
  } catch {
    console.warn('[Starfield3D] 获取服务列表失败，使用默认数据')
  }
  if (products.length === 0) products = defaultProducts

  // ====== 创建行星 ======
  raycaster = new Raycaster()
  mouse = new Vector2()
  planets = []

  products.slice(0, 10).forEach((product, index) => {
    const orbitRadius = 3.5 + index * 0.55
    const orbitSpeed = 0.3 - index * 0.02
    const orbitOffset = (index / products.length) * Math.PI * 2
    const size = 0.2 + Math.random() * 0.2

    const { mesh, glowMesh, ringMesh } = createPlanetMesh(product, size)

    const planetData: PlanetData = {
      product,
      orbitRadius,
      orbitSpeed,
      orbitOffset,
      tilt: (Math.random() - 0.5) * 0.3,
      size,
      angle: 0,
      mesh,
      glowMesh,
      ringMesh,
    }

    // 初始位置
    planetData.angle = orbitOffset
    const x = Math.cos(planetData.angle) * orbitRadius
    const z = Math.sin(planetData.angle) * orbitRadius
    const y = Math.sin(planetData.angle * 2) * planetData.tilt * orbitRadius * 0.3
    mesh.position.set(x, y, z)
    glowMesh.position.copy(mesh.position)

    if (ringMesh) {
      ringMesh.position.copy(mesh.position)
      scene.add(ringMesh)
    }

    scene.add(mesh)
    scene.add(glowMesh)

    // 轨道环
    const orbit = createOrbitRing(orbitRadius, 0.06)
    orbit.position.y = 0
    scene.add(orbit)

    planets.push(planetData)
  })

  // 开始渲染循环
  animate()
}

function animate() {
  animationId = requestAnimationFrame(animate)

  const t = Date.now() * 0.001

  // 更新行星位置
  for (const p of planets) {
    p.angle += p.orbitSpeed * 0.01
    const x = Math.cos(p.angle + p.orbitOffset) * p.orbitRadius
    const z = Math.sin(p.angle + p.orbitOffset) * p.orbitRadius
    const y = Math.sin(p.angle * 1.7) * p.tilt * p.orbitRadius * 0.25

    p.mesh.position.set(x, y, z)
    p.mesh.rotation.y += 0.01
    p.glowMesh.position.copy(p.mesh.position)
    if (p.ringMesh) {
      p.ringMesh.position.copy(p.mesh.position)
      p.ringMesh.rotation.z += 0.003
    }
  }

  controls.update()
  renderer.render(scene, camera)
}

function handleResize() {
  if (!containerRef.value || !renderer || !camera) return
  const W = containerRef.value.clientWidth
  const H = containerRef.value.clientHeight
  camera.aspect = W / H
  camera.updateProjectionMatrix()
  renderer.setSize(W, H)
}

function handleClick(event: MouseEvent) {
  if (!containerRef.value || !raycaster || !camera || planets.length === 0) return

  const rect = containerRef.value.getBoundingClientRect()
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
  mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

  raycaster.setFromCamera(mouse, camera)

  const meshes = planets.map(p => p.mesh)
  const intersects = raycaster.intersectObjects(meshes)

  if (intersects.length > 0) {
    const clickedMesh = intersects[0].object as Mesh
    const planet = planets.find(p => p.mesh === clickedMesh)
    if (planet) {
      currentProduct.value = planet.product
      showModal.value = true
      controls.autoRotate = false
    }
  }
}

function closeModal() {
  showModal.value = false
  currentProduct.value = null
  controls.autoRotate = true
}

function handleAction() {
  if (!isLoggedIn.value) {
    router.push('/login')
    return
  }
  if (currentProduct.value?.url) {
    window.open(currentProduct.value.url, '_blank')
  }
}

function cleanup() {
  if (animationId) cancelAnimationFrame(animationId)
  if (renderer) {
    renderer.dispose()
    if (containerRef.value) {
      containerRef.value.innerHTML = ''
    }
  }
  if (controls) controls.dispose()
}

onMounted(async () => {
  isLoggedIn.value = !!auth.token
  await nextTick()
  initScene()
  window.addEventListener('resize', handleResize)
  if (containerRef.value) {
    containerRef.value.addEventListener('click', handleClick)
  }
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  if (containerRef.value) {
    containerRef.value.removeEventListener('click', handleClick)
  }
  cleanup()
})
</script>

<style scoped>
.starfield-3d {
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
}

.starfield-3d canvas {
  display: block;
}

/* 切换按钮 */
.mode-toggle {
  position: absolute;
  top: 12px;
  right: 16px;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 20px;
  color: rgba(255, 255, 255, 0.7);
  font-size: 13px;
  cursor: pointer;
  backdrop-filter: blur(10px);
  transition: all 0.3s;
}

.mode-toggle:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.25);
  color: #fff;
}

/* 中心标题覆盖 */
.center-overlay {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 5;
  text-align: center;
  pointer-events: none;
}

.center-overlay h1 {
  font-size: clamp(28px, 5vw, 48px);
  font-weight: 300;
  letter-spacing: 8px;
  background: linear-gradient(135deg,
    rgba(255, 200, 100, 0.9),
    rgba(255, 150, 50, 0.9),
    rgba(255, 180, 60, 0.9));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin: 0;
}

.center-overlay .sub {
  font-size: clamp(10px, 1.5vw, 14px);
  letter-spacing: 4px;
  color: rgba(255, 255, 255, 0.3);
  margin-top: 8px;
}

/* 底部提示 */
.hint {
  position: absolute;
  bottom: 28px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 5;
  font-size: 13px;
  letter-spacing: 2px;
  color: rgba(255, 255, 255, 0.25);
  pointer-events: none;
}

/* 弹窗（复用 2D 样式） */
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(20px);
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal {
  background: rgba(20, 20, 40, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 20px;
  padding: 48px;
  max-width: 520px;
  width: 90%;
  position: relative;
  box-shadow: 0 0 80px rgba(96, 165, 250, 0.15);
}

.close-btn {
  position: absolute;
  top: 16px;
  right: 20px;
  background: none;
  border: none;
  color: rgba(255, 255, 255, 0.4);
  font-size: 24px;
  cursor: pointer;
  transition: color 0.2s;
}
.close-btn:hover { color: #fff; }

.star-icon {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  margin: 0 auto 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28px;
}

.modal h2 {
  font-size: 24px;
  font-weight: 500;
  text-align: center;
  margin-bottom: 8px;
  letter-spacing: 2px;
  color: #fff;
}

.modal .subtitle {
  text-align: center;
  color: rgba(255, 255, 255, 0.5);
  font-size: 13px;
  margin-bottom: 24px;
  letter-spacing: 1px;
}

.modal .desc {
  font-size: 15px;
  line-height: 1.8;
  color: rgba(255, 255, 255, 0.7);
  margin-bottom: 24px;
}

.action-btn {
  display: block;
  width: 100%;
  padding: 14px;
  border: none;
  border-radius: 12px;
  font-size: 15px;
  font-weight: 500;
  cursor: pointer;
  letter-spacing: 2px;
  color: #fff;
  transition: transform 0.2s;
}
.action-btn:hover { transform: translateY(-2px); }

/* 弹窗动画 */
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.4s ease;
}
.modal-enter-active .modal,
.modal-leave-active .modal {
  transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1);
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-from .modal,
.modal-leave-to .modal {
  transform: scale(0.9) translateY(20px);
}
</style>

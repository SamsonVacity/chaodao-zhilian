<!--
  太阳系 3D 视图

  视觉层次：
    1. 2000 颗粒子星空背景
    2. 太阳（多层：内核+光晕+日冕粒子+动态耀斑）
    3. 8 颗行星按真实比例/颜色/特征渲染
    4. 轨道环线
    5. OrbitControls + Raycaster 交互
-->
<template>
  <div ref="containerRef" class="starfield-3d">
    <div class="brand-overlay">
      <span class="brand-char" style="animation-delay:0s">超</span>
      <span class="brand-char" style="animation-delay:0.15s">导</span>
      <span class="brand-char" style="animation-delay:0.3s">智</span>
      <span class="brand-char" style="animation-delay:0.45s">联</span>
    </div>
    <div class="hint">— 拖拽旋转 · 滚轮缩放 · 点击行星 —</div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import {
  Scene, PerspectiveCamera, WebGLRenderer,
  SphereGeometry, RingGeometry, Mesh,
  MeshStandardMaterial, MeshBasicMaterial, MeshPhongMaterial,
  BufferGeometry, Float32BufferAttribute,
  PointsMaterial, Points,
  PointLight, AmbientLight, DirectionalLight,
  Raycaster, Vector2, Color, AdditiveBlending,
  Group, BackSide, DoubleSide, TextureLoader,
  CanvasTexture
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'

// ====== 太阳系行星定义 ======
interface PlanetDef {
  name: string; enName: string; color: string; color2: string
  size: number; orbitRadius: number; orbitSpeed: number
  hasRing: boolean; ringColor?: string; ringInner?: number; ringOuter?: number
  tilt: number; textureGen: (ctx: CanvasRenderingContext2D, size: number) => void
}

const planets: PlanetDef[] = [
  {
    name: '水星', enName: 'MERCURY', color: '#b0ada6', color2: '#8a8780',
    size: 0.38, orbitRadius: 4, orbitSpeed: 0.048,
    hasRing: false, tilt: 0.03,
    textureGen(ctx, s) {
      const g = ctx.createLinearGradient(0, 0, 0, s)
      g.addColorStop(0, '#c4c1ba'); g.addColorStop(0.3, '#b0ada6')
      g.addColorStop(0.6, '#9a978f'); g.addColorStop(1, '#8a8780')
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 800; i++) {
        ctx.fillStyle = `rgba(${180+Math.random()*75},${175+Math.random()*75},${165+Math.random()*75},${0.3+Math.random()*0.5})`
        ctx.beginPath(); ctx.arc(Math.random()*s, Math.random()*s, Math.random()*3+0.5, 0, Math.PI*2); ctx.fill()
      }
    }
  },
  {
    name: '金星', enName: 'VENUS', color: '#e6c229', color2: '#c4952a',
    size: 0.95, orbitRadius: 6.5, orbitSpeed: 0.035,
    hasRing: false, tilt: 2.64,
    textureGen(ctx, s) {
      const g = ctx.createLinearGradient(0, 0, 0, s)
      g.addColorStop(0, '#f5e6a3'); g.addColorStop(0.3, '#e6c229')
      g.addColorStop(0.7, '#d4a832'); g.addColorStop(1, '#c4952a')
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 400; i++) {
        const y = Math.random() * s; const a = 0.1 + Math.random() * 0.4
        ctx.strokeStyle = `rgba(255,240,200,${a})`; ctx.lineWidth = Math.random() * 20 + 5
        ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(s*0.5, y+(Math.random()-0.5)*s*0.3, s, y); ctx.stroke()
      }
    }
  },
  {
    name: '地球', enName: 'EARTH', color: '#4a90d9', color2: '#2d6e3f',
    size: 1.0, orbitRadius: 9, orbitSpeed: 0.029,
    hasRing: false, tilt: 0.41,
    textureGen(ctx, s) {
      const waterG = ctx.createLinearGradient(0, 0, 0, s)
      waterG.addColorStop(0, '#1a5276'); waterG.addColorStop(0.3, '#2980b9')
      waterG.addColorStop(0.5, '#2471a3'); waterG.addColorStop(0.7, '#2980b9')
      waterG.addColorStop(1, '#1a5276')
      ctx.fillStyle = waterG; ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 300; i++) {
        const x = Math.random() * s; const y = Math.random() * s
        const r = Math.random() * s * 0.15 + 3
        ctx.fillStyle = `rgba(${30+Math.random()*40},${100+Math.random()*80},${50+Math.random()*60},0.6)`
        ctx.beginPath(); ctx.ellipse(x, y, r, r*0.6, Math.random()*Math.PI, 0, Math.PI*2); ctx.fill()
      }
      const iceCapG = ctx.createLinearGradient(0, 0, 0, s*0.15)
      iceCapG.addColorStop(0, 'rgba(255,255,255,0.8)'); iceCapG.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = iceCapG; ctx.fillRect(0, 0, s, s*0.15)
      ctx.fillRect(0, s*0.85, s, s*0.15)
      ctx.fillStyle = 'rgba(255,255,255,0.3)'
      for (let i = 0; i < 20; i++) {
        const cx = Math.random() * s; const cy = Math.random() * s
        ctx.beginPath(); ctx.arc(cx, cy, Math.random()*s*0.08, 0, Math.PI*2); ctx.fill()
      }
    }
  },
  {
    name: '火星', enName: 'MARS', color: '#c1440e', color2: '#8b2500',
    size: 0.53, orbitRadius: 12, orbitSpeed: 0.024,
    hasRing: false, tilt: 0.44,
    textureGen(ctx, s) {
      const g = ctx.createLinearGradient(0, 0, 0, s)
      g.addColorStop(0, '#d4754a'); g.addColorStop(0.3, '#c1440e')
      g.addColorStop(0.7, '#a8360a'); g.addColorStop(1, '#8b2500')
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 600; i++) {
        ctx.fillStyle = `rgba(${180+Math.random()*75},${50+Math.random()*60},${10+Math.random()*30},${0.3+Math.random()*0.5})`
        ctx.beginPath(); ctx.arc(Math.random()*s, Math.random()*s, Math.random()*2.5+0.3, 0, Math.PI*2); ctx.fill()
      }
      ctx.fillStyle = 'rgba(255,255,255,0.2)'
      ctx.beginPath(); ctx.arc(s*0.15, s*0.8, s*0.08, 0, Math.PI*2); ctx.fill()
    }
  },
  {
    name: '木星', enName: 'JUPITER', color: '#c9a87c', color2: '#8b6914',
    size: 2.8, orbitRadius: 17, orbitSpeed: 0.013,
    hasRing: false, tilt: 0.05,
    textureGen(ctx, s) {
      const g = ctx.createLinearGradient(0, 0, 0, s)
      g.addColorStop(0, '#e8d5b0'); g.addColorStop(0.08, '#c9a87c')
      g.addColorStop(0.15, '#e0c895'); g.addColorStop(0.22, '#b8965a')
      g.addColorStop(0.30, '#d4b87a'); g.addColorStop(0.38, '#c19a4a')
      g.addColorStop(0.45, '#e8d5b0'); g.addColorStop(0.50, '#c2843a')
      g.addColorStop(0.58, '#d4a86a'); g.addColorStop(0.65, '#b87a3a')
      g.addColorStop(0.75, '#e0c895'); g.addColorStop(0.85, '#c9a87c')
      g.addColorStop(0.92, '#d4b87a'); g.addColorStop(1, '#b8965a')
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 200; i++) {
        ctx.strokeStyle = `rgba(${180+Math.random()*75},${120+Math.random()*80},${40+Math.random()*60},0.3)`
        ctx.lineWidth = Math.random() * 8 + 1
        ctx.beginPath(); ctx.moveTo(0, Math.random()*s); ctx.lineTo(s, Math.random()*s+Math.random()*3); ctx.stroke()
      }
      // Great Red Spot
      const grsY = s * 0.52; const grsX = s * 0.6
      const grsG = ctx.createRadialGradient(grsX, grsY, 0, grsX, grsY, s*0.08)
      grsG.addColorStop(0, '#d45a3a'); grsG.addColorStop(0.5, '#c2442a'); grsG.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = grsG; ctx.beginPath(); ctx.ellipse(grsX, grsY, s*0.08, s*0.04, 0, 0, Math.PI*2); ctx.fill()
    }
  },
  {
    name: '土星', enName: 'SATURN', color: '#e8d5a3', color2: '#c4a855',
    size: 2.4, orbitRadius: 22, orbitSpeed: 0.009,
    hasRing: true, ringColor: '#d4c888', ringInner: 1.3, ringOuter: 2.1, tilt: 0.47,
    textureGen(ctx, s) {
      const g = ctx.createLinearGradient(0, 0, 0, s)
      g.addColorStop(0, '#f5ecc8'); g.addColorStop(0.2, '#e8d5a3')
      g.addColorStop(0.4, '#f0e0b8'); g.addColorStop(0.5, '#dcc898')
      g.addColorStop(0.65, '#edd9a8'); g.addColorStop(0.8, '#e8d5a3')
      g.addColorStop(1, '#d4c090')
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 300; i++) {
        ctx.strokeStyle = `rgba(255,240,200,${0.1+Math.random()*0.3})`
        ctx.lineWidth = Math.random() * 6 + 1
        ctx.beginPath(); ctx.moveTo(0, Math.random()*s); ctx.lineTo(s, Math.random()*s+Math.random()*2); ctx.stroke()
      }
    }
  },
  {
    name: '天王星', enName: 'URANUS', color: '#7ec8e3', color2: '#4a90b8',
    size: 1.6, orbitRadius: 27, orbitSpeed: 0.007,
    hasRing: false, tilt: 1.71,
    textureGen(ctx, s) {
      const g = ctx.createLinearGradient(0, 0, 0, s)
      g.addColorStop(0, '#b8e6f0'); g.addColorStop(0.3, '#7ec8e3')
      g.addColorStop(0.6, '#5ba8d0'); g.addColorStop(1, '#4a90b8')
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 200; i++) {
        ctx.strokeStyle = `rgba(200,240,255,${0.05+Math.random()*0.2})`
        ctx.lineWidth = Math.random() * 4 + 0.5
        ctx.beginPath(); ctx.moveTo(0, Math.random()*s); ctx.lineTo(s, Math.random()*s); ctx.stroke()
      }
    }
  },
  {
    name: '海王星', enName: 'NEPTUNE', color: '#3f54ba', color2: '#1a237e',
    size: 1.5, orbitRadius: 31, orbitSpeed: 0.005,
    hasRing: false, tilt: 0.49,
    textureGen(ctx, s) {
      const g = ctx.createLinearGradient(0, 0, 0, s)
      g.addColorStop(0, '#5c6bc0'); g.addColorStop(0.3, '#3f54ba')
      g.addColorStop(0.6, '#2a3f9e'); g.addColorStop(1, '#1a237e')
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 200; i++) {
        ctx.strokeStyle = `rgba(180,200,255,${0.05+Math.random()*0.25})`
        ctx.lineWidth = Math.random() * 3 + 0.5
        ctx.beginPath(); ctx.moveTo(0, Math.random()*s); ctx.lineTo(s, Math.random()*s); ctx.stroke()
      }
      // brighter spots
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = `rgba(200,220,255,${0.3+Math.random()*0.4})`
        ctx.beginPath(); ctx.arc(Math.random()*s, Math.random()*s, Math.random()*4+1, 0, Math.PI*2); ctx.fill()
      }
    }
  }
]

const containerRef = ref<HTMLDivElement>()
let renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, controls: OrbitControls
let raycaster: Raycaster, mouse = new Vector2()
let sunGroup: Group, planetGroups: Group[] = []
let sunParticles: Points, coronaGlow: Mesh
let animId = 0
const clock = { t: 0, dt: 0, last: 0 }

function createSunTexture() {
  const size = 512; const c = document.createElement('canvas'); c.width = c.height = size
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2)
  g.addColorStop(0, '#fffde8'); g.addColorStop(0.15, '#ffea80')
  g.addColorStop(0.35, '#ffb833'); g.addColorStop(0.55, '#ff8800')
  g.addColorStop(0.75, '#e65100'); g.addColorStop(1, '#bf360c')
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size)
  // Add granular surface detail
  for (let i = 0; i < 5000; i++) {
    const x = Math.random()*size, y = Math.random()*size
    const dist = Math.sqrt((x-size/2)**2+(y-size/2)**2)/(size/2)
    if (dist > 0.95) continue
    const alpha = 0.1 + Math.random()*0.4*(1-dist)
    ctx.fillStyle = `rgba(255,${200+Math.random()*55},${50+Math.random()*100},${alpha})`
    ctx.beginPath(); ctx.arc(x, y, Math.random()*3+0.5, 0, Math.PI*2); ctx.fill()
  }
  // bright spots / faculae
  for (let i = 0; i < 80; i++) {
    const x = size*0.3+Math.random()*size*0.4, y = Math.random()*size
    ctx.fillStyle = `rgba(255,255,220,${0.2+Math.random()*0.4})`
    ctx.beginPath(); ctx.ellipse(x, y, Math.random()*20+3, Math.random()*10+2, Math.random()*Math.PI, 0, Math.PI*2); ctx.fill()
  }
  return new CanvasTexture(c)
}

function createPlanetTexture(gen: (ctx: CanvasRenderingContext2D, size: number) => void) {
  const size = 512; const c = document.createElement('canvas'); c.width = c.height = size
  const ctx = c.getContext('2d')!
  gen(ctx, size)
  return new CanvasTexture(c)
}

function createRingTexture() {
  const size = 512; const c = document.createElement('canvas'); c.width = c.height = size
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size/2, size/2, size*0.28, size/2, size/2, size*0.48)
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.15, 'rgba(210,200,170,0.1)')
  g.addColorStop(0.25, 'rgba(220,210,180,0.7)'); g.addColorStop(0.35, 'rgba(200,185,150,0.9)')
  g.addColorStop(0.4, 'rgba(180,170,140,0.6)'); g.addColorStop(0.43, 'rgba(0,0,0,0)')
  g.addColorStop(0.46, 'rgba(180,170,140,0.4)'); g.addColorStop(0.47, 'rgba(200,185,155,0.3)'); g.addColorStop(0.5, 'rgba(0,0,0,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size)
  return new CanvasTexture(c)
}


function createStarfieldBackground() {
  const size = 2048; const h = size/2; const c = document.createElement('canvas')
  c.width = size; c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#000008'; ctx.fillRect(0, 0, size, h)

  // Milky Way band
  const centerY = h * 0.55
  for (let x = 0; x < size; x++) {
    const progress = x / size
    const bandAlpha = 0.03 + 0.05 * Math.exp(-Math.pow((progress - 0.5) * 4, 2))
    const bandHeight = 80 + 40 * Math.sin(progress * Math.PI)
    for (let y = Math.max(0, centerY - bandHeight); y < Math.min(h, centerY + bandHeight); y++) {
      const distFromCenter = Math.abs(y - centerY) / bandHeight
      const alpha = bandAlpha * Math.exp(-distFromCenter * 3) * (0.5 + 0.5 * Math.random())
      if (Math.random() < alpha * 5) {
        const r = 20 + Math.random() * 30
        ctx.fillStyle = `rgba(${r},${r+5},${r+20},${alpha*2})`
        ctx.fillRect(x, y, 1.5, 1.5)
      }
    }
  }

  // Nebula patches
  for (let i = 0; i < 12; i++) {
    const cx = Math.random() * size; const cy = Math.random() * h
    const r = 80 + Math.random() * 180
    const hue = [220, 280, 30, 200][Math.floor(Math.random()*4)]
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, `hsla(${hue},60%,40%,0.06)`)
    g.addColorStop(0.5, `hsla(${hue},40%,20%,0.02)`)
    g.addColorStop(1, 'transparent')
    ctx.fillStyle = g; ctx.fillRect(cx-r, cy-r, r*2, r*2)
  }

  // Stars — 7000 with natural color distribution
  for (let i = 0; i < 7000; i++) {
    const x = Math.random() * size; const y = Math.random() * h
    const sc = Math.random()
    let color: string; let alpha: number; let sz: number
    if (sc < 0.08) {
      color = `rgb(${180+Math.random()*75},${200+Math.random()*55},255)`; alpha = 0.7+Math.random()*0.3; sz = 1.5+Math.random()*3
    } else if (sc < 0.25) {
      color = `rgb(255,${220+Math.random()*35},${180+Math.random()*40})`; alpha = 0.6+Math.random()*0.4; sz = 1+Math.random()*2
    } else if (sc < 0.55) {
      color = `rgb(${200+Math.random()*55},${140+Math.random()*60},${80+Math.random()*60})`; alpha = 0.4+Math.random()*0.4; sz = 0.7+Math.random()*1.3
    } else {
      color = `rgb(${60+Math.random()*80},${60+Math.random()*80},${80+Math.random()*100})`; alpha = 0.15+Math.random()*0.35; sz = 0.3+Math.random()*0.6
    }
    ctx.fillStyle = color; ctx.globalAlpha = alpha
    ctx.beginPath(); ctx.arc(x, y, sz * (0.4+Math.random()*0.6), 0, Math.PI*2); ctx.fill()
    if (Math.random() > 0.95) {
      const gr = sz*5; const gg = ctx.createRadialGradient(x, y, 0, x, y, gr)
      gg.addColorStop(0, color); gg.addColorStop(1, 'transparent')
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, gr, 0, Math.PI*2); ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  return new CanvasTexture(c)
}

function initScene() {
  if (!containerRef.value) return
  const el = containerRef.value
  const W = el.clientWidth, H = el.clientHeight

  renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setSize(W, H); renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  el.appendChild(renderer.domElement)

  scene = new Scene()
  camera = new PerspectiveCamera(45, W/H, 0.1, 200)
  camera.position.set(0, 18, 28); camera.lookAt(0, 0, 0)

  controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true; controls.dampingFactor = 0.08
  controls.minDistance = 5; controls.maxDistance = 60
  controls.maxPolarAngle = Math.PI * 0.65; controls.minPolarAngle = Math.PI * 0.25
  controls.target.set(0, 0, 0); controls.update()

  raycaster = new Raycaster()

  // Ambient
  scene.add(new AmbientLight(0x334466, 1.2))

  // Sun
  sunGroup = new Group(); scene.add(sunGroup)
  const sunGeom = new SphereGeometry(1.5, 48, 48)
  const sunTex = createSunTexture()
  const sunMat = new MeshBasicMaterial({ map: sunTex })
  const sunMesh = new Mesh(sunGeom, sunMat); sunGroup.add(sunMesh)

  const sunLight = new PointLight(0xffeedd, 120, 100, 0.5); sunGroup.add(sunLight)
  const sunLight2 = new PointLight(0xffcc88, 60, 60, 0.5); sunGroup.add(sunLight2)

  const coronaGeom = new SphereGeometry(2.0, 48, 48)
  const coronaMat = new MeshBasicMaterial({
    color: 0xff8830, transparent: true, opacity: 0.25, side: BackSide,
    blending: AdditiveBlending, depthWrite: false
  })
  coronaGlow = new Mesh(coronaGeom, coronaMat); sunGroup.add(coronaGlow)

  const coronaGeom2 = new SphereGeometry(2.6, 48, 48)
  const coronaMat2 = new MeshBasicMaterial({
    color: 0xff5500, transparent: true, opacity: 0.12, side: BackSide,
    blending: AdditiveBlending, depthWrite: false
  })
  sunGroup.add(new Mesh(coronaGeom2, coronaMat2))

  // Sun particles (corona)
  const sunPartCount = 200; const sunPartPos = new Float32Array(sunPartCount*3)
  const sunPartSizes = new Float32Array(sunPartCount)
  for (let i = 0; i < sunPartCount; i++) {
    const theta = Math.random()*Math.PI*2; const phi = Math.random()*Math.PI*2
    const r = 1.6 + Math.random()*2.5
    sunPartPos[i*3] = Math.cos(theta)*Math.cos(phi)*r
    sunPartPos[i*3+1] = Math.sin(phi)*r*0.5
    sunPartPos[i*3+2] = Math.sin(theta)*Math.cos(phi)*r
    sunPartSizes[i] = Math.random()*0.15+0.03
  }
  const sunPartGeom = new BufferGeometry()
  sunPartGeom.setAttribute('position', new Float32BufferAttribute(sunPartPos, 3))
  sunPartGeom.setAttribute('size', new Float32BufferAttribute(sunPartSizes, 1))
  const sunPartMat = new PointsMaterial({
    color: 0xffaa44, size: 0.08, blending: AdditiveBlending,
    depthWrite: false, transparent: true, opacity: 0.9
  })
  sunParticles = new Points(sunPartGeom, sunPartMat); sunGroup.add(sunParticles)

  // Planets
  planetGroups = planets.map((def, i) => {
    const group = new Group(); scene.add(group)
    const size = def.size * 0.8
    const tex = createPlanetTexture(def.textureGen)
    const mat = new MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.02 })
    const geom = new SphereGeometry(size, 48, 48)
    const mesh = new Mesh(geom, mat)
    mesh.rotation.x = def.tilt
    mesh.userData = { planetIndex: i }
    group.add(mesh)

    // Atmosphere glow for Earth
    if (i === 2) {
      const atmGeom = new SphereGeometry(size*1.08, 48, 48)
      const atmMat = new MeshBasicMaterial({ color: 0x4488ff, transparent: true, opacity: 0.25, side: BackSide, blending: AdditiveBlending, depthWrite: false })
      group.add(new Mesh(atmGeom, atmMat))
    }

    // Rings for Saturn
    if (def.hasRing && def.ringInner && def.ringOuter) {
      const ringTex = createRingTexture()
      const ringGeom = new RingGeometry(size*def.ringInner, size*def.ringOuter, 128)
      const ringMat = new MeshBasicMaterial({ map: ringTex, side: DoubleSide, transparent: true, depthWrite: false })
      const ring = new Mesh(ringGeom, ringMat)
      ring.rotation.x = Math.PI * 0.45
      group.add(ring)
    }

    return group
  })

  // Background stars — 真实宇宙星空天空球
  const skyTex = createStarfieldBackground()
  const skyGeom = new SphereGeometry(80, 64, 64)
  const skyMat = new MeshBasicMaterial({ map: skyTex, side: BackSide, depthWrite: false })
  scene.add(new Mesh(skyGeom, skyMat))

  // Orbit lines
  planets.forEach((def) => {
    const pts: number[] = []
    for (let a = 0; a <= Math.PI*2; a += 0.05) pts.push(Math.cos(a)*def.orbitRadius, 0, Math.sin(a)*def.orbitRadius)
    const orbitGeom = new BufferGeometry(); orbitGeom.setAttribute('position', new Float32BufferAttribute(pts, 3))
    const orbitMat = new MeshBasicMaterial({ color: 0x334466, transparent: true, opacity: 0.35, depthWrite: false })
    scene.add(new Mesh(orbitGeom, orbitMat))
  })
}

function animate(time: number) {
  animId = requestAnimationFrame(animate)
  clock.dt = Math.min((time - clock.last)/1000, 0.1)
  clock.last = time; clock.t = time

  if (sunParticles) {
    sunParticles.rotation.y += 0.001; sunParticles.rotation.x += 0.0003
  }
  if (coronaGlow) {
    const s = 1 + 0.03*Math.sin(time*0.002)
    coronaGlow.scale.setScalar(s)
  }

  planetGroups.forEach((group, i) => {
    const def = planets[i]
    const angle = def.orbitSpeed * time * 0.001
    group.position.x = Math.cos(angle) * def.orbitRadius
    group.position.z = Math.sin(angle) * def.orbitRadius
    const child = group.children[0] as Mesh
    if (child) child.rotation.y += 0.01
  })

  controls.update()
  renderer.render(scene, camera)
}

function onResize() {
  if (!containerRef.value || !renderer || !camera) return
  const W = containerRef.value.clientWidth, H = containerRef.value.clientHeight
  renderer.setSize(W, H); camera.aspect = W/H; camera.updateProjectionMatrix()
}

function onClick(event: MouseEvent) {
  if (!containerRef.value || !raycaster || !camera) return
  const rect = containerRef.value.getBoundingClientRect()
  mouse.x = ((event.clientX-rect.left)/rect.width)*2-1
  mouse.y = -((event.clientY-rect.top)/rect.height)*2+1
  raycaster.setFromCamera(mouse, camera)
  const targets: Mesh[] = []
  planetGroups.forEach(g => { const m = g.children[0] as Mesh; if (m) targets.push(m) })
  const intersects = raycaster.intersectObjects(targets)
  if (intersects.length > 0) {
    const hit = intersects[0].object as Mesh
    const idx = hit.userData.planetIndex as number
    if (idx !== undefined) {
      const def = planets[idx]
      alert(`${def.name} (${def.enName})`)
    }
  }
}

onMounted(() => {
  initScene(); requestAnimationFrame(animate)
  window.addEventListener('resize', onResize)
  if (containerRef.value) containerRef.value.addEventListener('click', onClick)
})
onUnmounted(() => {
  cancelAnimationFrame(animId)
  window.removeEventListener('resize', onResize)
  if (containerRef.value) containerRef.value.removeEventListener('click', onClick)
  if (renderer) { renderer.dispose(); renderer.domElement.remove() }
  controls?.dispose()
})
</script>

<style scoped>
.starfield-3d {
  position: fixed; inset: 0; background: #000010; overflow: hidden;
}
.brand-overlay {
  position: absolute; top: 20px; left: 24px; z-index: 20; pointer-events: none;
  display: flex; gap: 4px;
}
.brand-char {
  font-size: clamp(22px, 3.5vw, 36px); font-weight: 700;
  color: transparent;
  background: linear-gradient(180deg, #fff 0%, #ffcc80 40%, #ff8800 70%, #ff5500 100%);
  -webkit-background-clip: text; background-clip: text;
  text-shadow: 0 0 20px rgba(255,150,30,0.6), 0 2px 8px rgba(0,0,0,0.5);
  animation: brandFloat 3s ease-in-out infinite;
  filter: drop-shadow(0 0 12px rgba(255,140,0,0.4));
}
@keyframes brandFloat {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}
.hint {
  position: absolute; bottom: 24px; left: 50%; transform: translateX(-50%);
  font-size: 13px; color: rgba(255,255,255,0.3); letter-spacing: 1px; z-index: 10;
}
</style>
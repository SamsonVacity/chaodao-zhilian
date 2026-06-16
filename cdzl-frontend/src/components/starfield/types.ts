export interface Product {
  id: string
  name: string
  subtitle: string
  icon: string
  color: string
  color2: string
  size: number
  description: string
  tags: string[]
}

export interface Ripple {
  x: number
  y: number
  radius: number
  maxRadius: number
  alpha: number
  color: string
}

export interface LightBurst {
  x: number
  y: number
  radius: number
  maxRadius: number
  alpha: number
  color: string
  startTime: number
}

export interface TrailPoint {
  x: number
  y: number
}

export interface StarTrail {
  points: TrailPoint[]
}

export interface BgStar {
  x: number
  y: number
  r: number
  alpha: number
  speed: number
  phase: number
  inBand: boolean
  layer: number
  baseX: number
  baseY: number
}

export interface ProductStar {
  product: Product
  index: number
  orbitRadius: number
  orbitSpeed: number
  orbitOffset: number
  tilt: number
  size: number
  glowSize: number
  x: number
  y: number
  hovered: boolean
  orbitPausedAt: number | null
  pulsePhase: number
  _glowGrad: CanvasGradient | null
  _coreGrad: CanvasGradient | null
  _lastGradX: number
  _lastGradY: number
  _lastGradS: number
  _prevX?: number
  _prevY?: number
}

export interface AccretionParticle {
  angle: number
  dist: number
  size: number
  alpha: number
  hue: number
  speed: number
}

export interface Stardust {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  life: number
  maxLife: number
  hue?: number
}

export interface ShootingStar {
  x: number
  y: number
  vx: number
  vy: number
  length: number
  alpha: number
  life: number
  color?: { r: number; g: number; b: number }
  isComet?: boolean
  trail?: TrailPoint[]
}

export interface TailParticleData {
  alive: boolean
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  alpha: number
  color: string
  color2: string
  trail: TrailPoint[]
}

export interface CanvasState {
  ctx: CanvasRenderingContext2D | null
  W: number
  H: number
  mouseX: number
  mouseY: number
  needsHoverCheck: boolean
}

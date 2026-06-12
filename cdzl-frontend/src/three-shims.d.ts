declare module 'three/examples/jsm/controls/OrbitControls' {
  import { EventDispatcher, MOUSE, Quaternion, Spherical, Vector2, Vector3 } from 'three'
  
  export class OrbitControls extends EventDispatcher {
    constructor(object: any, domElement?: HTMLElement)
    
    object: any
    domElement: HTMLElement | undefined
    
    enabled: boolean
    target: Vector3
    minDistance: number
    maxDistance: number
    minZoomDistance: number
    maxZoomDistance: number
    minPolarAngle: number
    maxPolarAngle: number
    minAzimuthAngle: number
    maxAzimuthAngle: number
    enableDamping: boolean
    dampingFactor: number
    enableZoom: boolean
    zoomSpeed: number
    enableRotate: boolean
    rotateSpeed: number
    enablePan: boolean
    panSpeed: number
    screenSpacePanning: boolean
    keyPanSpeed: number
    autoRotate: boolean
    autoRotateSpeed: number
    
    update(): boolean
    dispose(): void
    reset(): void
  }
}

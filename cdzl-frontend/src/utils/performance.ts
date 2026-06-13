/**
 * 低端设备性能检测 & 降级
 * 检测 CPU 核心数、内存、是否移动端，自动禁用毛玻璃和动画
 */

export function isLowEndDevice(): boolean {
  // CPU 核心数 ≤ 2
  if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) return true
  // 内存 < 4GB（仅 Chrome 支持 deviceMemory）
  if ((navigator as any).deviceMemory && (navigator as any).deviceMemory < 4) return true
  // 移动端
  if (/Mobi|Android/i.test(navigator.userAgent)) return true
  return false
}

export function applyPerformanceDowngrade() {
  if (isLowEndDevice()) {
    document.documentElement.classList.add('low-perf')
  }
}

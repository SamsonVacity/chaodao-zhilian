/** 知识三元组在图表中的中文展示 */

const CHARACTER_IMPORTANCE_MAP: Record<string, string> = {
  primary: '主角',
  secondary: '重要配角',
  minor: '次要人物',
}

const LOCATION_IMPORTANCE_MAP: Record<string, string> = {
  core: '核心地点',
  important: '重要地点',
  normal: '一般地点',
}

const LOCATION_TYPE_MAP: Record<string, string> = {
  city: '城市',
  region: '区域',
  building: '建筑',
  faction: '势力',
  realm: '界域',
}

export function getCharacterImportanceLabel(v?: string): string {
  return CHARACTER_IMPORTANCE_MAP[v || ''] || v || ''
}

export function getLocationImportanceLabel(v?: string, withSuffix = false): string {
  const label = LOCATION_IMPORTANCE_MAP[v || ''] || v || ''
  return withSuffix && label ? `${label}地点` : label
}

export function getLocationTypeDetailLabel(v?: string): string {
  return LOCATION_TYPE_MAP[v || ''] || v || ''
}

export function getLocationTypeLabel(v?: string): string {
  return getLocationTypeDetailLabel(v)
}

export function getLocationImportanceTagType(importance?: string): 'success' | 'info' | 'default' {
  switch (importance) {
    case 'core': return 'success'
    case 'important': return 'info'
    default: return 'default'
  }
}

export function tripleStringAttrs(t: { attributes?: Record<string, unknown> }): Record<string, string> {
  const a = t.attributes
  if (!a || typeof a !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(a)) {
    if (v !== undefined && v !== null) out[k] = String(v)
  }
  return out
}

export function characterImportanceZh(v?: string): string {
  return getCharacterImportanceLabel(v)
}

export function locationImportanceZh(v?: string): string {
  return getLocationImportanceLabel(v, true)
}

export function locationTypeZh(v?: string): string {
  return getLocationTypeDetailLabel(v)
}

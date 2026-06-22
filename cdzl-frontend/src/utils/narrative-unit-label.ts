export interface GenerationPrefs {
  phase_display_mode?: boolean
}

export function isPhaseDisplayMode(prefs?: Partial<GenerationPrefs> | null): boolean {
  if (prefs == null) return true
  if (!Object.prototype.hasOwnProperty.call(prefs, 'phase_display_mode')) return true
  return Boolean(prefs.phase_display_mode)
}

export function narrativeUnitNoun(prefs?: Partial<GenerationPrefs> | null): '章' | '阶段' {
  return isPhaseDisplayMode(prefs) ? '阶段' : '章'
}

export function narrativeOrdinalLabel(n: number, prefs?: Partial<GenerationPrefs> | null): string {
  if (!Number.isFinite(n) || n < 1) {
    return isPhaseDisplayMode(prefs) ? `第${n}阶段` : `第${n}章`
  }
  if (isPhaseDisplayMode(prefs)) return `第${n}阶段`
  return `第${n}章`
}

export function narrativeTreeChapterLine(
  n: number,
  title: string,
  _prefs?: Partial<GenerationPrefs> | null,
): string {
  const head = narrativeOrdinalLabel(n, { phase_display_mode: false })
  const t = (title || '').trim()
  return t ? `${head} ${t}` : head
}

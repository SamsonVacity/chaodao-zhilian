type EnvValue = string | boolean | undefined

function envFlag(value: EnvValue): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value !== 'string') return false
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(value.trim().toLowerCase())
}

export const featureFlags = Object.freeze({})

export type FeatureFlags = typeof featureFlags

import type { PeriodDays } from './protocol'

export function formatCost(costUsd: number | null): string {
  if (costUsd === null) return 'Unknown'
  return `$${costUsd.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`
}

export function formatTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens < 0) return '0'
  if (tokens < 1000) return String(Math.round(tokens))
  if (tokens < 1e6) return `${+(tokens / 1e3).toFixed(1)}k`
  return `${+(tokens / 1e6).toFixed(1)}M`
}

export function formatDuration(agentMinutes: number): string {
  if (!Number.isFinite(agentMinutes) || agentMinutes <= 0) return '0s'
  const seconds = Math.round(agentMinutes * 60)
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
  }
  const totalMinutes = Math.round(seconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
}

export function formatPeriodLabel(periodDays: PeriodDays): string {
  if (periodDays === 0) return 'All time'
  return `Last ${periodDays}d`
}

export function formatModelName(model: string): string {
  if (!model) return ''
  const parts = model.replace(/^claude-/, '').split('-')
  if (!parts[0]) return model
  const family = parts[0][0].toUpperCase() + parts[0].slice(1)
  const version = parts.slice(1).filter((p) => p.length < 3).join('.')
  return version ? `${family} ${version}` : family
}

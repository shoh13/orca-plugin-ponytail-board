import type { PeriodDays, TestStatus } from './protocol'

export function formatCost(costUsd: number | null): string {
  if (costUsd === null) return '不明'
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
  if (!Number.isFinite(agentMinutes) || agentMinutes <= 0) return '0秒'
  const seconds = Math.round(agentMinutes * 60)
  if (seconds < 60) return `${seconds}秒`
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return secs > 0 ? `${mins}分${secs}秒` : `${mins}分`
  }
  const totalMinutes = Math.round(seconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return mins > 0 ? `${hours}時間${mins}分` : `${hours}時間`
}

export function formatPeriodLabel(periodDays: PeriodDays): string {
  if (periodDays === 0) return '全期間'
  return `直近${periodDays}日`
}

export function formatTestResult(tests: string, status: TestStatus): string {
  const normalized = tests.trim().toLowerCase()
  const countMatch = /^(\d+)\s+(passed|failed|stale)\b/.exec(normalized)
  if (countMatch) {
    const count = countMatch[1]
    if (countMatch[2] === 'passed') return `${count}件合格`
    if (countMatch[2] === 'failed') return `${count}件失敗`
    return `${count}件古い結果`
  }
  switch (status) {
    case 'passed':
      return '合格'
    case 'failed':
      return '失敗'
    case 'stale':
      return '古い結果'
    case 'not_run':
      return '未実行'
  }
}

export function formatModelName(model: string): string {
  if (!model) return ''
  const parts = model.replace(/^claude-/, '').split('-')
  if (!parts[0]) return model
  const family = parts[0][0].toUpperCase() + parts[0].slice(1)
  const version = parts.slice(1).filter((p) => p.length < 3).join('.')
  return version ? `${family} ${version}` : family
}

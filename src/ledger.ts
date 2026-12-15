import type {
  BoardSnapshot,
  BoardSummary,
  PeriodDays,
  ProjectBreakdown,
  SessionRow,
  TestSummary
} from './protocol'

const MAX_RECENT_SESSIONS = 50
const UUID_RE = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i

export type ThreadMetadataEntry = {
  kind?: string
  project?: string
  title?: string
}

export type ThreadMetadataMap = Record<string, ThreadMetadataEntry>

/**
 * RFC 4180 CSV parser matching Ponytail's `hooks/band/rows.mjs`:
 * handles quoted fields with commas, doubled quotes, CRLF/LF, and embedded newlines.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''

  const finish = () => {
    row.push(field)
    if (row.some((f) => f !== '')) rows.push(row)
    row = []
    field = ''
  }

  let quoted = false
  const crOnly = !text.includes('\n')
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') {
        quoted = false
      } else {
        field += c
      }
    } else if (c === '"') {
      quoted = true
    } else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || (c === '\r' && (crOnly || text[i + 1] === '\n'))) {
      finish()
      if (c === '\r' && text[i + 1] === '\n') i++
    } else {
      field += c
    }
  }
  finish()
  return rows
}

export function classifyTestStatus(tests: string): SessionRow['testStatus'] {
  const normalized = tests.trim().toLowerCase()
  if (/passed\b/.test(normalized)) return 'passed'
  if (/failed\b/.test(normalized)) return 'failed'
  if (/stale\b/.test(normalized)) return 'stale'
  return 'not_run'
}

export function parseLedgerCsv(text: string): SessionRow[] {
  const [head, ...rows] = parseCsv(text)
  if (!head || !head.includes('key') || !head.includes('cost_usd')) return []

  const idx = new Map<string, number>()
  head.forEach((col, i) => idx.set(col.trim(), i))

  const at = (row: string[], col: string): string => {
    const i = idx.get(col)
    return i === undefined ? '' : (row[i] ?? '')
  }

  const num = (row: string[], col: string): number => {
    const value = at(row, col).trim()
    return value ? Number(value) : NaN
  }

  const result: SessionRow[] = []
  for (const row of rows) {
    const key = at(row, 'key').trim()
    const started = at(row, 'started').trim()
    const date = started.slice(0, 10)
    const midnight = new Date(`${date}T00:00:00Z`)
    if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== date) {
      continue
    }

    const costRaw = at(row, 'cost_usd').trim()
    const costUsd = costRaw === '' ? null : Number(costRaw)
    const turns = num(row, 'turns')
    const agentMinutes = num(row, 'agent_minutes')
    const tokensTotal = num(row, 'tokens_total')
    const tokensOutputRaw = at(row, 'tokens_output').trim()
    const tokensOutput = tokensOutputRaw === '' ? 0 : Number(tokensOutputRaw)
    const reuseRaw = at(row, 'reuse_pct').trim()
    const reusePct = reuseRaw === '' ? null : Number(reuseRaw)

    const validNums = [costUsd ?? 0, turns, agentMinutes, tokensTotal, tokensOutput, reusePct ?? 0]
    if (!key || !validNums.every((n) => Number.isFinite(n) && n >= 0)) continue
    if (!Number.isSafeInteger(turns) || !Number.isSafeInteger(tokensTotal)) continue
    if (!Number.isSafeInteger(tokensOutput)) continue
    if (reusePct !== null && reusePct > 100) continue

    const tests = at(row, 'tests').trim()
    result.push({
      key,
      started,
      project: at(row, 'project').trim() || 'unknown',
      name: at(row, 'name').trim() || 'Untitled session',
      costUsd,
      turns,
      agentMinutes,
      tokensTotal,
      tokensOutput,
      reusePct,
      tests: tests || 'not run',
      testStatus: classifyTestStatus(tests),
      level: at(row, 'level').trim(),
      model: at(row, 'model').trim()
    })
  }
  return result
}

export function parseThreadMetadata(jsonText: string): ThreadMetadataMap {
  if (!jsonText.trim()) return {}
  try {
    const parsed = JSON.parse(jsonText) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed as ThreadMetadataMap
  } catch {
    return {}
  }
}

/**
 * Deduplicates snapshots for the same session using Ponytail's rule:
 * pick the row with the highest turns (tie-break: highest tokensTotal),
 * and overlay project/title from `board-threads.json` when available.
 */
export function deduplicateSessions(
  rows: SessionRow[],
  metadata: ThreadMetadataMap = {}
): SessionRow[] {
  const known = new Set(Object.keys(metadata))
  const sessionOf = (key: string) => key.replace(/-\d+$/, '')
  const shortMap = new Map<string, string>()
  const sessions = new Set(rows.map((r) => sessionOf(r.key)))
  const keys = new Set(rows.map((r) => r.key))
  const starts = new Map<string, string>()

  for (const key of keys) {
    const prefix = sessionOf(key)
    if (prefix.length === 8) starts.set(prefix, starts.has(prefix) ? '' : key)
  }
  for (const id of new Set([...known, ...sessions])) {
    if (!UUID_RE.test(id)) continue
    const prefix = id.slice(0, 8)
    shortMap.set(prefix, shortMap.has(prefix) ? '' : id)
  }

  const groups = new Map<string, { id?: string; rows: SessionRow[] }>()
  for (const row of rows) {
    const sessionKey = sessionOf(row.key)
    let id: string | undefined = sessionKey
    if (sessionKey.length === 8) {
      const full = shortMap.get(sessionKey)
      const uniqueStart = Boolean(full && !sessions.has(full) && starts.get(sessionKey))
      id =
        full && known.has(full) && (uniqueStart || keys.has(full + row.key.slice(8)))
          ? full
          : row.key
    } else if (!UUID_RE.test(sessionKey) && !known.has(sessionKey)) {
      id = row.key
    }

    const identity = id || row.key
    const existing = groups.get(identity)
    if (existing) existing.rows.push(row)
    else {
      groups.set(identity, {
        id: id === row.key && sessionKey.length === 8 ? undefined : id,
        rows: [row]
      })
    }
  }

  const deduped: SessionRow[] = []
  for (const group of groups.values()) {
    group.rows.sort((a, b) => b.turns - a.turns || b.tokensTotal - a.tokensTotal)
    const main = group.rows[0]
    const meta = group.id ? metadata[group.id] : undefined
    deduped.push({
      ...main,
      project: typeof meta?.project === 'string' && meta.project.trim() ? meta.project.trim() : main.project,
      name: typeof meta?.title === 'string' && meta.title.trim() ? meta.title.trim() : main.name
    })
  }
  return deduped
}

function localDayKey(ms: number): string {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function recentDayKeys(periodDays: number, nowMs: number): Set<string> {
  const date = new Date(nowMs)
  date.setHours(12, 0, 0, 0)
  const keys = new Set<string>()
  for (let i = 0; i < periodDays; i++) {
    keys.add(localDayKey(date.getTime()))
    date.setDate(date.getDate() - 1)
  }
  return keys
}

export function emptySummary(): BoardSummary {
  return {
    sessions: 0,
    turns: 0,
    costUsd: 0,
    pricedSessions: 0,
    tokensTotal: 0,
    tokensOutput: 0,
    agentMinutes: 0,
    tests: { passed: 0, failed: 0, stale: 0, notRun: 0, total: 0 },
    reuseAvgPct: null
  }
}

export function summarizeSessions(sessions: SessionRow[]): BoardSummary {
  if (sessions.length === 0) return emptySummary()

  let turns = 0
  let costSum = 0
  let pricedSessions = 0
  let tokensTotal = 0
  let tokensOutput = 0
  let agentMinutes = 0
  let reuseSum = 0
  let reuseCount = 0
  const tests: TestSummary = { passed: 0, failed: 0, stale: 0, notRun: 0, total: sessions.length }

  for (const s of sessions) {
    turns += s.turns
    if (s.costUsd !== null) {
      costSum += s.costUsd
      pricedSessions++
    }
    tokensTotal += s.tokensTotal
    tokensOutput += s.tokensOutput
    agentMinutes += s.agentMinutes
    if (s.reusePct !== null) {
      reuseSum += s.reusePct
      reuseCount++
    }
    if (s.testStatus === 'passed') tests.passed++
    else if (s.testStatus === 'failed') tests.failed++
    else if (s.testStatus === 'stale') tests.stale++
    else tests.notRun++
  }

  return {
    sessions: sessions.length,
    turns,
    costUsd: pricedSessions > 0 ? +costSum.toFixed(4) : null,
    pricedSessions,
    tokensTotal,
    tokensOutput,
    agentMinutes: +agentMinutes.toFixed(1),
    tests,
    reuseAvgPct: reuseCount > 0 ? Math.round(reuseSum / reuseCount) : null
  }
}

export function buildProjectBreakdown(sessions: SessionRow[]): ProjectBreakdown[] {
  const byProject = new Map<string, SessionRow[]>()
  for (const s of sessions) {
    const list = byProject.get(s.project)
    if (list) list.push(s)
    else byProject.set(s.project, [s])
  }

  const projects: ProjectBreakdown[] = []
  for (const [project, rows] of byProject.entries()) {
    const summary = summarizeSessions(rows)
    projects.push({
      project,
      sessions: summary.sessions,
      turns: summary.turns,
      costUsd: summary.costUsd,
      pricedSessions: summary.pricedSessions,
      tokensTotal: summary.tokensTotal,
      tokensOutput: summary.tokensOutput,
      agentMinutes: summary.agentMinutes,
      testsPassed: summary.tests.passed,
      testsFailed: summary.tests.failed,
      testsStale: summary.tests.stale,
      testsNotRun: summary.tests.notRun
    })
  }

  projects.sort(
    (a, b) =>
      b.agentMinutes - a.agentMinutes ||
      (b.costUsd ?? -1) - (a.costUsd ?? -1) ||
      b.sessions - a.sessions ||
      a.project.localeCompare(b.project)
  )
  return projects
}

export function buildBoardSnapshot(options: {
  bandDir: string
  csvContents: string[]
  metadataJson?: string
  periodDays: PeriodDays
  nowMs?: number
  watching: boolean
  warning?: string
}): BoardSnapshot {
  const nowMs = options.nowMs ?? Date.now()
  const parsed: SessionRow[] = []
  for (const csv of options.csvContents) {
    parsed.push(...parseLedgerCsv(csv))
  }

  const metadata = parseThreadMetadata(options.metadataJson ?? '')
  const allSessions = deduplicateSessions(parsed, metadata)

  const filtered =
    options.periodDays === 0
      ? allSessions
      : (() => {
          const allowedDays = recentDayKeys(options.periodDays, nowMs)
          return allSessions.filter((s) => allowedDays.has(s.started.slice(0, 10)))
        })()

  const sortedRecent = [...filtered]
    .sort((a, b) => b.started.localeCompare(a.started) || b.key.localeCompare(a.key))
    .slice(0, MAX_RECENT_SESSIONS)

  return {
    status: allSessions.length === 0 ? 'empty' : 'ok',
    bandDir: options.bandDir,
    loadedAt: nowMs,
    periodDays: options.periodDays,
    csvFiles: options.csvContents.length,
    totalSessionsAllTime: allSessions.length,
    summary: summarizeSessions(filtered),
    projects: buildProjectBreakdown(filtered),
    recentSessions: sortedRecent,
    watching: options.watching,
    ...(options.warning ? { warning: options.warning } : {})
  }
}

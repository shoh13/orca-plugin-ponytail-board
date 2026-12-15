export type PeriodDays = 7 | 30 | 90 | 0

export type TestSummary = {
  passed: number
  failed: number
  stale: number
  notRun: number
  total: number
}

export type BoardSummary = {
  sessions: number
  turns: number
  costUsd: number | null
  pricedSessions: number
  tokensTotal: number
  tokensOutput: number
  agentMinutes: number
  tests: TestSummary
  reuseAvgPct: number | null
}

export type ProjectBreakdown = {
  project: string
  sessions: number
  turns: number
  costUsd: number | null
  pricedSessions: number
  tokensTotal: number
  tokensOutput: number
  agentMinutes: number
  testsPassed: number
  testsFailed: number
  testsStale: number
  testsNotRun: number
}

export type SessionRow = {
  key: string
  started: string
  project: string
  name: string
  costUsd: number | null
  turns: number
  agentMinutes: number
  tokensTotal: number
  tokensOutput: number
  reusePct: number | null
  tests: string
  testStatus: 'passed' | 'failed' | 'stale' | 'not_run'
  level: string
  model: string
}

export type BoardSnapshot = {
  status: 'ok' | 'missing_dir' | 'empty' | 'error'
  bandDir: string
  loadedAt: number
  periodDays: PeriodDays
  csvFiles: number
  totalSessionsAllTime: number
  summary: BoardSummary
  projects: ProjectBreakdown[]
  recentSessions: SessionRow[]
  watching: boolean
  warning?: string
  error?: string
}

declare module 'orca' {
  interface PluginRequests {
    /** Reads and aggregates Ponytail CSV ledgers for the requested period. */
    'board.load': {
      input: { periodDays?: PeriodDays }
      output: BoardSnapshot
    }
  }
  interface PluginPanelEvents {
    /** Emitted by the worker when CSV ledger files or settings change on disk. */
    'board.updated': {
      changedAt: number
      reason: string
    }
  }
}

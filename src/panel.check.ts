import { defineCheck } from 'orca/testing'
import type { BoardSnapshot } from './protocol'

const FIXED_NOW = Date.parse('2026-12-16T00:00:00Z')

const EMPTY_SNAPSHOT: BoardSnapshot = {
  status: 'missing_dir',
  bandDir: '~/.config/ponytail/band',
  loadedAt: FIXED_NOW,
  periodDays: 30,
  csvFiles: 0,
  totalSessionsAllTime: 0,
  summary: {
    sessions: 0,
    turns: 0,
    costUsd: 0,
    pricedSessions: 0,
    tokensTotal: 0,
    tokensOutput: 0,
    agentMinutes: 0,
    tests: { passed: 0, failed: 0, stale: 0, notRun: 0, total: 0 },
    reuseAvgPct: null
  },
  projects: [],
  recentSessions: [],
  watching: false
}

const POPULATED_SNAPSHOT: BoardSnapshot = {
  status: 'ok',
  bandDir: '~/.config/ponytail/band',
  loadedAt: FIXED_NOW,
  periodDays: 30,
  csvFiles: 3,
  totalSessionsAllTime: 14,
  summary: {
    sessions: 11,
    turns: 46,
    costUsd: 18.42,
    pricedSessions: 11,
    tokensTotal: 14_820_000,
    tokensOutput: 182_400,
    agentMinutes: 236.5,
    tests: { passed: 6, failed: 1, stale: 1, notRun: 3, total: 11 },
    reuseAvgPct: 68
  },
  projects: [
    {
      project: 'orca-plugin-ponytail-board',
      sessions: 5,
      turns: 22,
      costUsd: 9.85,
      pricedSessions: 5,
      tokensTotal: 7_420_000,
      tokensOutput: 94_100,
      agentMinutes: 124.2,
      testsPassed: 4,
      testsFailed: 0,
      testsStale: 0,
      testsNotRun: 1
    },
    {
      project: 'dotfiles',
      sessions: 4,
      turns: 15,
      costUsd: 5.53,
      pricedSessions: 4,
      tokensTotal: 6_227_845,
      tokensOutput: 52_256,
      agentMinutes: 74.8,
      testsPassed: 1,
      testsFailed: 1,
      testsStale: 1,
      testsNotRun: 1
    },
    {
      project: 'api-gateway',
      sessions: 2,
      turns: 9,
      costUsd: 3.04,
      pricedSessions: 2,
      tokensTotal: 1_172_155,
      tokensOutput: 36_044,
      agentMinutes: 37.5,
      testsPassed: 1,
      testsFailed: 0,
      testsStale: 0,
      testsNotRun: 1
    }
  ],
  recentSessions: [
    {
      key: 'a1111111-1111-1111-1111-111111111111-1797350742730',
      started: '2026-12-16 01:05',
      project: 'orca-plugin-ponytail-board',
      name: 'Implement Orca sidebar panel and worker watcher',
      costUsd: 2.61,
      turns: 6,
      agentMinutes: 18.4,
      tokensTotal: 2_988_001,
      tokensOutput: 25_309,
      reusePct: 72,
      tests: '12 passed',
      testStatus: 'passed',
      level: 'full',
      model: 'claude-opus-5-5'
    },
    {
      key: 'b2222222-2222-2222-2222-222222222222-1797292856475',
      started: '2026-12-15 09:00',
      project: 'dotfiles',
      name: 'Audit installed skills and plugins read-only',
      costUsd: 2.62,
      turns: 4,
      agentMinutes: 24.5,
      tokensTotal: 3_144_259,
      tokensOutput: 25_652,
      reusePct: null,
      tests: 'not run',
      testStatus: 'not_run',
      level: 'full',
      model: 'claude-opus-5-5'
    },
    {
      key: 'c3333333-3333-3333-3333-333333333333-1797274856412',
      started: '2026-12-14 14:20',
      project: 'api-gateway',
      name: 'Fix rate limiter burst regression',
      costUsd: 1.45,
      turns: 5,
      agentMinutes: 19.0,
      tokensTotal: 640_000,
      tokensOutput: 18_200,
      reusePct: 64,
      tests: '2 failed',
      testStatus: 'failed',
      level: 'full',
      model: 'claude-sonnet-4-5'
    }
  ],
  watching: true
}

const NO_RECENT_SNAPSHOT: BoardSnapshot = {
  ...EMPTY_SNAPSHOT,
  status: 'ok',
  csvFiles: 1,
  totalSessionsAllTime: 4,
  watching: true
}

const ERROR_SNAPSHOT: BoardSnapshot = {
  ...EMPTY_SNAPSHOT,
  status: 'error',
  error: 'EACCES: permission denied, scandir ~/.config/ponytail/band'
}

const PARTIAL_WARNING_SNAPSHOT: BoardSnapshot = {
  ...POPULATED_SNAPSHOT,
  warning:
    '一部の CSV ファイル（broken.csv）を読み取れなかったため、権限か bandDir 設定を確認してください。'
}

export default defineCheck({
  empty: {
    requests: {
      'board.load': () => EMPTY_SNAPSHOT
    }
  },
  populated: {
    requests: {
      'board.load': () => POPULATED_SNAPSHOT
    }
  },
  noRecent: {
    requests: {
      'board.load': () => NO_RECENT_SNAPSHOT
    }
  },
  partialWarning: {
    requests: {
      'board.load': () => PARTIAL_WARNING_SNAPSHOT
    }
  },
  error: {
    requests: {
      'board.load': () => ERROR_SNAPSHOT
    }
  }
})

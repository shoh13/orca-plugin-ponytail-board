import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panel from './panel'
import type { BoardSnapshot, PeriodDays } from './protocol'

const FIXED_NOW = Date.parse('2026-12-16T01:00:00Z')

function makeSnapshot(overrides: Partial<BoardSnapshot> = {}): BoardSnapshot {
  return {
    status: 'ok',
    bandDir: '/Users/demo/.config/ponytail/band',
    loadedAt: FIXED_NOW,
    periodDays: 30,
    csvFiles: 2,
    totalSessionsAllTime: 3,
    summary: {
      sessions: 3,
      turns: 11,
      costUsd: 5.53,
      pricedSessions: 3,
      tokensTotal: 6_227_845,
      tokensOutput: 52_256,
      agentMinutes: 98.7,
      tests: { passed: 2, failed: 0, stale: 0, notRun: 1, total: 3 },
      reuseAvgPct: 65
    },
    projects: [
      {
        project: 'dotfiles',
        sessions: 2,
        turns: 7,
        costUsd: 3.92,
        pricedSessions: 2,
        tokensTotal: 4_500_000,
        tokensOutput: 35_000,
        agentMinutes: 64.2,
        testsPassed: 1,
        testsFailed: 0,
        testsStale: 0,
        testsNotRun: 1
      },
      {
        project: 'orca-board',
        sessions: 1,
        turns: 4,
        costUsd: 1.61,
        pricedSessions: 1,
        tokensTotal: 1_727_845,
        tokensOutput: 17_256,
        agentMinutes: 34.5,
        testsPassed: 1,
        testsFailed: 0,
        testsStale: 0,
        testsNotRun: 0
      }
    ],
    recentSessions: [
      {
        key: 's1',
        started: '2026-12-16 01:05',
        project: 'dotfiles',
        name: 'Audit plugins and skills',
        costUsd: 2.61,
        turns: 4,
        agentMinutes: 40.0,
        tokensTotal: 2_988_001,
        tokensOutput: 25_309,
        reusePct: null,
        tests: 'not run',
        testStatus: 'not_run',
        level: 'full',
        model: 'claude-opus-5-5'
      },
      {
        key: 's2',
        started: '2026-12-15 15:00',
        project: 'orca-board',
        name: 'Build Orca sidebar dashboard',
        costUsd: 1.61,
        turns: 4,
        agentMinutes: 34.5,
        tokensTotal: 1_727_845,
        tokensOutput: 17_256,
        reusePct: 65,
        tests: '10 passed',
        testStatus: 'passed',
        level: 'full',
        model: 'claude-opus-5-5'
      }
    ],
    watching: true,
    ...overrides
  }
}

function emptyBaseSummary(): BoardSnapshot['summary'] {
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

let view: TestPanel | undefined

afterEach(async () => {
  if (view) {
    await view.unmount()
    view = undefined
  }
})

test('shows actionable Japanese empty state when directory is missing', async () => {
  const host = mockHost({
    requests: {
      'board.load': () =>
        makeSnapshot({
          status: 'missing_dir',
          csvFiles: 0,
          totalSessionsAllTime: 0,
          summary: emptyBaseSummary(),
          projects: [],
          recentSessions: [],
          watching: false
        })
    }
  })

  view = await mount(panel, { host })
  const empty = view.find({ type: 'EmptyState' })
  assert.ok(empty)
  assert.equal(empty.props.title, 'Ponytail 台帳が見つかりません')
  const description = String(empty.props.description)
  assert.ok(description.includes('/ponytail band import'))
  assert.ok(description.includes('bandDir'))
  assert.ok(view.find({ text: '/Users/demo/.config/ponytail/band' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('shows actionable Japanese empty state when CSV ledger has no sessions yet', async () => {
  const host = mockHost({
    requests: {
      'board.load': () =>
        makeSnapshot({
          status: 'empty',
          csvFiles: 1,
          totalSessionsAllTime: 0,
          summary: emptyBaseSummary(),
          projects: [],
          recentSessions: [],
          watching: true
        })
    }
  })

  view = await mount(panel, { host })
  const empty = view.find({ type: 'EmptyState' })
  assert.ok(empty)
  assert.equal(empty.props.title, 'Ponytail 台帳が見つかりません')
  const description = String(empty.props.description)
  assert.ok(description.includes('記録されていない'))
  assert.ok(description.includes('/ponytail band import'))
  assert.ok(description.includes('bandDir'))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('shows actionable directory read error and retries on demand', async () => {
  let attempts = 0
  const host = mockHost({
    requests: {
      'board.load': () => {
        attempts++
        if (attempts === 1) {
          return makeSnapshot({
            status: 'error',
            csvFiles: 0,
            totalSessionsAllTime: 0,
            summary: emptyBaseSummary(),
            projects: [],
            recentSessions: [],
            watching: false,
            error: 'EACCES: permission denied'
          })
        }
        return makeSnapshot()
      }
    }
  })

  view = await mount(panel, { host })
  const callout = view.find({ type: 'Callout' })
  assert.ok(callout)
  assert.equal(callout.props.title, '台帳ディレクトリを読み取れませんでした')
  assert.ok(view.find({ text: /bandDir/ }))
  assert.ok(view.find({ text: 'EACCES: permission denied' }))

  await view.press({ text: '再試行' })
  assert.equal(attempts, 2)
  assert.ok(view.find({ text: '$5.53' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('shows actionable request error when worker call rejects and recovers on retry', async () => {
  let attempts = 0
  const host = mockHost({
    requests: {
      'board.load': () => {
        attempts++
        if (attempts === 1) {
          throw new Error('worker timed out')
        }
        return makeSnapshot()
      }
    }
  })

  view = await mount(panel, { host })
  const callout = view.find({ type: 'Callout' })
  assert.ok(callout)
  assert.equal(callout.props.title, '台帳を読み取れませんでした')
  assert.ok(view.find({ text: /ワーカーから応答がありませんでした/ }))
  assert.ok(view.find({ text: 'worker timed out' }))

  await view.press({ text: '再試行' })
  assert.equal(attempts, 2)
  assert.ok(view.find({ text: '$5.53' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('switches to all time from empty period state', async () => {
  const requestedPeriods: PeriodDays[] = []
  const host = mockHost({
    requests: {
      'board.load': (input) => {
        const period = (input?.periodDays ?? 30) as PeriodDays
        requestedPeriods.push(period)
        if (period === 0) return makeSnapshot({ periodDays: 0 })
        return makeSnapshot({
          periodDays: period,
          summary: emptyBaseSummary(),
          projects: [],
          recentSessions: []
        })
      }
    }
  })

  view = await mount(panel, { host })
  const empty = view.find({ type: 'EmptyState' })
  assert.ok(empty)
  assert.equal(empty.props.title, '直近30日のセッションはありません')
  assert.equal(empty.props.description, '全期間には3件のセッションがあります。')

  await view.press({ text: '全期間を表示' })
  assert.deepEqual(requestedPeriods, [30, 0])
  assert.ok(view.find({ text: '$5.53' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('renders Japanese 30-day KPIs, tests, project breakdown, reload, period switch, and live updates', async () => {
  const requestedPeriods: PeriodDays[] = []
  let cost = 5.53

  const host = mockHost({
    requests: {
      'board.load': (input) => {
        const period = (input?.periodDays ?? 30) as PeriodDays
        requestedPeriods.push(period)
        return makeSnapshot({
          periodDays: period,
          summary: {
            ...makeSnapshot().summary,
            costUsd: cost
          }
        })
      }
    }
  })

  view = await mount(panel, { host })
  assert.deepEqual(requestedPeriods, [30])
  assert.ok(view.find({ text: 'Ponytail ボード' }))
  assert.ok(view.find({ text: '$5.53' }))
  assert.ok(view.find({ text: '6.2M' }))
  assert.ok(view.find({ text: '1時間39分' }))
  assert.ok(view.find({ text: '合格 2件' }))
  assert.deepEqual(view.rowsOf({ label: 'プロジェクト別内訳' }), ['dotfiles', 'orca-board'])

  await view.activateRow({ label: 'プロジェクト別内訳' }, 'orca-board')
  assert.equal(view.valueOf({ label: '内訳' }), 'sessions')
  assert.deepEqual(view.rowsOf({ label: '最近のセッション' }), ['s2'])

  await view.select({ label: '集計期間' }, '7')
  assert.deepEqual(requestedPeriods, [30, 7])

  cost = 8.99
  await view.press({ label: '台帳を再読み込み' })
  assert.ok(view.find({ text: '$8.99' }))

  cost = 12.34
  await view.post('board.updated', { changedAt: FIXED_NOW + 1000, reason: 'dotfiles.csv' })
  assert.ok(view.find({ text: '$12.34' }))

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

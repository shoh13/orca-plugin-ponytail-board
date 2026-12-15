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

let view: TestPanel | undefined

afterEach(async () => {
  if (view) {
    await view.unmount()
    view = undefined
  }
})

test('shows empty state with /ponytail band import guidance when directory is missing', async () => {
  const host = mockHost({
    requests: {
      'board.load': () =>
        makeSnapshot({
          status: 'missing_dir',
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
        })
    }
  })

  view = await mount(panel, { host })
  const empty = view.find({ type: 'EmptyState' })
  assert.ok(empty)
  assert.equal(empty.props.title, 'No Ponytail ledger found')
  assert.ok(view.find({ text: '/ponytail band import' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('renders 30-day KPIs, tests, project breakdown, reload, period switch, and live updates', async () => {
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
  assert.ok(view.find({ text: '$5.53' }))
  assert.ok(view.find({ text: '6.2M' }))
  assert.ok(view.find({ text: '2 passed' }))
  assert.deepEqual(view.rowsOf({ label: 'Project breakdown' }), ['dotfiles', 'orca-board'])

  // Activating a project row filters the Sessions tab.
  await view.activateRow({ label: 'Project breakdown' }, 'orca-board')
  assert.equal(view.valueOf({ label: 'Breakdown' }), 'sessions')
  assert.deepEqual(view.rowsOf({ label: 'Recent sessions' }), ['s2'])

  // Period change requests the worker with the new window.
  await view.select({ label: 'Period' }, '7')
  assert.deepEqual(requestedPeriods, [30, 7])

  // Manual reload button fetches fresh data.
  cost = 8.99
  await view.press({ label: 'Reload ledger' })
  assert.ok(view.find({ text: '$8.99' }))

  // Worker push event triggers an automatic refresh.
  cost = 12.34
  await view.post('board.updated', { changedAt: FIXED_NOW + 1000, reason: 'dotfiles.csv' })
  assert.ok(view.find({ text: '$12.34' }))

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

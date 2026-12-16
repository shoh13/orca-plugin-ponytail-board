import { assert, test } from 'orca/testing'
import { buildBoardSnapshot, classifyTestStatus, parseCsv, parseLedgerCsv } from './ledger'

const HEADER =
  'key,started,project,name,cost_usd,turns,agent_minutes,tokens_total,tokens_output,reuse_pct,reused,new,callers_open,tests,level,model,import_usage'

test('parses RFC 4180 CSV with quoted commas, doubled quotes, and newlines', () => {
  const csv = [
    HEADER,
    '11111111-1111-1111-1111-111111111111-100,2026-12-15 10:00,alpha,"Fix ""auth"", retry\nmultiline",1.25,3,12.5,50000,1200,75,3,1,0,12 passed,full,claude-opus-5-5,'
  ].join('\n')

  const rawRows = parseCsv(csv)
  assert.equal(rawRows.length, 2)

  const parsed = parseLedgerCsv(csv)
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].name, 'Fix "auth", retry\nmultiline')
  assert.equal(parsed[0].costUsd, 1.25)
  assert.equal(parsed[0].testStatus, 'passed')
  assert.equal(parsed[0].reusePct, 75)
})

test('handles empty cost_usd (unknown pricing), blank labels, and invalid rows gracefully', () => {
  const csv = [
    HEADER,
    '22222222-2222-2222-2222-222222222222-100,2026-12-15 11:00,,,,2,5.0,10000,500,,0,0,0,stale,full,custom-model,',
    'bad-date-row,not-a-date,beta,Ignored,1.0,1,1.0,100,10,,0,0,0,not run,full,claude-opus-5-5,'
  ].join('\n')

  const parsed = parseLedgerCsv(csv)
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].project, '不明')
  assert.equal(parsed[0].name, '無題のセッション')
  assert.equal(parsed[0].costUsd, null)
  assert.equal(parsed[0].testStatus, 'stale')
})

test('classifies Ponytail test status labels', () => {
  assert.equal(classifyTestStatus('14 passed'), 'passed')
  assert.equal(classifyTestStatus('passed'), 'passed')
  assert.equal(classifyTestStatus('2 failed'), 'failed')
  assert.equal(classifyTestStatus('stale'), 'stale')
  assert.equal(classifyTestStatus('not run'), 'not_run')
  assert.equal(classifyTestStatus(''), 'not_run')
})

test('aggregates 30-day summary, deduplicates snapshots, overlays metadata, and breaks down by project', () => {
  const nowMs = Date.parse('2026-12-16T12:00:00Z')
  const csvA = [
    HEADER,
    // Duplicate session snapshots: higher turns (4) must win over lower turns (1).
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa-100,2026-12-15 09:00,alpha,Old title,1.00,1,2.0,1000,100,,0,0,0,not run,full,claude-opus-5-5,',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa-200,2026-12-15 09:00,alpha,Old title,2.50,4,10.0,40000,2000,80,4,1,0,5 passed,full,claude-opus-5-5,',
    // Session older than 30 days: excluded from 30d summary, counted in totalSessionsAllTime.
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb-300,2026-10-01 08:00,alpha,Old session,9.99,10,50.0,999999,5000,,0,0,0,passed,full,claude-opus-5-5,'
  ].join('\n')

  const csvB = [
    HEADER,
    'cccccccc-cccc-cccc-cccc-cccccccccccc-400,2026-12-16 01:00,beta,Fix bug,1.50,2,20.0,60000,3000,60,3,2,0,1 failed,full,claude-sonnet-4-5,'
  ].join('\n')

  const metadata = JSON.stringify({
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa': {
      project: 'alpha-renamed',
      title: 'Canonical thread title'
    }
  })

  const snapshot = buildBoardSnapshot({
    bandDir: '/tmp/band',
    csvContents: [csvA, csvB],
    metadataJson: metadata,
    periodDays: 30,
    nowMs,
    watching: true
  })

  assert.equal(snapshot.status, 'ok')
  assert.equal(snapshot.totalSessionsAllTime, 3)
  assert.equal(snapshot.summary.sessions, 2)
  assert.equal(snapshot.summary.turns, 6)
  assert.equal(snapshot.summary.costUsd, 4)
  assert.equal(snapshot.summary.tokensTotal, 100_000)
  assert.equal(snapshot.summary.tokensOutput, 5_000)
  assert.equal(snapshot.summary.agentMinutes, 30)
  assert.deepEqual(snapshot.summary.tests, {
    passed: 1,
    failed: 1,
    stale: 0,
    notRun: 0,
    total: 2
  })
  assert.equal(snapshot.summary.reuseAvgPct, 70)

  // Sorted by agentMinutes desc: beta (20m) before alpha-renamed (10m).
  assert.equal(snapshot.projects.length, 2)
  assert.equal(snapshot.projects[0].project, 'beta')
  assert.equal(snapshot.projects[1].project, 'alpha-renamed')
  assert.equal(snapshot.recentSessions[1].name, 'Canonical thread title')
})

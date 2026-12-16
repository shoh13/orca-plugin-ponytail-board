import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

const HEADER =
  'key,started,project,name,cost_usd,turns,agent_minutes,tokens_total,tokens_output,reuse_pct,reused,new,callers_open,tests,level,model,import_usage'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ponytail-board-test-'))
  tempDirs.push(dir)
  return dir
}

function todayStamp(): string {
  const d = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} 10:00`
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('returns missing_dir when configured band directory does not exist', async () => {
  const root = makeTempDir()
  const missing = path.join(root, 'does-not-exist')
  const host = mockHost({ settings: { bandDir: missing } })
  const worker = await mountWorker(main, { host })

  try {
    const snapshot = await worker.request('board.load', { periodDays: 30 })
    assert.equal(snapshot.status, 'missing_dir')
    assert.equal(snapshot.bandDir, missing)
    assert.equal(snapshot.summary.sessions, 0)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('reads CSV ledgers and board-threads.json from band directory', async () => {
  const dir = makeTempDir()
  const started = todayStamp()
  const csv = [
    HEADER,
    `11111111-1111-1111-1111-111111111111-1,${started},demo,Build dashboard,2.35,4,15.5,250000,8200,70,7,3,0,8 passed,full,claude-opus-5-5,`,
    `22222222-2222-2222-2222-222222222222-2,2020-01-01 09:00,legacy,Ancient task,5.00,9,45.0,800000,12000,,0,0,0,not run,full,claude-opus-5-5,`
  ].join('\n')

  fs.writeFileSync(path.join(dir, 'demo.csv'), `${csv}\n`, 'utf8')
  fs.writeFileSync(path.join(dir, '.ignored.csv'), `${HEADER}\n`, 'utf8')
  fs.writeFileSync(
    path.join(dir, 'board-threads.json'),
    JSON.stringify({
      '11111111-1111-1111-1111-111111111111': { title: 'Dashboard v1' }
    }),
    'utf8'
  )

  const host = mockHost({ settings: { bandDir: dir } })
  const worker = await mountWorker(main, { host })

  try {
    const last30 = await worker.request('board.load', { periodDays: 30 })
    assert.equal(last30.status, 'ok')
    assert.equal(last30.csvFiles, 1)
    assert.equal(last30.totalSessionsAllTime, 2)
    assert.equal(last30.summary.sessions, 1)
    assert.equal(last30.summary.costUsd, 2.35)
    assert.equal(last30.recentSessions[0].name, 'Dashboard v1')
    assert.equal(last30.projects.length, 1)

    const allTime = await worker.request('board.load', { periodDays: 0 })
    assert.equal(allTime.summary.sessions, 2)
    assert.equal(allTime.projects.length, 2)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('emits board.updated when a CSV ledger changes on disk', async () => {
  const dir = makeTempDir()
  const csvPath = path.join(dir, 'demo.csv')
  fs.writeFileSync(csvPath, `${HEADER}\n`, 'utf8')

  const host = mockHost({ settings: { bandDir: dir } })
  const worker = await mountWorker(main, { host })

  try {
    const initial = await worker.request('board.load', { periodDays: 30 })
    assert.equal(initial.watching, true)

    fs.writeFileSync(
      csvPath,
      `${HEADER}\n33333333-3333-3333-3333-333333333333-1,${todayStamp()},demo,New run,1.10,2,5.0,15000,600,,0,0,0,passed,full,claude-opus-5-5,\n`,
      'utf8'
    )

    // Wait for fs.watch + 250ms debounce to deliver the update event.
    const deadline = Date.now() + 2000
    while (worker.posts.length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 40))
    }

    assert.ok(worker.posts.some((post) => post.event === 'board.updated'))
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('returns error status when bandDir points to a non-directory path and defaults invalid periods to 30d', async () => {
  const dir = makeTempDir()
  const filePath = path.join(dir, 'not-a-directory')
  fs.writeFileSync(filePath, 'plain file', 'utf8')

  const host = mockHost({ settings: { bandDir: filePath } })
  const worker = await mountWorker(main, { host })

  try {
    const snapshot = await worker.request('board.load', { periodDays: 999 as never })
    assert.equal(snapshot.status, 'error')
    assert.equal(snapshot.periodDays, 30)
    assert.ok(snapshot.error && snapshot.error.length > 0)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

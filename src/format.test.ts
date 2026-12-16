import { assert, test } from 'orca/testing'
import {
  formatCost,
  formatDuration,
  formatModelName,
  formatPeriodLabel,
  formatTestResult,
  formatTokens
} from './format'
import { DEFAULT_PERIOD_DAYS, isPeriodDays, PERIOD_DAYS } from './protocol'

test('formats costs, tokens, durations, periods, and test labels in Japanese', () => {
  assert.equal(formatCost(null), '不明')
  assert.equal(formatCost(12.345), '$12.35')

  assert.equal(formatTokens(-1), '0')
  assert.equal(formatTokens(950), '950')
  assert.equal(formatTokens(12_500), '12.5k')
  assert.equal(formatTokens(6_227_845), '6.2M')

  assert.equal(formatDuration(0), '0秒')
  assert.equal(formatDuration(0.5), '30秒')
  assert.equal(formatDuration(12), '12分')
  assert.equal(formatDuration(12.5), '12分30秒')
  assert.equal(formatDuration(120), '2時間')
  assert.equal(formatDuration(98.7), '1時間39分')

  assert.deepEqual([...PERIOD_DAYS], [7, 30, 90, 0])
  assert.equal(DEFAULT_PERIOD_DAYS, 30)
  assert.equal(isPeriodDays(30), true)
  assert.equal(isPeriodDays(14), false)

  assert.equal(formatPeriodLabel(7), '直近7日')
  assert.equal(formatPeriodLabel(30), '直近30日')
  assert.equal(formatPeriodLabel(90), '直近90日')
  assert.equal(formatPeriodLabel(0), '全期間')

  assert.equal(formatTestResult('12 passed', 'passed'), '合格 12件')
  assert.equal(formatTestResult('passed', 'passed'), '合格')
  assert.equal(formatTestResult('2 failed', 'failed'), '失敗 2件')
  assert.equal(formatTestResult('stale', 'stale'), '古い結果')
  assert.equal(formatTestResult('not run', 'not_run'), '未実行')

  assert.equal(formatModelName('claude-opus-5-5'), 'Opus 5.5')
})

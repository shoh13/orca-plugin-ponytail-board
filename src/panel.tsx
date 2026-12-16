import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Code,
  EmptyState,
  Grid,
  Heading,
  IconButton,
  plugin,
  Progress,
  read,
  RelativeTime,
  Row,
  Select,
  set,
  Skeleton,
  Stack,
  Tab,
  Table,
  Tabs,
  Text,
  type PanelContext,
  type TableColumn,
  type TableRow,
  type TableSort
} from 'orca'
import {
  formatCost,
  formatDuration,
  formatPeriodLabel,
  formatTestResult,
  formatTokens
} from './format'
import {
  DEFAULT_PERIOD_DAYS,
  isPeriodDays,
  PERIOD_DAYS,
  type BoardSnapshot,
  type PeriodDays,
  type ProjectBreakdown,
  type SessionRow
} from './protocol'

const PERIOD_OPTIONS = PERIOD_DAYS.map((days) => ({
  value: String(days),
  label: formatPeriodLabel(days)
}))

const PROJECT_COLUMNS: readonly TableColumn[] = [
  { key: 'project', label: 'プロジェクト', minWidth: 'sm', sortable: true },
  { key: 'sessions', label: '件数', align: 'end', width: 'xs', sortable: true },
  { key: 'cost', label: 'コスト', align: 'end', width: 'sm', sortable: true },
  { key: 'time', label: '時間', align: 'end', width: 'sm', sortable: true },
  { key: 'tokens', label: 'トークン', align: 'end', width: 'sm', hideBelow: 'sm', sortable: true }
]

const SESSION_COLUMNS: readonly TableColumn[] = [
  { key: 'name', label: 'セッション', minWidth: 'md', sortable: true },
  { key: 'project', label: 'プロジェクト', width: 'sm', hideBelow: 'sm', sortable: true },
  { key: 'cost', label: 'コスト', align: 'end', width: 'xs', sortable: true },
  { key: 'time', label: '時間', align: 'end', width: 'xs', sortable: true },
  { key: 'tests', label: 'テスト', width: 'sm', hideBelow: 'sm', sortable: true }
]

const ALL_PROJECTS = '__all__'

const periodAtom = atom<PeriodDays>('periodDays', DEFAULT_PERIOD_DAYS, { persist: 'plugin' })
const tabAtom = atom<'projects' | 'sessions'>('activeTab', 'projects', { persist: 'plugin' })
const projectFilterAtom = atom<string>(ALL_PROJECTS)
const projectSortAtom = atom<TableSort>({ column: 'time', direction: 'desc' })
const sessionSortAtom = atom<TableSort>({ column: 'started', direction: 'desc' })
const snapshotAtom = atom<BoardSnapshot | null>(null)
const loadingAtom = atom<boolean>(true)
const requestErrorAtom = atom<string | null>(null)

let loadSequence = 0
let activeSignal: AbortSignal | undefined

async function refresh(nextPeriod?: PeriodDays): Promise<void> {
  const periodDays = nextPeriod ?? read(periodAtom)
  const seq = ++loadSequence
  set(loadingAtom, true)
  set(requestErrorAtom, null)

  try {
    const data = await plugin.request('board.load', { periodDays }, { signal: activeSignal })
    if (seq !== loadSequence || activeSignal?.aborted) return
    set(snapshotAtom, data)
    const currentFilter = read(projectFilterAtom)
    if (
      currentFilter !== ALL_PROJECTS &&
      !data.projects.some((p) => p.project === currentFilter)
    ) {
      set(projectFilterAtom, ALL_PROJECTS)
    }
  } catch (err) {
    if (seq !== loadSequence || activeSignal?.aborted) return
    const message = err instanceof Error ? err.message : String(err)
    set(requestErrorAtom, message)
  } finally {
    if (seq === loadSequence && !activeSignal?.aborted) {
      set(loadingAtom, false)
    }
  }
}

function selectPeriod(raw: string): void {
  const parsed = Number(raw)
  const next: PeriodDays = isPeriodDays(parsed) ? parsed : DEFAULT_PERIOD_DAYS
  set(periodAtom, next)
  void refresh(next)
}

function sortProjects(projects: readonly ProjectBreakdown[], sort: TableSort): ProjectBreakdown[] {
  const dir = sort.direction === 'asc' ? 1 : -1
  return [...projects].sort((a, b) => {
    switch (sort.column) {
      case 'project':
        return a.project.localeCompare(b.project) * dir
      case 'sessions':
        return (a.sessions - b.sessions) * dir
      case 'cost':
        return ((a.costUsd ?? -1) - (b.costUsd ?? -1)) * dir
      case 'tokens':
        return (a.tokensTotal - b.tokensTotal) * dir
      case 'time':
      default:
        return (a.agentMinutes - b.agentMinutes) * dir
    }
  })
}

function sortSessions(sessions: readonly SessionRow[], sort: TableSort): SessionRow[] {
  const dir = sort.direction === 'asc' ? 1 : -1
  return [...sessions].sort((a, b) => {
    switch (sort.column) {
      case 'name':
        return a.name.localeCompare(b.name) * dir
      case 'project':
        return a.project.localeCompare(b.project) * dir
      case 'cost':
        return ((a.costUsd ?? -1) - (b.costUsd ?? -1)) * dir
      case 'time':
        return (a.agentMinutes - b.agentMinutes) * dir
      case 'tests':
        return (
          formatTestResult(a.tests, a.testStatus).localeCompare(
            formatTestResult(b.tests, b.testStatus)
          ) * dir
        )
      default:
        return a.started.localeCompare(b.started) * dir
    }
  })
}

function compactName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim()
  return clean.length > 52 ? `${clean.slice(0, 51)}…` : clean
}

function KpiCard(props: { label: string; value: string; note: string }) {
  return (
    <Box padding="sm" border radius="md" background="card" gap="xs">
      <Text muted size="xs">
        {props.label}
      </Text>
      <Text weight="semibold" size="md" truncate>
        {props.value}
      </Text>
      <Text muted size="xs" truncate>
        {props.note}
      </Text>
    </Box>
  )
}

export function setup(ctx: PanelContext): () => void {
  activeSignal = ctx.signal
  ctx.subscriptions.push(
    plugin.on('board.updated', () => {
      void refresh()
    })
  )
  void refresh()
  return () => {
    if (activeSignal === ctx.signal) activeSignal = undefined
  }
}

export default function Panel() {
  const periodDays = read(periodAtom)
  const activeTab = read(tabAtom)
  const projectFilter = read(projectFilterAtom)
  const projectSort = read(projectSortAtom)
  const sessionSort = read(sessionSortAtom)
  const snapshot = read(snapshotAtom)
  const loading = read(loadingAtom)
  const requestError = read(requestErrorAtom)

  const header = (
    <Row justify="between" align="center" gap="xs" wrap>
      <Row gap="xs" align="center">
        <Heading level={2}>Ponytail ボード</Heading>
      </Row>
      <Row gap="xs" align="center">
        <Select
          label="集計期間"
          labelHidden
          value={String(periodDays)}
          options={PERIOD_OPTIONS}
          onChange={selectPeriod}
        />
        <IconButton
          icon="refresh"
          label="台帳を再読み込み"
          tooltip="Ponytail 台帳を再読み込みします"
          variant="ghost"
          size="sm"
          disabled={loading}
          onPress={() => void refresh()}
        />
      </Row>
    </Row>
  )

  if (requestError) {
    return (
      <Stack gap="md">
        {header}
        <Callout tone="danger" title="台帳を読み込めませんでした" icon="error">
          <Stack gap="xs">
            <Text size="sm">
              台帳データの取得に失敗したため、設定の bandDir と読み取り権限を確認して再試行してください。
            </Text>
            <Text size="xs" muted>
              {requestError}
            </Text>
            <Row>
              <Button variant="outline" size="sm" icon="refresh" onPress={() => void refresh()}>
                再試行
              </Button>
            </Row>
          </Stack>
        </Callout>
      </Stack>
    )
  }

  if (!snapshot) {
    return (
      <Stack gap="md">
        {header}
        <Skeleton shape="block" label="Ponytail ボードを読み込み中" />
        <Skeleton shape="text" lines={3} />
      </Stack>
    )
  }

  if (snapshot.status === 'error') {
    return (
      <Stack gap="md">
        {header}
        <Callout tone="danger" title="台帳ディレクトリを読み込めませんでした" icon="error">
          <Stack gap="xs">
            <Text size="sm">
              CSV ディレクトリを読み取れないため、設定の bandDir と読み取り権限を確認してください。
            </Text>
            <Text size="xs" muted>
              {snapshot.error ?? 'CSV ファイルの読み取り中に不明なエラーが発生しました。'}
            </Text>
            <Code>{snapshot.bandDir}</Code>
            <Row>
              <Button variant="outline" size="sm" icon="refresh" onPress={() => void refresh()}>
                再試行
              </Button>
            </Row>
          </Stack>
        </Callout>
      </Stack>
    )
  }

  if (snapshot.status === 'missing_dir' || snapshot.totalSessionsAllTime === 0) {
    const description =
      snapshot.status === 'missing_dir'
        ? '台帳ディレクトリが存在しないため、Claude Code で /ponytail band import を実行するか、設定の bandDir を確認してください。'
        : 'CSV 台帳にセッションがまだ記録されていないため、Claude Code で /ponytail band import を実行するか、設定の bandDir を確認してください。'
    return (
      <Stack gap="md">
        {header}
        <EmptyState icon="bar-chart-3" title="Ponytail 台帳が見つかりません" description={description}>
          <Stack gap="sm" align="center">
            <Text size="xs" muted>
              参照先: <Code>{snapshot.bandDir}</Code>
            </Text>
            <Button variant="outline" size="sm" icon="refresh" onPress={() => void refresh()}>
              再読み込み
            </Button>
          </Stack>
        </EmptyState>
      </Stack>
    )
  }

  const { summary } = snapshot
  const statusLine = (
    <Row justify="between" align="center" gap="xs" wrap>
      <Text muted size="xs">
        更新: <RelativeTime at={snapshot.loadedAt} format="short" muted />
        {` · CSV ${snapshot.csvFiles}件`}
      </Text>
      {snapshot.watching ? (
        <Badge tone="success">自動監視</Badge>
      ) : (
        <Badge tone="neutral">手動更新</Badge>
      )}
    </Row>
  )

  if (summary.sessions === 0) {
    return (
      <Stack gap="md">
        {header}
        {statusLine}
        <EmptyState
          icon="calendar"
          title={`${formatPeriodLabel(snapshot.periodDays)}のセッションはありません`}
          description={`選択した期間にセッションがなく、過去の履歴に${snapshot.totalSessionsAllTime}件あるため、全期間へ切り替えて確認してください。`}
        >
          <Button variant="outline" size="sm" onPress={() => selectPeriod('0')}>
            全期間を表示
          </Button>
        </EmptyState>
      </Stack>
    )
  }

  const costNote =
    summary.costUsd === null
      ? '単価データなし'
      : summary.pricedSessions < summary.sessions
        ? `${summary.pricedSessions}/${summary.sessions}件に単価あり`
        : `平均 ${formatCost(summary.costUsd / summary.sessions)}/件`

  const avgMinutes = summary.agentMinutes / summary.sessions
  const testsRun = summary.tests.passed + summary.tests.failed
  const passRate = testsRun > 0 ? Math.round((summary.tests.passed / testsRun) * 100) : null

  const sortedProjects = sortProjects(snapshot.projects, projectSort)
  const projectRows: TableRow[] = sortedProjects.map((p) => ({
    key: p.project,
    cells: {
      project: p.project,
      sessions: p.sessions,
      cost: formatCost(p.costUsd),
      time: formatDuration(p.agentMinutes),
      tokens: formatTokens(p.tokensTotal)
    }
  }))

  const filteredSessions =
    projectFilter !== ALL_PROJECTS
      ? snapshot.recentSessions.filter((s) => s.project === projectFilter)
      : snapshot.recentSessions
  const sortedSessions = sortSessions(filteredSessions, sessionSort)
  const sessionRows: TableRow[] = sortedSessions.map((s) => ({
    key: s.key,
    cells: {
      name: compactName(s.name),
      project: s.project,
      cost: formatCost(s.costUsd),
      time: formatDuration(s.agentMinutes),
      tests: formatTestResult(s.tests, s.testStatus)
    }
  }))

  const projectFilterOptions = [
    { value: ALL_PROJECTS, label: `すべてのプロジェクト (${snapshot.projects.length})` },
    ...snapshot.projects.map((p) => ({
      value: p.project,
      label: `${p.project} (${p.sessions})`
    }))
  ]

  return (
    <Stack gap="md">
      {header}
      {statusLine}

      {snapshot.warning ? (
        <Callout tone="warning" title="一部のファイルを読み込めませんでした" icon="warning">
          <Text size="xs">{snapshot.warning}</Text>
        </Callout>
      ) : null}

      <Grid columns={2} gap="xs">
        <KpiCard
          label={`セッション（${formatPeriodLabel(snapshot.periodDays)}）`}
          value={String(summary.sessions)}
          note={`${summary.turns}ターン`}
        />
        <KpiCard label="集計コスト" value={formatCost(summary.costUsd)} note={costNote} />
        <KpiCard
          label="トークン"
          value={formatTokens(summary.tokensTotal)}
          note={`出力 ${formatTokens(summary.tokensOutput)}`}
        />
        <KpiCard
          label="稼働時間"
          value={formatDuration(summary.agentMinutes)}
          note={`平均 ${formatDuration(avgMinutes)}/件`}
        />
      </Grid>

      <Box padding="sm" border radius="md" background="card" gap="xs">
        <Row justify="between" align="center" gap="xs">
          <Text muted size="xs">
            テスト結果
          </Text>
          <Text muted size="xs">
            {passRate === null ? '実行記録なし' : `合格率 ${passRate}%`}
          </Text>
        </Row>
        <Row gap="xs" wrap>
          <Badge tone={summary.tests.passed > 0 ? 'success' : 'neutral'}>
            {`合格 ${summary.tests.passed}件`}
          </Badge>
          <Badge tone={summary.tests.failed > 0 ? 'danger' : 'neutral'}>
            {`失敗 ${summary.tests.failed}件`}
          </Badge>
          {summary.tests.stale > 0 ? (
            <Badge tone="warning">{`古い結果 ${summary.tests.stale}件`}</Badge>
          ) : null}
          <Badge tone="neutral">{`未実行 ${summary.tests.notRun}件`}</Badge>
        </Row>
        {passRate !== null ? (
          <Progress label="テスト合格率" labelHidden value={passRate} />
        ) : null}
      </Box>

      <Tabs
        label="内訳"
        value={activeTab}
        onChange={(value) => set(tabAtom, value === 'sessions' ? 'sessions' : 'projects')}
      >
        <Tab value="projects" label={`プロジェクト (${snapshot.projects.length})`} icon="folder">
          <Stack gap="xs">
            <Table
              label="プロジェクト別内訳"
              columns={PROJECT_COLUMNS}
              rows={projectRows}
              sort={projectSort}
              maxHeight="md"
              emptyText="この期間のプロジェクトデータはありません。"
              onSortChange={(next) => set(projectSortAtom, next)}
              onRowAction={({ key }) => {
                set(projectFilterAtom, key)
                set(tabAtom, 'sessions')
              }}
            />
            <Text muted size="xs">
              プロジェクトをダブルクリックするか Enter キーを押すと、最近のセッションを絞り込めます。
            </Text>
          </Stack>
        </Tab>

        <Tab value="sessions" label={`セッション (${filteredSessions.length})`} icon="activity">
          <Stack gap="xs">
            {snapshot.projects.length > 1 ? (
              <Select
                label="プロジェクトで絞り込み"
                labelHidden
                value={projectFilter}
                options={projectFilterOptions}
                onChange={(value) => set(projectFilterAtom, value)}
              />
            ) : null}
            <Table
              label="最近のセッション"
              columns={SESSION_COLUMNS}
              rows={sessionRows}
              sort={sessionSort}
              maxHeight="md"
              emptyText="条件に一致するセッションはありません。"
              onSortChange={(next) => set(sessionSortAtom, next)}
            />
          </Stack>
        </Tab>
      </Tabs>
    </Stack>
  )
}

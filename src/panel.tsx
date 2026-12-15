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
import { formatCost, formatDuration, formatPeriodLabel, formatTokens } from './format'
import type { BoardSnapshot, PeriodDays, ProjectBreakdown, SessionRow } from './protocol'

const PERIOD_OPTIONS = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '0', label: 'All time' }
] as const

const PROJECT_COLUMNS: readonly TableColumn[] = [
  { key: 'project', label: 'Project', minWidth: 'sm', sortable: true },
  { key: 'sessions', label: 'Sess', align: 'end', width: 'xs', sortable: true },
  { key: 'cost', label: 'Cost', align: 'end', width: 'sm', sortable: true },
  { key: 'time', label: 'Time', align: 'end', width: 'sm', sortable: true },
  { key: 'tokens', label: 'Tokens', align: 'end', width: 'sm', hideBelow: 'sm', sortable: true }
]

const SESSION_COLUMNS: readonly TableColumn[] = [
  { key: 'name', label: 'Session', minWidth: 'md', sortable: true },
  { key: 'project', label: 'Project', width: 'sm', hideBelow: 'sm', sortable: true },
  { key: 'cost', label: 'Cost', align: 'end', width: 'xs', sortable: true },
  { key: 'time', label: 'Time', align: 'end', width: 'xs', sortable: true },
  { key: 'tests', label: 'Tests', width: 'sm', hideBelow: 'sm', sortable: true }
]

const ALL_PROJECTS = '__all__'

const periodAtom = atom<PeriodDays>('periodDays', 30, { persist: 'plugin' })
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
  const next: PeriodDays = parsed === 7 || parsed === 30 || parsed === 90 || parsed === 0 ? parsed : 30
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
        return a.tests.localeCompare(b.tests) * dir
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
        <Heading level={2}>Ponytail Board</Heading>
      </Row>
      <Row gap="xs" align="center">
        <Select
          label="Period"
          labelHidden
          value={String(periodDays)}
          options={PERIOD_OPTIONS}
          onChange={selectPeriod}
        />
        <IconButton
          icon="refresh"
          label="Reload ledger"
          tooltip="Reload Ponytail ledger"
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
        <Callout tone="danger" title="Failed to load ledger" icon="error">
          <Stack gap="xs">
            <Text size="sm">{requestError}</Text>
            <Row>
              <Button variant="outline" size="sm" icon="refresh" onPress={() => void refresh()}>
                Retry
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
        <Skeleton shape="block" label="Loading Ponytail Board" />
        <Skeleton shape="text" lines={3} />
      </Stack>
    )
  }

  if (snapshot.status === 'error') {
    return (
      <Stack gap="md">
        {header}
        <Callout tone="danger" title="Could not read Ponytail directory" icon="error">
          <Stack gap="xs">
            <Text size="sm">{snapshot.error ?? 'Unknown error reading CSV files.'}</Text>
            <Code>{snapshot.bandDir}</Code>
            <Row>
              <Button variant="outline" size="sm" icon="refresh" onPress={() => void refresh()}>
                Retry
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
        ? 'The Ponytail band directory does not exist yet on this machine.'
        : 'No Ponytail sessions have been recorded in the CSV ledger yet.'
    return (
      <Stack gap="md">
        {header}
        <EmptyState icon="bar-chart-3" title="No Ponytail ledger found" description={description}>
          <Stack gap="sm" align="center">
            <Text size="xs" muted>
              Run <Code>/ponytail band import</Code> in Claude Code to backfill existing sessions
              into <Code>{snapshot.bandDir}</Code>.
            </Text>
            <Button variant="outline" size="sm" icon="refresh" onPress={() => void refresh()}>
              Reload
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
        Updated <RelativeTime at={snapshot.loadedAt} format="short" muted /> · {snapshot.csvFiles}{' '}
        {snapshot.csvFiles === 1 ? 'CSV' : 'CSVs'}
      </Text>
      {snapshot.watching ? <Badge tone="success">Live</Badge> : <Badge tone="neutral">Manual</Badge>}
    </Row>
  )

  if (summary.sessions === 0) {
    return (
      <Stack gap="md">
        {header}
        {statusLine}
        <EmptyState
          icon="calendar"
          title={`No sessions in ${formatPeriodLabel(snapshot.periodDays)}`}
          description={`${snapshot.totalSessionsAllTime} session(s) exist in earlier history.`}
        >
          <Button variant="outline" size="sm" onPress={() => selectPeriod('0')}>
            Show All Time
          </Button>
        </EmptyState>
      </Stack>
    )
  }

  const costNote =
    summary.costUsd === null
      ? 'no pricing data'
      : summary.pricedSessions < summary.sessions
        ? `${summary.pricedSessions}/${summary.sessions} priced`
        : `avg ${formatCost(summary.costUsd / summary.sessions)}/sess`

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
      tests: s.tests
    }
  }))

  const projectFilterOptions = [
    { value: ALL_PROJECTS, label: `All projects (${snapshot.projects.length})` },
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
        <Callout tone="warning" title="Partial read" icon="warning">
          <Text size="xs">{snapshot.warning}</Text>
        </Callout>
      ) : null}

      <Grid columns={2} gap="xs">
        <KpiCard
          label={`Sessions (${formatPeriodLabel(snapshot.periodDays)})`}
          value={String(summary.sessions)}
          note={`${summary.turns} ${summary.turns === 1 ? 'turn' : 'turns'}`}
        />
        <KpiCard label="Known cost" value={formatCost(summary.costUsd)} note={costNote} />
        <KpiCard
          label="Tokens"
          value={formatTokens(summary.tokensTotal)}
          note={`${formatTokens(summary.tokensOutput)} out`}
        />
        <KpiCard
          label="Agent time"
          value={formatDuration(summary.agentMinutes)}
          note={`avg ${formatDuration(avgMinutes)}/sess`}
        />
      </Grid>

      <Box padding="sm" border radius="md" background="card" gap="xs">
        <Row justify="between" align="center" gap="xs">
          <Text muted size="xs">
            Tests
          </Text>
          <Text muted size="xs">
            {passRate === null ? 'No runs recorded' : `${passRate}% pass rate`}
          </Text>
        </Row>
        <Row gap="xs" wrap>
          <Badge tone={summary.tests.passed > 0 ? 'success' : 'neutral'}>
            {summary.tests.passed} passed
          </Badge>
          <Badge tone={summary.tests.failed > 0 ? 'danger' : 'neutral'}>
            {summary.tests.failed} failed
          </Badge>
          {summary.tests.stale > 0 ? (
            <Badge tone="warning">{summary.tests.stale} stale</Badge>
          ) : null}
          <Badge tone="neutral">{summary.tests.notRun} not run</Badge>
        </Row>
        {passRate !== null ? (
          <Progress label="Test pass rate" labelHidden value={passRate} />
        ) : null}
      </Box>

      <Tabs
        label="Breakdown"
        value={activeTab}
        onChange={(value) => set(tabAtom, value === 'sessions' ? 'sessions' : 'projects')}
      >
        <Tab value="projects" label={`Projects (${snapshot.projects.length})`} icon="folder">
          <Stack gap="xs">
            <Table
              label="Project breakdown"
              columns={PROJECT_COLUMNS}
              rows={projectRows}
              sort={projectSort}
              maxHeight="md"
              emptyText="No project data in this period."
              onSortChange={(next) => set(projectSortAtom, next)}
              onRowAction={({ key }) => {
                set(projectFilterAtom, key)
                set(tabAtom, 'sessions')
              }}
            />
            <Text muted size="xs">
              Double-click or press Enter on a project to filter recent sessions.
            </Text>
          </Stack>
        </Tab>

        <Tab value="sessions" label={`Sessions (${filteredSessions.length})`} icon="activity">
          <Stack gap="xs">
            {snapshot.projects.length > 1 ? (
              <Select
                label="Filter by project"
                labelHidden
                value={projectFilter}
                options={projectFilterOptions}
                onChange={(value) => set(projectFilterAtom, value)}
              />
            ) : null}
            <Table
              label="Recent sessions"
              columns={SESSION_COLUMNS}
              rows={sessionRows}
              sort={sessionSort}
              maxHeight="md"
              emptyText="No matching sessions."
              onSortChange={(next) => set(sessionSortAtom, next)}
            />
          </Stack>
        </Tab>
      </Tabs>
    </Stack>
  )
}

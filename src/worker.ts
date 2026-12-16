import fs, { type Dirent, type FSWatcher } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { buildBoardSnapshot, emptySummary } from './ledger'
import {
  DEFAULT_PERIOD_DAYS,
  isPeriodDays,
  type BoardSnapshot,
  type PeriodDays
} from './protocol'

const WATCH_DEBOUNCE_MS = 250

type WatcherState = {
  targetDir: string
  watchingParent: boolean
  watcher: FSWatcher
}

let activeWatcher: WatcherState | null = null
let debounceTimer: (ReturnType<typeof setTimeout> & { unref?: () => void }) | null = null
let settingsSubscription: { dispose(): void } | null = null

function expandHome(rawPath: string): string {
  if (rawPath === '~') return os.homedir()
  if (rawPath.startsWith('~/') || rawPath.startsWith('~\\')) {
    return path.join(os.homedir(), rawPath.slice(2))
  }
  return rawPath
}

function defaultBandDir(): string {
  if (process.env.PONYTAIL_BAND_DIR?.trim()) {
    return path.resolve(expandHome(process.env.PONYTAIL_BAND_DIR.trim()))
  }
  const configRoot =
    process.env.XDG_CONFIG_HOME?.trim() ||
    (process.platform === 'win32' && process.env.APPDATA
      ? process.env.APPDATA
      : path.join(os.homedir(), '.config'))
  return path.join(configRoot, 'ponytail', 'band')
}

async function resolveBandDir(orca: OrcaWorkerApi): Promise<string> {
  try {
    const configured = await orca.settings.get('bandDir')
    if (typeof configured === 'string' && configured.trim()) {
      return path.resolve(expandHome(configured.trim()))
    }
  } catch {
    // Fall back to default location if settings are unavailable.
  }
  return defaultBandDir()
}

function normalizePeriod(input: unknown): PeriodDays {
  return isPeriodDays(input) ? input : DEFAULT_PERIOD_DAYS
}

function isRelevantWatchEvent(filename: string | null, watchingParent: boolean, bandBaseName: string): boolean {
  if (!filename) return true
  if (watchingParent) return filename === bandBaseName
  if (filename.startsWith('.')) return false
  if (filename.includes('.tmp.')) return false
  return filename.endsWith('.csv') || filename === 'board-threads.json'
}

function closeWatcher(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  if (activeWatcher) {
    try {
      activeWatcher.watcher.close()
    } catch {
      // Ignore close errors during shutdown or rebind.
    }
    activeWatcher = null
  }
}

function scheduleNotify(orca: OrcaWorkerApi, reason: string): void {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    orca.panels.post('board.updated', {
      changedAt: Date.now(),
      reason
    })
  }, WATCH_DEBOUNCE_MS)
  debounceTimer.unref?.()
}

function ensureWatcher(orca: OrcaWorkerApi, bandDir: string): boolean {
  const dirExists = fs.existsSync(bandDir)
  const desiredTarget = dirExists ? bandDir : path.dirname(bandDir)
  const watchingParent = !dirExists

  if (
    activeWatcher &&
    activeWatcher.targetDir === desiredTarget &&
    activeWatcher.watchingParent === watchingParent
  ) {
    return true
  }

  closeWatcher()

  if (!fs.existsSync(desiredTarget)) {
    return false
  }

  const bandBaseName = path.basename(bandDir)
  try {
    const watcher = fs.watch(desiredTarget, (_eventType, filename) => {
      const name = typeof filename === 'string' ? filename : null
      if (!isRelevantWatchEvent(name, watchingParent, bandBaseName)) return
      if (watchingParent && fs.existsSync(bandDir)) {
        ensureWatcher(orca, bandDir)
      }
      scheduleNotify(orca, name ?? 'change')
    })
    watcher.on('error', () => {
      closeWatcher()
    })
    watcher.unref?.()
    activeWatcher = { targetDir: desiredTarget, watchingParent, watcher }
    return true
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    orca.log(`ponytail-board watch unavailable for ${desiredTarget}: ${message}`)
    return false
  }
}

async function loadBoard(orca: OrcaWorkerApi, periodDays: PeriodDays): Promise<BoardSnapshot> {
  const bandDir = await resolveBandDir(orca)
  const nowMs = Date.now()
  const watching = ensureWatcher(orca, bandDir)

  let entries: Dirent[]
  try {
    entries = await fs.promises.readdir(bandDir, { withFileTypes: true })
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code
    if (code === 'ENOENT') {
      return {
        status: 'missing_dir',
        bandDir,
        loadedAt: nowMs,
        periodDays,
        csvFiles: 0,
        totalSessionsAllTime: 0,
        summary: emptySummary(),
        projects: [],
        recentSessions: [],
        watching
      }
    }
    const message = err instanceof Error ? err.message : String(err)
    return {
      status: 'error',
      bandDir,
      loadedAt: nowMs,
      periodDays,
      csvFiles: 0,
      totalSessionsAllTime: 0,
      summary: emptySummary(),
      projects: [],
      recentSessions: [],
      watching,
      error: message
    }
  }

  const csvNames = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.csv') && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort()

  const csvContents: string[] = []
  const skippedFiles: string[] = []
  for (const name of csvNames) {
    try {
      const text = await fs.promises.readFile(path.join(bandDir, name), 'utf8')
      csvContents.push(text)
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code
      if (code !== 'ENOENT') skippedFiles.push(name)
    }
  }

  let metadataJson = ''
  try {
    metadataJson = await fs.promises.readFile(path.join(bandDir, 'board-threads.json'), 'utf8')
  } catch {
    // board-threads.json is optional.
  }

  const warning =
    skippedFiles.length > 0
      ? `一部の CSV ファイル（${skippedFiles.join(', ')}）を読み取れなかったため、権限か bandDir 設定を確認してください。`
      : undefined

  return buildBoardSnapshot({
    bandDir,
    csvContents,
    metadataJson,
    periodDays,
    nowMs,
    watching,
    warning
  })
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('board.load', async (input) => {
    const periodDays = normalizePeriod(input?.periodDays)
    return loadBoard(orca, periodDays)
  })

  try {
    settingsSubscription = orca.settings.onDidChange(({ key }) => {
      if (key !== 'bandDir') return
      closeWatcher()
      scheduleNotify(orca, 'settings')
    })
  } catch {
    // Ignore if settings listener is not permitted in a constrained test host.
  }
}

export function deactivate(): void {
  closeWatcher()
  if (settingsSubscription) {
    settingsSubscription.dispose()
    settingsSubscription = null
  }
}

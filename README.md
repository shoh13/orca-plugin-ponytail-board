# Ponytail Board (Orca Plugin)

An Orca right-sidebar panel plugin that reads Ponytail's local Band CSV ledger (`~/.config/ponytail/band/`) and displays a 30-day (or 7d / 90d / All time) summary alongside Orca's Chat UI.

## Why a sidebar panel (`worker-panel`)?

- **UI slot:** Orca's Plugin API (Manifest v2 / Host API 1.10) does not provide a direct Chat UI injection slot (`sidebarCards` is also reserved and unimplemented). A right-sidebar panel (`contributes.panels` with `"ui": "components"`) is the official surface that stays visible beside Chat UI and terminals while inheriting Orca's native light/dark theme.
- **Data access:** Sandboxed UI panels have no filesystem access. A `trusted-worker` (`src/worker.ts`) reads `$XDG_CONFIG_HOME/ponytail/band/*.csv` (default `~/.config/ponytail/band/`) and `board-threads.json`, watches the folder for changes, and pushes live update events to the panel.

## Features

- Period selector: **30 days** (default), 7 days, 90 days, or All time
- KPI summary: Sessions (with turn count), Known cost, Tokens (total + output), Agent time
- Test outcomes: Passed / Failed / Stale / Not run badges and pass-rate bar
- Project breakdown table (sortable; double-click or Enter filters recent sessions)
- Recent sessions table with project filter and sorting
- Automatic file-change watching (`fs.watch`) plus a manual Reload button
- Empty state guiding users to run `/ponytail band import` when no CSV data exists yet
- Optional `bandDir` setting under Settings -> Plugins -> Ponytail Board

## Development & Verification

```sh
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
orca plugin inspect . --json
```

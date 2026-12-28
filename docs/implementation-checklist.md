# Implementation checklist

## Phase 1 — Architecture and project setup

- [x] Inspect and preserve the existing repository.
- [x] Create the Tauri 2 + React + TypeScript project.
- [x] Add Monaco Editor and native dialog dependencies.
- [x] Organize backend commands and services into modules.
- [x] Add shared error handling and application state.
- [x] Add safe workspace-relative filesystem operations.
- [x] Add real project templates and solution creation/parsing.
- [x] Add SQLite settings and workspace persistence.
- [x] Compile the full Rust desktop backend.
- [x] Type-check and build the frontend.
- [x] Run Rust tests and npm dependency audit.
- [x] Update documentation.

## Phase 2 — Visual Studio-style desktop shell and layout

- [x] Title bar and native window controls.
- [x] Dense Visual Studio-inspired dark, light, and blue themes.
- [x] Resizable tool windows and document area.
- [x] Solution Explorer, editor tabs, bottom panels, and status bar layout.

## Phase 3 — Menus, toolbars, panels, and window management

- [x] Functional menus with unavailable actions clearly disabled.
- [x] Functional toolbar actions; build-dependent selectors are disabled and labeled until Phase 7.
- [x] Panel visibility and layout persistence.

## Phase 4 — Filesystem and Solution Explorer

- [x] Open folder and open solution workflows.
- [x] File/folder creation, rename, delete, refresh, and search.
- [x] Context menus.
- [ ] Filesystem change tracking.
- [ ] Copy/paste and drag/drop.

## Phase 5 — Monaco editor and language integration

- [x] Multi-tab editing, save state, find/replace, and editor preferences.
- [x] Syntax highlighting and local Monaco language workers.
- [ ] Real LSP client architecture, language servers, and diagnostics.

## Phase 6 — Project templates and management

- [x] Backend project templates and solution generation.
- [x] New Project wizard.
- [ ] Add-existing-item, add-project, dependencies, references, and remaining project context commands.

## Phase 7 — Build and run system

- [ ] Toolchain detection, build/rebuild/clean/run, output capture, cancellation, and diagnostic navigation.

## Phase 8 — Integrated terminal

- [ ] Native PTY, configurable shells, multiple tabs, resize, and process termination.

## Phase 9 — Debugging

- [ ] Debug adapter client, breakpoints, stepping, stacks, locals, watches, and debug console.

## Phase 10 — Git integration

- [ ] Real Git CLI operations, changes, history, branches, and diff viewer.

## Phase 11 — Settings and extensions

- [x] Settings UI and persistence across restarts.
- [ ] Extension discovery, permissions, enable/disable, installation, and removal.

## Phase 12 — Testing, optimization, and Windows packaging

- [x] Rust unit tests, frontend type-check/build, dependency audit, and native smoke testing.
- [ ] Broader integration tests, performance optimization, signed Windows packaging, and final acceptance validation.

## Latest verification

- 10 Rust tests passed with the full desktop feature.
- Frontend type-check and production build passed.
- npm audit reported zero vulnerabilities.
- Tauri release build without packaging passed.
- Native smoke test verified launch, workspace restore, real explorer contents, Monaco editing, Ctrl+S save, Output logging, and on-disk changes.

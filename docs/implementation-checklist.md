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

Verification: 9 Rust tests passed with the desktop feature; frontend type-check and production build passed; npm audit reported zero vulnerabilities.

## Phase 2 — Visual Studio-style desktop shell and layout

- [ ] Title bar and native window controls.
- [ ] Dense Visual Studio-inspired dark, light, and blue themes.
- [ ] Resizable tool windows and document area.
- [ ] Solution Explorer, editor tabs, bottom panels, and status bar layout.

## Phase 3 — Menus, toolbars, panels, and window management

- [ ] Functional menus with unavailable actions clearly disabled.
- [ ] Functional toolbar actions and selectors.
- [ ] Panel visibility and layout persistence.

## Phase 4 — Filesystem and Solution Explorer

- [ ] Open folder and open solution workflows.
- [ ] File/folder creation, rename, delete, refresh, and search.
- [ ] Context menus and filesystem change tracking.

## Phase 5 — Monaco editor and language integration

- [ ] Multi-tab editing, save state, find/replace, and editor preferences.
- [ ] Syntax highlighting and language configuration.
- [ ] Real LSP client architecture and diagnostics.

## Phase 6 — Project templates and management

- [x] Backend project templates and solution generation.
- [ ] New Project wizard and project context commands.

## Phase 7 — Build and run system

- [ ] Toolchain detection, build/rebuild/clean/run, output capture, cancellation, and diagnostic navigation.

## Phase 8 — Integrated terminal

- [ ] Native PTY, configurable shells, multiple tabs, resize, and process termination.

## Phase 9 — Debugging

- [ ] Debug adapter client, breakpoints, stepping, stacks, locals, watches, and debug console.

## Phase 10 — Git integration

- [ ] Real Git CLI operations, changes, history, branches, and diff viewer.

## Phase 11 — Settings and extensions

- [ ] Settings UI and persistence across restarts.
- [ ] Extension discovery, permissions, enable/disable, installation, and removal.

## Phase 12 — Testing, optimization, and Windows packaging

- [ ] Integration tests, performance checks, signed Windows packaging, and final acceptance validation.

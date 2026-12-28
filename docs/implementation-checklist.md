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
- [x] Functional toolbar actions and build configuration/startup selectors; platform selection remains disabled.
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

- [x] Toolchain detection on PATH; no hardcoded compiler locations.
- [x] Real build, rebuild, clean, and run process execution.
- [x] Debug/Release configuration and startup-project selection.
- [x] Streamed stdout/stderr, progress status, and Output auto-scroll.
- [x] Cancellation using process groups on Unix and taskkill on Windows.
- [x] Compiler diagnostic parsing and clickable source navigation.
- [x] Real run tests for Rust, C, C++, Python, and JavaScript templates when toolchains are available.

Limits: C/C++ currently supports one main source file; JavaScript clean/rebuild requires package scripts; platform selection remains unavailable. Build and run are separate from DAP debugging.

## Phase 8 — Integrated terminal

- [ ] Native PTY, configurable shells, multiple tabs, resize, and process termination.

## Phase 9 — Debugging

- [x] Content-Length-framed DAP client with request routing, events, output forwarding, and shutdown.
- [x] Python `debugpy`, native LLDB DAP/CodeLLDB, JavaScript JS Debug, and custom adapter planning.
- [x] Editor breakpoints, continue/pause, step over/into/out, and current-line highlighting.
- [x] Real call stacks, locals, watch expressions, debug-console evaluation, and debuggee output.
- [x] Debug menu, contextual toolbar, keyboard shortcuts, and actionable adapter/target errors.
- [x] Real `debugpy` integration test and native UI verification of breakpoints, stepping, inspection, watches, console, and termination.
- [ ] Attach-to-process, DAP reverse requests, persisted breakpoints, and native/JavaScript adapter verification.

Limits: Python uses `main.py`; JavaScript uses `index.js`; native debugging requires a prior build in the selected configuration. Breakpoints and watches are memory-only. Native and JavaScript adapter paths were not exercised because those adapters are unavailable in the verification environment.

## Phase 10 — Git integration

- [ ] Real Git CLI operations, changes, history, branches, and diff viewer.

## Phase 11 — Settings and extensions

- [x] Settings UI and persistence across restarts.
- [ ] Extension discovery, permissions, enable/disable, installation, and removal.

## Phase 12 — Testing, optimization, and Windows packaging

- [x] Rust unit/integration tests, frontend type-check/build, dependency audit, and native smoke testing.
- [ ] Broader integration tests, performance optimization, signed Windows packaging, and final acceptance validation.

## Latest verification

- 19 Rust tests passed with the full desktop feature and 19 passed without default features.
- Real template runs passed for Rust, C, C++, Python, and JavaScript using detected toolchains.
- Process-group cancellation test passed.
- Real `debugpy` integration passed for breakpoints, locals, watches, call stacks, step-into/over/out, continue, and termination.
- Frontend type-check and production build passed.
- npm audit reported zero vulnerabilities.
- Tauri release build without packaging passed.
- Native smoke tests verified launch, workspace restore, explorer contents, Monaco editing/save, real Cargo build/run, streamed Output, and on-disk artifacts.
- Native debugger UI verified real locals, call stacks, watches, stepping, console evaluation, termination, and Paused/Ready status transitions.

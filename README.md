# My Visual Studio (MSV)

A native Windows desktop IDE inspired by Microsoft Visual Studio 2022. The application uses Rust and Tauri 2 for desktop integration and application services, with React, TypeScript, and Monaco Editor for the interface.

## Current status

The project foundation, Visual Studio-style shell, workspace explorer, project wizard, Monaco editing workflow, and initial build/run system are implemented and verified. This is not yet a complete IDE. Filesystem watching, LSP diagnostics, terminal, debugging, Git, extensions, and Windows packaging remain unimplemented and are explicitly marked in the UI. See [the implementation checklist](docs/implementation-checklist.md) for exact status.

Implemented:

- Tauri 2 desktop configuration for Windows 10 and Windows 11 x64, native dialogs, window controls, and application icons.
- Dense dark, light, and blue Visual Studio-inspired themes with resizable docked panels and SQLite-persisted layout preferences.
- Title bar, all requested menu categories, toolbar, activity bar, document tabs, bottom tool windows, and status bar.
- Unavailable actions are disabled and labeled as not implemented; no simulated debugger, terminal, Git, or LSP output is shown.
- Safe workspace-relative file reading, writing, creation, renaming, deletion, directory listing, and recursive file search.
- Lazy Solution Explorer with context menus, solution/project nodes, refresh, collapse, and search results.
- Real project templates for Rust console, Rust library, C, C++, Python, JavaScript, and empty projects, plus a New Project wizard.
- Visual Studio `.sln` creation and parsing. Solutions and folders are distinct workspace kinds.
- Monaco multi-tab editing with local workers, syntax highlighting, minimap, folding, find/replace, multi-cursor support, pin/close controls, dirty indicators, save/save all, autosave, and editor preferences.
- Real build/rebuild/clean/run execution with streamed stdout/stderr, Debug/Release configuration, startup-project selection, cancellation, and clickable compiler diagnostics.
- Toolchain detection on PATH for Cargo, C/C++ compilers, Python, Node.js, and npm. No compiler installation path is hardcoded.
- SQLite persistence for settings, panel layout, build preferences, and the restorable workspace.

## Build system limits

- Rust projects use Cargo directly.
- C and C++ projects currently use a single `main.c` or `main.cpp` entry point and a detected compiler on PATH.
- Python projects use `main.py`; build performs a real `py_compile` check.
- JavaScript projects use package scripts when present and otherwise `node --check`/`node index.js`. Clean and rebuild require a `clean` package script.
- Platform selection and debugging are not implemented. Build and run are not represented as debugging sessions.

## Architecture

```text
frontend/                 React components, editor, panels, dialogs, styles, and services
  src/
    app/                  Application composition and start page
    components/           Shared chrome and icons
    dialogs/              Project, settings, name, and confirmation dialogs
    editor/               Monaco setup and document editor
    explorer/             Lazy Solution Explorer
    menus/                Menu model and menu bar
    panels/               Activity, output, and diagnostic panels
    services/             Typed Tauri command boundary
    state/                Shared types and IDE controller
    themes/               Dark, light, and blue theme variables
    toolbars/             IDE toolbar
src-tauri/
  src/
    commands/             Tauri command boundary, including streamed build commands
    app.rs                Workspace, settings, and build-process state
    build.rs              Toolchain detection, build plans, cancellation, diagnostics
    database.rs           SQLite connection and schema
    error.rs              Shared error type
    filesystem.rs         Safe filesystem and search services
    projects.rs           Project templates and generation
    settings.rs           Persistent IDE preferences
    solutions.rs          Solution creation and parsing
  capabilities/           Tauri permission capabilities
  tauri.conf.json         Desktop window, build, and bundle configuration
```

Application logic belongs in Rust. The frontend invokes typed Tauri commands and does not simulate filesystem, build, debugger, terminal, or language-server behavior.

## Prerequisites

- Windows 10 or Windows 11 x64 for the desktop target.
- Rust stable and the MSVC build tools.
- Node.js 22 or newer.
- Microsoft Edge WebView2 Runtime.
- Git for source control integration.

Linux build prerequisites are only needed when compiling the Tauri shell on Linux; the core service tests can run without the desktop feature.

## Development

```bash
npm install
npm run tauri dev
```

The Vite development server binds only to `127.0.0.1:1420`.

## Verification

```bash
npm run typecheck
npm run build
npm audit --audit-level=high
cargo test --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --no-default-features
cargo fmt --manifest-path src-tauri/Cargo.toml --check
npm run tauri build -- --no-bundle
```

Current verification results:

- Full desktop Rust tests: 16 passed, including real Rust, C, C++, Python, and JavaScript template runs and process-group cancellation.
- Frontend type-check and production build: passed.
- npm audit: zero vulnerabilities.
- Tauri release build without packaging: passed.
- Native virtual-display smoke tests: launch, workspace restore, real Solution Explorer contents, Monaco editing and Ctrl+S save, real Cargo build/run, streamed Output, and on-disk artifacts verified.

## Safety and functionality policy

- Filesystem commands accept workspace-relative paths and reject traversal, absolute-path escape, and symbolic-link targets.
- Project creation uses create-new semantics and cleans up partial output on failure.
- Save responses preserve edits made while a save is in flight.
- Build cleanup is limited to known generated paths; cancellation uses process groups on Unix and `taskkill /T` on Windows.
- Missing features are disabled or labeled as not implemented in the UI.
- Build output, diagnostics, debugger values, and terminal output must come from real processes and adapters.

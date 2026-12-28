# My Visual Studio (MSV)

A native Windows desktop IDE inspired by Microsoft Visual Studio 2022. The application uses Rust and Tauri 2 for desktop integration and application services, with React, TypeScript, and Monaco Editor for the interface.

## Current status

The project foundation, Visual Studio-style shell, workspace explorer, project wizard, Monaco editing workflow, build/run system, and DAP debugging are implemented and verified. This is not yet a complete IDE. Filesystem watching, LSP diagnostics, terminal, Git, extensions, and Windows packaging remain unimplemented and are explicitly marked in the UI. See [the implementation checklist](docs/implementation-checklist.md) for exact status.

Implemented:

- Tauri 2 desktop configuration for Windows 10 and Windows 11 x64, native dialogs, window controls, and application icons.
- Dense dark, light, and blue Visual Studio-inspired themes with resizable docked panels and SQLite-persisted layout preferences.
- Title bar, all requested menu categories, toolbar, activity bar, document tabs, bottom tool windows, and status bar.
- Unavailable actions are disabled and labeled as not implemented; no simulated debugger, terminal, Git, or LSP output is shown.
- Real DAP debugging with editor breakpoints, continue/pause, step over/into/out, call stacks, locals, watch expressions, debug-console evaluation, and debuggee output.
- Debug menu, contextual toolbar, keyboard shortcuts, current-line highlighting, and persistent custom adapter settings. Missing adapters and invalid debug targets produce actionable errors.
- Safe workspace-relative file reading, writing, creation, renaming, deletion, directory listing, and recursive file search.
- Lazy Solution Explorer with context menus, solution/project nodes, refresh, collapse, and search results.
- Real project templates for Rust console, Rust library, C, C++, Python, JavaScript, and empty projects, plus a New Project wizard.
- Visual Studio `.sln` creation and parsing. Solutions and folders are distinct workspace kinds.
- Monaco multi-tab editing with local workers, syntax highlighting, minimap, folding, find/replace, multi-cursor support, pin/close controls, dirty indicators, save/save all, autosave, and editor preferences.
- Real build/rebuild/clean/run execution with streamed stdout/stderr, Debug/Release configuration, startup-project selection, cancellation, and clickable compiler diagnostics.
- Toolchain detection on PATH for Cargo, C/C++ compilers, Python, Node.js, and npm. No compiler installation path is hardcoded.
- SQLite persistence for settings, panel layout, build and debug-adapter preferences, and the restorable workspace.

## Build system limits

- Rust projects use Cargo directly.
- C and C++ projects currently use a single `main.c` or `main.cpp` entry point and a detected compiler on PATH.
- Python projects use `main.py`; build performs a real `py_compile` check.
- JavaScript projects use package scripts when present and otherwise `node --check`/`node index.js`. Clean and rebuild require a `clean` package script.
- Platform selection is not implemented. Build and run are not represented as debugging sessions; use Start Debugging for DAP-based debugging.

## Debugger

### Quick start

1. Open a project folder. For the verified Python workflow, use `main.py` as the entry point and install `debugpy`:

   ```bash
   python -m pip install debugpy
   ```

2. Open the source file you want to debug—for the Python workflow, `main.py`—and save it with **Ctrl+S**.
3. Place the cursor on a line and press **F9** or click the editor glyph margin to set a breakpoint.
4. Press **F5** or choose **Debug > Start Debugging**. For Rust, C, and C++, build the selected configuration first. JavaScript uses `index.js` and requires JS Debug.
5. When execution pauses, open the **Locals**, **Call Stack**, **Watch 1**, and **Debug Console** bottom tabs. Watch and console expressions are evaluated by the adapter against the selected stack frame.
6. Use **F10** to step over, **F11** to step into, **Shift+F11** to step out, **F5** to continue, and **Shift+F5** to stop.

If an adapter is not detected, install it using the requirements below or configure its executable and arguments in **Options**.

### Adapter details

- The Rust backend speaks the Debug Adapter Protocol using Content-Length-framed messages, routed requests, asynchronous events, and real adapter output. It does not fabricate stack frames, variables, watch values, or console results.
- Python launches `main.py` through `debugpy`. Install it with `python -m pip install debugpy` if the automatic module check fails.
- Rust, C, and C++ launch an already-built binary through `lldb-dap`, `lldb-vscode`, or `codelldb`. Build in the selected Debug or Release configuration first.
- JavaScript launches `index.js` through `js-debug` or `js-debug-adapter` on PATH.
- Options provides a custom adapter executable and arguments for other DAP adapters. Adapter discovery does not hardcode installation locations.
- Breakpoints and watches are kept in memory and are not persisted across application restarts. Attach-to-process and DAP reverse requests are not implemented; unsupported reverse requests receive an error response.
- Automated and native UI verification covered the Python/`debugpy` path. Native and JavaScript debugging still require verification with their respective adapters installed.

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
    state/                Shared types, IDE controller, and debugger controller
    themes/               Dark, light, and blue theme variables
    toolbars/             IDE toolbar
src-tauri/
  src/
    commands/             Tauri command boundary, including build and debug commands
    app.rs                Workspace, settings, build-process, and debug-session state
    build.rs              Toolchain detection, build plans, cancellation, diagnostics
    debugger.rs           DAP client, adapter planning, and debug-session lifecycle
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

- Full desktop Rust tests: 19 passed, including real Rust, C, C++, Python, and JavaScript template runs, process-group cancellation, and real `debugpy` breakpoint/step/inspection integration.
- Rust tests without default features: 19 passed.
- Frontend type-check and production build: passed.
- npm audit: zero vulnerabilities.
- Tauri release build without packaging: passed.
- Native virtual-display smoke tests: launch, workspace restore, real Solution Explorer contents, Monaco editing and Ctrl+S save, real Cargo build/run, streamed Output, on-disk artifacts, and Python debugging verified.
- Native debugger UI verified real breakpoints, locals, call stack, watches, step-into/over/out, console evaluation, termination, and Paused/Ready status transitions.

## Safety and functionality policy

- Filesystem commands accept workspace-relative paths and reject traversal, absolute-path escape, and symbolic-link targets.
- Project creation uses create-new semantics and cleans up partial output on failure.
- Save responses preserve edits made while a save is in flight.
- Build cleanup is limited to known generated paths; cancellation uses process groups on Unix and `taskkill /T` on Windows.
- Missing features are disabled or labeled as not implemented in the UI.
- Build output, diagnostics, debugger values, and terminal output must come from real processes and adapters.

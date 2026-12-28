# My Visual Studio (MSV)

A native Windows desktop IDE inspired by Microsoft Visual Studio 2022. The application uses Rust and Tauri 2 for desktop integration and application services, with React, TypeScript, and Monaco Editor for the interface.

## Current status

Phase 1 is implemented and verified. This is a foundation, not yet a complete IDE. Later phases remain in progress; see [the implementation checklist](docs/implementation-checklist.md) for exact status.

Implemented in Phase 1:

- Tauri 2 desktop shell configuration for Windows 10 and Windows 11 x64.
- React + TypeScript + Vite frontend with Monaco Editor dependencies.
- Modular Rust services for application state, filesystem, projects, solutions, settings, and persistence.
- Workspace-relative file reading, writing, creation, renaming, deletion, and directory listing with traversal and symlink protections.
- UTF-8 text file language detection for the initial supported languages.
- Real project templates for Rust console, Rust library, C, C++, Python, JavaScript, and empty projects.
- Visual Studio `.sln` creation and parsing. Solutions and folders are distinct workspace kinds.
- SQLite persistence for settings and the restorable workspace.
- Native dialog permissions and application icons.

## Architecture

```text
frontend/                 React components, editor, panels, styles, and services
  src/
src-tauri/
  src/
    commands/             Tauri command boundary
    app.rs                Workspace and managed application state
    database.rs           SQLite connection and schema
    error.rs              Shared error type
    filesystem.rs         Safe workspace-relative filesystem service
    projects.rs           Project templates and project generation
    settings.rs           Persistent IDE preferences
    solutions.rs          Solution creation and parsing
  capabilities/           Tauri permission capabilities
  tauri.conf.json         Desktop window, build, and bundle configuration
```

Application logic belongs in Rust. The frontend invokes typed Tauri commands and does not simulate filesystem, build, debugger, or language-server behavior.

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
```

Phase 1 verification result: full desktop tests passed (9 tests), core tests passed, frontend type-check and production build passed, and npm reported zero vulnerabilities.

## Safety and functionality policy

- Filesystem commands accept workspace-relative paths and reject traversal, absolute-path escape, and symbolic-link targets.
- Project creation uses create-new semantics and cleans up partial output on failure.
- Missing features must be disabled or labeled as not implemented in the UI.
- Build output, diagnostics, debugger values, and terminal output must come from real processes and adapters.

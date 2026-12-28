use std::path::{Path, PathBuf};

use regex::Regex;
use serde::{Deserialize, Serialize};
use tokio::process::Command;

use crate::{
    app::Workspace,
    error::{AppError, Result},
    filesystem, solutions,
};

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum BuildKind {
    Build,
    Rebuild,
    Clean,
    Run,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildRequest {
    pub kind: BuildKind,
    pub configuration: String,
    pub project_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildSession {
    pub id: String,
    pub command: String,
    pub cwd: PathBuf,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildOutputEvent {
    pub session_id: String,
    pub stream: String,
    pub line: String,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostic {
    pub path: String,
    pub line: u32,
    pub column: u32,
    pub severity: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildCompleted {
    pub session_id: String,
    pub success: bool,
    pub exit_code: Option<i32>,
    pub diagnostics: Vec<Diagnostic>,
    pub duration_ms: u128,
    pub command: String,
}

#[derive(Debug, Clone)]
pub struct CommandSpec {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
}

impl CommandSpec {
    pub fn display(&self) -> String {
        std::iter::once(self.program.to_string_lossy().into_owned())
            .chain(self.args.iter().cloned())
            .collect::<Vec<_>>()
            .join(" ")
    }
}

#[derive(Debug, Clone)]
pub struct BuildPlan {
    pub steps: Vec<CommandSpec>,
    pub clean_paths: Vec<PathBuf>,
    pub create_dirs: Vec<PathBuf>,
    pub cwd: PathBuf,
}

impl BuildPlan {
    fn new(cwd: PathBuf) -> Self {
        Self {
            steps: Vec::new(),
            clean_paths: Vec::new(),
            create_dirs: Vec::new(),
            cwd,
        }
    }

    pub fn display(&self) -> String {
        if self.steps.is_empty() && !self.clean_paths.is_empty() {
            return format!(
                "Remove generated outputs: {}",
                self.clean_paths
                    .iter()
                    .map(|path| path.to_string_lossy())
                    .collect::<Vec<_>>()
                    .join(", ")
            );
        }
        self.steps
            .iter()
            .map(CommandSpec::display)
            .collect::<Vec<_>>()
            .join(" && ")
    }
}

#[cfg(test)]
#[derive(Debug)]
pub struct BuildResult {
    pub success: bool,
    pub exit_code: Option<i32>,
    pub output: String,
    pub diagnostics: Vec<Diagnostic>,
}

fn detect_program(candidates: &[&str], description: &str) -> Result<PathBuf> {
    for candidate in candidates {
        if let Ok(path) = which::which(candidate) {
            return Ok(path);
        }
    }
    Err(AppError::invalid(format!(
        "{description} was not found on PATH. Install it or add its directory to PATH, then retry."
    )))
}

pub(crate) fn project_root(workspace: &Workspace, requested: Option<&str>) -> Result<PathBuf> {
    if let Some(requested) = requested.filter(|path| !path.trim().is_empty()) {
        let path = filesystem::resolve_existing(&workspace.root, requested)?;
        if path.is_dir() {
            return Ok(path);
        }
        return path
            .parent()
            .map(Path::to_path_buf)
            .ok_or_else(|| AppError::invalid("The startup project has no parent folder."));
    }
    if let Some(solution_path) = &workspace.solution_path {
        let solution = solutions::parse_solution(solution_path)?;
        if let Some(project) = solution.projects.first() {
            let parent = Path::new(&project.path).parent().unwrap_or(Path::new(""));
            let relative = parent.to_string_lossy().replace('\\', "/");
            return filesystem::resolve_existing(&workspace.root, &relative);
        }
    }
    filesystem::resolve_existing(&workspace.root, "")
}

fn cargo_step(cargo: &Path, root: &Path, args: &[&str], release: bool) -> CommandSpec {
    let mut owned = args
        .iter()
        .map(|arg| (*arg).to_string())
        .collect::<Vec<_>>();
    if release {
        owned.push("--release".to_string());
    }
    CommandSpec {
        program: cargo.to_path_buf(),
        args: owned,
        cwd: root.to_path_buf(),
    }
}

fn cargo_plan(root: &Path, request: &BuildRequest, release: bool) -> Result<BuildPlan> {
    let cargo = detect_program(&["cargo"], "The Rust Cargo toolchain")?;
    let mut plan = BuildPlan::new(root.to_path_buf());
    match request.kind {
        BuildKind::Build => plan
            .steps
            .push(cargo_step(&cargo, root, &["build"], release)),
        BuildKind::Rebuild => {
            plan.steps.push(cargo_step(&cargo, root, &["clean"], false));
            plan.steps
                .push(cargo_step(&cargo, root, &["build"], release));
        }
        BuildKind::Clean => plan.steps.push(cargo_step(&cargo, root, &["clean"], false)),
        BuildKind::Run => plan.steps.push(cargo_step(&cargo, root, &["run"], release)),
    }
    Ok(plan)
}

fn python_plan(root: &Path, request: &BuildRequest) -> Result<BuildPlan> {
    let python = detect_program(&["python3", "python"], "Python")?;
    let script = root.join("main.py");
    if !script.is_file() {
        return Err(AppError::invalid(
            "The Python project does not contain main.py.",
        ));
    }
    let mut plan = BuildPlan::new(root.to_path_buf());
    let check = || CommandSpec {
        program: python.clone(),
        args: vec![
            "-m".to_string(),
            "py_compile".to_string(),
            "main.py".to_string(),
        ],
        cwd: root.to_path_buf(),
    };
    match request.kind {
        BuildKind::Build => plan.steps.push(check()),
        BuildKind::Rebuild => {
            plan.clean_paths.push(root.join("__pycache__"));
            plan.steps.push(check());
        }
        BuildKind::Clean => plan.clean_paths.push(root.join("__pycache__")),
        BuildKind::Run => plan.steps.push(CommandSpec {
            program: python.clone(),
            args: vec!["main.py".to_string()],
            cwd: root.to_path_buf(),
        }),
    }
    Ok(plan)
}

fn javascript_plan(root: &Path, request: &BuildRequest) -> Result<BuildPlan> {
    let package_path = root.join("package.json");
    let package = if package_path.is_file() {
        Some(serde_json::from_str::<serde_json::Value>(
            &std::fs::read_to_string(package_path)?,
        )?)
    } else {
        None
    };
    let has_script = |name: &str| {
        package
            .as_ref()
            .and_then(|value| value.get("scripts"))
            .and_then(|value| value.get(name))
            .and_then(|value| value.as_str())
            .is_some()
    };
    let script = root.join("index.js");
    if package.is_none() && !script.is_file() {
        return Err(AppError::invalid(
            "The JavaScript project needs package.json or index.js.",
        ));
    }
    let node = detect_program(&["node"], "Node.js")?;
    let npm = detect_program(&["npm"], "npm")?;
    let mut plan = BuildPlan::new(root.to_path_buf());
    let node_step = |args: &[&str]| CommandSpec {
        program: node.clone(),
        args: args.iter().map(|arg| (*arg).to_string()).collect(),
        cwd: root.to_path_buf(),
    };
    let npm_step = |args: &[&str]| CommandSpec {
        program: npm.clone(),
        args: args.iter().map(|arg| (*arg).to_string()).collect(),
        cwd: root.to_path_buf(),
    };
    match request.kind {
        BuildKind::Build => {
            if has_script("build") {
                plan.steps.push(npm_step(&["run", "build"]));
            } else {
                plan.steps.push(node_step(&["--check", "index.js"]));
            }
        }
        BuildKind::Rebuild => {
            if has_script("clean") {
                plan.steps.push(npm_step(&["run", "clean"]));
            } else {
                return Err(AppError::invalid(
                    "Rebuild requires a 'clean' script in package.json for this JavaScript project.",
                ));
            }
            if has_script("build") {
                plan.steps.push(npm_step(&["run", "build"]));
            } else {
                plan.steps.push(node_step(&["--check", "index.js"]));
            }
        }
        BuildKind::Clean => {
            if has_script("clean") {
                plan.steps.push(npm_step(&["run", "clean"]));
            } else {
                return Err(AppError::invalid(
                    "Clean requires a 'clean' script in package.json for this JavaScript project.",
                ));
            }
        }
        BuildKind::Run => {
            if has_script("start") {
                plan.steps.push(npm_step(&["start"]));
            } else {
                plan.steps.push(node_step(&["index.js"]));
            }
        }
    }
    Ok(plan)
}

fn native_plan(root: &Path, workspace: &Workspace, request: &BuildRequest) -> Result<BuildPlan> {
    let (source, compilers) = if root.join("main.cpp").is_file() {
        (root.join("main.cpp"), &["cl", "c++", "g++", "clang++"][..])
    } else if root.join("main.c").is_file() {
        (root.join("main.c"), &["cl", "cc", "gcc", "clang"][..])
    } else {
        return Err(AppError::invalid("No C or C++ entry point was found."));
    };
    let compiler = detect_program(compilers, "A C/C++ compiler")?;
    let is_msvc = compiler
        .file_name()
        .map(|name| {
            let name = name.to_string_lossy().to_lowercase();
            name == "cl" || name == "cl.exe"
        })
        .unwrap_or(false);
    let output_dir = root.join("target").join("msv");
    let binary = output_dir.join(format!(
        "{}{}",
        workspace.name,
        std::env::consts::EXE_EXTENSION
    ));
    let compile = CommandSpec {
        program: compiler,
        args: if is_msvc {
            vec![
                source.to_string_lossy().into_owned(),
                format!("/Fe:{}", binary.to_string_lossy()),
                format!("/Fo:{}", output_dir.to_string_lossy()),
            ]
        } else {
            vec![
                source.to_string_lossy().into_owned(),
                "-o".to_string(),
                binary.to_string_lossy().into_owned(),
            ]
        },
        cwd: root.to_path_buf(),
    };
    let mut plan = BuildPlan::new(root.to_path_buf());
    plan.create_dirs.push(output_dir.clone());
    match request.kind {
        BuildKind::Build => plan.steps.push(compile),
        BuildKind::Rebuild => {
            plan.clean_paths.push(output_dir);
            plan.steps.push(compile);
        }
        BuildKind::Clean => plan.clean_paths.push(output_dir),
        BuildKind::Run => {
            plan.steps.push(compile);
            plan.steps.push(CommandSpec {
                program: binary,
                args: Vec::new(),
                cwd: root.to_path_buf(),
            });
        }
    }
    Ok(plan)
}

pub fn create_plan(workspace: &Workspace, request: &BuildRequest) -> Result<BuildPlan> {
    if !request.configuration.eq_ignore_ascii_case("debug")
        && !request.configuration.eq_ignore_ascii_case("release")
    {
        return Err(AppError::invalid("Configuration must be Debug or Release."));
    }
    let release = request.configuration.eq_ignore_ascii_case("release");
    let root = project_root(workspace, request.project_path.as_deref())?;
    if root.join("Cargo.toml").is_file() {
        cargo_plan(&root, request, release)
    } else if root.join("main.py").is_file() {
        python_plan(&root, request)
    } else if root.join("package.json").is_file() || root.join("index.js").is_file() {
        javascript_plan(&root, request)
    } else if root.join("main.c").is_file() || root.join("main.cpp").is_file() {
        native_plan(&root, workspace, request)
    } else {
        Err(AppError::invalid(
            "No supported project was detected. Select a Rust, C, C++, Python, or JavaScript startup project.",
        ))
    }
}

pub async fn prepare_plan(plan: &BuildPlan) -> Result<()> {
    for path in &plan.clean_paths {
        match tokio::fs::symlink_metadata(path).await {
            Ok(metadata) => {
                if metadata.is_dir() {
                    tokio::fs::remove_dir_all(path).await?;
                } else {
                    tokio::fs::remove_file(path).await?;
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
        }
    }
    for directory in &plan.create_dirs {
        tokio::fs::create_dir_all(directory).await?;
    }
    Ok(())
}

#[cfg(test)]
pub async fn execute_plan(plan: &BuildPlan) -> Result<BuildResult> {
    prepare_plan(plan).await?;
    let mut output = String::new();
    for step in &plan.steps {
        let result = Command::new(&step.program)
            .args(&step.args)
            .current_dir(&step.cwd)
            .output()
            .await?;
        output.push_str(&String::from_utf8_lossy(&result.stdout));
        output.push_str(&String::from_utf8_lossy(&result.stderr));
        if !result.status.success() {
            let diagnostics = parse_diagnostics(&output);
            return Ok(BuildResult {
                success: false,
                exit_code: result.status.code(),
                output,
                diagnostics,
            });
        }
    }
    let diagnostics = parse_diagnostics(&output);
    Ok(BuildResult {
        success: true,
        exit_code: Some(0),
        output,
        diagnostics,
    })
}

pub async fn terminate_process(pid: u32) -> Result<()> {
    #[cfg(windows)]
    {
        let output = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .output()
            .await?;
        if output.status.success() {
            return Ok(());
        }
        return Err(AppError::invalid(
            String::from_utf8_lossy(&output.stderr).trim().to_string(),
        ));
    }
    #[cfg(unix)]
    {
        let group = Command::new("kill")
            .arg("-TERM")
            .arg(format!("-{pid}"))
            .output()
            .await?;
        if group.status.success() {
            return Ok(());
        }
        let direct = Command::new("kill")
            .arg("-TERM")
            .arg(pid.to_string())
            .output()
            .await?;
        if direct.status.success() {
            return Ok(());
        }
        return Err(AppError::invalid(
            String::from_utf8_lossy(&direct.stderr).trim().to_string(),
        ));
    }
    #[allow(unreachable_code)]
    Err(AppError::invalid(
        "Process cancellation is unsupported on this platform.",
    ))
}

pub fn parse_diagnostics(output: &str) -> Vec<Diagnostic> {
    let gcc = Regex::new(r"^(?P<file>.+?):(?P<line>\d+):(?P<column>\d+):\s*(?P<severity>error|warning):\s*(?P<message>.*)$").unwrap();
    let msvc = Regex::new(r"^(?P<file>.+?)\((?P<line>\d+),(?P<column>\d+)\):\s*(?P<severity>error|warning)[^:]*:\s*(?P<message>.*)$").unwrap();
    let rust_location =
        Regex::new(r"^\s*-->\s*(?P<file>.+):(?P<line>\d+):(?P<column>\d+)").unwrap();
    let mut diagnostics = Vec::new();
    let mut pending: Option<(String, String)> = None;
    for line in output.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("error") {
            if rest.starts_with(':') || rest.starts_with('[') || rest.starts_with(' ') {
                pending = Some(("error".to_string(), trimmed.to_string()));
            }
        } else if let Some(rest) = trimmed.strip_prefix("warning") {
            if rest.starts_with(':') || rest.starts_with('[') || rest.starts_with(' ') {
                pending = Some(("warning".to_string(), trimmed.to_string()));
            }
        }
        for pattern in [&gcc, &msvc] {
            if let Some(captures) = pattern.captures(trimmed) {
                diagnostics.push(Diagnostic {
                    path: captures["file"].replace('\\', "/"),
                    line: captures["line"].parse().unwrap_or(1),
                    column: captures["column"].parse().unwrap_or(1),
                    severity: captures["severity"].to_string(),
                    message: captures["message"].to_string(),
                });
                pending = None;
            }
        }
        if let Some(captures) = rust_location.captures(line) {
            let (severity, message) = pending
                .take()
                .unwrap_or_else(|| ("error".to_string(), "Compiler diagnostic".to_string()));
            diagnostics.push(Diagnostic {
                path: captures["file"].replace('\\', "/"),
                line: captures["line"].parse().unwrap_or(1),
                column: captures["column"].parse().unwrap_or(1),
                severity,
                message,
            });
        }
    }
    diagnostics
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;
    use crate::{
        app::WorkspaceKind,
        projects::{create_project, CreateProjectRequest, ProjectType},
    };

    #[test]
    fn parses_rust_and_native_diagnostics() {
        let output = "error[E0308]: mismatched types\n --> src/main.rs:2:5\nmain.c:4:9: error: expected ';'\n";
        let diagnostics = parse_diagnostics(output);
        assert_eq!(diagnostics.len(), 2);
        assert_eq!(diagnostics[0].path, "src/main.rs");
        assert_eq!(diagnostics[0].line, 2);
        assert_eq!(diagnostics[1].path, "main.c");
        assert_eq!(diagnostics[1].column, 9);
    }

    async fn run_template(project_type: ProjectType) -> BuildResult {
        let directory = tempdir().unwrap();
        let created = create_project(&CreateProjectRequest {
            name: "Smoke".to_string(),
            location: directory.path().to_path_buf(),
            solution_name: "Smoke".to_string(),
            project_type,
        })
        .unwrap();
        let workspace = Workspace {
            name: "Smoke".to_string(),
            root: created.project_path.clone(),
            kind: WorkspaceKind::Project,
            solution_path: None,
        };
        let plan = create_plan(
            &workspace,
            &BuildRequest {
                kind: BuildKind::Run,
                configuration: "Debug".to_string(),
                project_path: None,
            },
        )
        .unwrap();
        execute_plan(&plan).await.unwrap()
    }

    #[tokio::test]
    async fn rust_template_builds_and_runs_with_cargo() {
        let directory = tempdir().unwrap();
        let created = create_project(&CreateProjectRequest {
            name: "Smoke".to_string(),
            location: directory.path().to_path_buf(),
            solution_name: "Smoke".to_string(),
            project_type: ProjectType::RustConsole,
        })
        .unwrap();
        let workspace = Workspace {
            name: "Smoke".to_string(),
            root: directory.path().to_path_buf(),
            kind: WorkspaceKind::Solution,
            solution_path: Some(created.solution_path),
        };
        let plan = create_plan(
            &workspace,
            &BuildRequest {
                kind: BuildKind::Run,
                configuration: "Debug".to_string(),
                project_path: Some("Smoke".to_string()),
            },
        )
        .unwrap();
        let result = execute_plan(&plan).await.unwrap();
        assert!(result.success, "{}", result.output);
        assert_eq!(result.exit_code, Some(0));
        assert!(result.diagnostics.is_empty());
        assert!(result.output.contains("Hello, world!"));
    }

    #[tokio::test]
    async fn python_template_runs_when_python_is_available() {
        if detect_program(&["python3", "python"], "Python").is_err() {
            return;
        }
        let result = run_template(ProjectType::Python).await;
        assert!(result.success, "{}", result.output);
        assert!(result.output.contains("Hello, world!"));
    }

    #[tokio::test]
    async fn javascript_template_runs_when_node_is_available() {
        if detect_program(&["node", "npm"], "Node.js").is_err() {
            return;
        }
        let result = run_template(ProjectType::JavaScript).await;
        assert!(result.success, "{}", result.output);
        assert!(result.output.contains("Hello, world!"));
    }

    #[tokio::test]
    async fn native_templates_run_when_compilers_are_available() {
        for (project_type, compilers) in [
            (ProjectType::CConsole, &["cl", "cc", "gcc", "clang"][..]),
            (
                ProjectType::CppConsole,
                &["cl", "c++", "g++", "clang++"][..],
            ),
        ] {
            if detect_program(compilers, "A C/C++ compiler").is_err() {
                continue;
            }
            let result = run_template(project_type).await;
            assert!(result.success, "{}", result.output);
            assert!(result.output.contains("Hello, world!"));
        }
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn cancellation_terminates_the_process_group() {
        let mut command = Command::new("sh");
        command.args(["-c", "sleep 30 & wait"]).process_group(0);
        let mut child = command.spawn().unwrap();
        let pid = child.id().unwrap();
        terminate_process(pid).await.unwrap();
        let status = tokio::time::timeout(std::time::Duration::from_secs(5), child.wait())
            .await
            .unwrap()
            .unwrap();
        assert!(!status.success());
    }
}

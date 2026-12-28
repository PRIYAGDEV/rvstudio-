use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

use crate::{
    error::{AppError, Result},
    solutions::create_solution_file,
};

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ProjectType {
    RustConsole,
    RustLibrary,
    CConsole,
    CppConsole,
    Python,
    JavaScript,
    Empty,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectTemplate {
    pub id: String,
    pub name: String,
    pub language: String,
    pub project_type: ProjectType,
    pub description: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectRequest {
    pub name: String,
    pub location: PathBuf,
    pub solution_name: String,
    pub project_type: ProjectType,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedProject {
    pub name: String,
    pub project_path: PathBuf,
    pub solution_path: PathBuf,
    pub files: Vec<String>,
}

struct ProjectDefinition {
    project_file: &'static str,
    files: Vec<(&'static str, String)>,
}

pub fn list_project_templates() -> Vec<ProjectTemplate> {
    vec![
        ProjectTemplate {
            id: "rust-console".to_string(),
            name: "Console App".to_string(),
            language: "Rust".to_string(),
            project_type: ProjectType::RustConsole,
            description: "A command-line application with a Cargo manifest.".to_string(),
        },
        ProjectTemplate {
            id: "rust-library".to_string(),
            name: "Class Library".to_string(),
            language: "Rust".to_string(),
            project_type: ProjectType::RustLibrary,
            description: "A reusable Rust library with unit tests.".to_string(),
        },
        ProjectTemplate {
            id: "c-console".to_string(),
            name: "Console App".to_string(),
            language: "C".to_string(),
            project_type: ProjectType::CConsole,
            description: "A C console application with a main entry point.".to_string(),
        },
        ProjectTemplate {
            id: "cpp-console".to_string(),
            name: "Console App".to_string(),
            language: "C++".to_string(),
            project_type: ProjectType::CppConsole,
            description: "A C++ console application with a main entry point.".to_string(),
        },
        ProjectTemplate {
            id: "python-app".to_string(),
            name: "Python Application".to_string(),
            language: "Python".to_string(),
            project_type: ProjectType::Python,
            description: "A Python application with a main entry point.".to_string(),
        },
        ProjectTemplate {
            id: "javascript-app".to_string(),
            name: "JavaScript Application".to_string(),
            language: "JavaScript".to_string(),
            project_type: ProjectType::JavaScript,
            description: "A Node.js application with a package manifest.".to_string(),
        },
        ProjectTemplate {
            id: "empty-project".to_string(),
            name: "Empty Project".to_string(),
            language: "Any".to_string(),
            project_type: ProjectType::Empty,
            description: "An empty project and solution for existing files.".to_string(),
        },
    ]
}

fn validate_name(name: &str, label: &str) -> Result<()> {
    let mut characters = name.chars();
    let valid_first = characters
        .next()
        .map(|character| character.is_ascii_alphanumeric())
        .unwrap_or(false);
    if !valid_first
        || !characters.all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.')
        })
    {
        return Err(AppError::invalid(format!(
            "{label} must start with a letter or number and contain only letters, numbers, '.', '_' or '-'."
        )));
    }
    Ok(())
}

fn cargo_package_name(name: &str) -> String {
    name.replace('.', "-")
}

fn definition(project_type: ProjectType, name: &str) -> ProjectDefinition {
    match project_type {
        ProjectType::RustConsole => ProjectDefinition {
            project_file: "Cargo.toml",
            files: vec![
                (
                    "Cargo.toml",
                    format!(
                        "[package]\nname = \"{}\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[dependencies]\n",
                        cargo_package_name(name)
                    ),
                ),
                (
                    "src/main.rs",
                    "fn main() {\n    println!(\"Hello, world!\");\n}\n".to_string(),
                ),
            ],
        },
        ProjectType::RustLibrary => ProjectDefinition {
            project_file: "Cargo.toml",
            files: vec![
                (
                    "Cargo.toml",
                    format!(
                        "[package]\nname = \"{}\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[dependencies]\n",
                        cargo_package_name(name)
                    ),
                ),
                (
                    "src/lib.rs",
                    "pub fn add(left: u64, right: u64) -> u64 {\n    left + right\n}\n\n#[cfg(test)]\nmod tests {\n    use super::*;\n\n    #[test]\n    fn adds_values() {\n        assert_eq!(add(2, 2), 4);\n    }\n}\n".to_string(),
                ),
            ],
        },
        ProjectType::CConsole => ProjectDefinition {
            project_file: "main.c",
            files: vec![(
                "main.c",
                "#include <stdio.h>\n\nint main(void) {\n    printf(\"Hello, world!\\n\");\n    return 0;\n}\n".to_string(),
            )],
        },
        ProjectType::CppConsole => ProjectDefinition {
            project_file: "main.cpp",
            files: vec![(
                "main.cpp",
                "#include <iostream>\n\nint main() {\n    std::cout << \"Hello, world!\" << std::endl;\n    return 0;\n}\n".to_string(),
            )],
        },
        ProjectType::Python => ProjectDefinition {
            project_file: "main.py",
            files: vec![(
                "main.py",
                "def main() -> None:\n    print(\"Hello, world!\")\n\n\nif __name__ == \"__main__\":\n    main()\n".to_string(),
            )],
        },
        ProjectType::JavaScript => ProjectDefinition {
            project_file: "package.json",
            files: vec![
                (
                    "package.json",
                    format!(
                        "{{\n  \"name\": \"{}\",\n  \"version\": \"1.0.0\",\n  \"private\": true,\n  \"main\": \"index.js\",\n  \"scripts\": {{\n    \"start\": \"node index.js\"\n  }}\n}}\n",
                        name.to_lowercase()
                    ),
                ),
                (
                    "index.js",
                    "console.log('Hello, world!');\n".to_string(),
                ),
            ],
        },
        ProjectType::Empty => ProjectDefinition {
            project_file: "README.md",
            files: vec![(
                "README.md",
                format!("# {name}\n\nAdd files to this project using Solution Explorer.\n"),
            )],
        },
    }
}

fn write_project_files(project_root: &Path, definition: &ProjectDefinition) -> Result<Vec<String>> {
    let mut files = Vec::new();
    for (relative, content) in &definition.files {
        let path = project_root.join(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)?;
        file.write_all(content.as_bytes())?;
        files.push(relative.replace('\\', "/"));
    }
    Ok(files)
}

pub fn create_project(request: &CreateProjectRequest) -> Result<CreatedProject> {
    validate_name(&request.name, "Project name")?;
    validate_name(&request.solution_name, "Solution name")?;
    let location = dunce::canonicalize(&request.location)?;
    if !location.is_dir() {
        return Err(AppError::invalid("The project location is not a folder."));
    }
    let project_root = location.join(&request.name);
    let solution_path = location.join(format!("{}.sln", request.solution_name));
    if solution_path.exists() {
        return Err(AppError::invalid(
            "A solution with that name already exists.",
        ));
    }
    fs::create_dir(&project_root)?;
    let definition = definition(request.project_type, &request.name);
    let files = match write_project_files(&project_root, &definition) {
        Ok(files) => files,
        Err(error) => {
            let _ = fs::remove_dir_all(&project_root);
            return Err(error);
        }
    };
    let solution_project_path = format!("{}/{}", request.name, definition.project_file);
    if let Err(error) = create_solution_file(&solution_path, &request.name, &solution_project_path)
    {
        let _ = fs::remove_dir_all(&project_root);
        let _ = fs::remove_file(&solution_path);
        return Err(error);
    }
    Ok(CreatedProject {
        name: request.name.clone(),
        project_path: project_root,
        solution_path,
        files,
    })
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;
    use crate::solutions::parse_solution;

    #[test]
    fn every_template_creates_a_real_project_and_solution() {
        for project_type in [
            ProjectType::RustConsole,
            ProjectType::RustLibrary,
            ProjectType::CConsole,
            ProjectType::CppConsole,
            ProjectType::Python,
            ProjectType::JavaScript,
            ProjectType::Empty,
        ] {
            let directory = tempdir().unwrap();
            let request = CreateProjectRequest {
                name: "Sample".to_string(),
                location: directory.path().to_path_buf(),
                solution_name: "SampleSolution".to_string(),
                project_type,
            };
            let created = create_project(&request).unwrap();
            assert!(!created.files.is_empty());
            for file in created.files {
                assert!(created.project_path.join(file).is_file());
            }
            let solution = parse_solution(&created.solution_path).unwrap();
            assert_eq!(solution.projects[0].name, "Sample");
        }
    }

    #[test]
    fn invalid_names_and_existing_projects_are_rejected() {
        let directory = tempdir().unwrap();
        let mut request = CreateProjectRequest {
            name: "../escape".to_string(),
            location: directory.path().to_path_buf(),
            solution_name: "Sample".to_string(),
            project_type: ProjectType::RustConsole,
        };
        assert!(create_project(&request).is_err());
        request.name = "Sample".to_string();
        create_project(&request).unwrap();
        assert!(create_project(&request).is_err());
    }
}

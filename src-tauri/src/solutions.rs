use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, Result};

const PROJECT_TYPE_GUID: &str = "9A19103F-16F7-4668-BE54-9A1E7A4F7556";

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SolutionProject {
    pub name: String,
    pub path: String,
    pub project_type_guid: String,
    pub project_guid: String,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Solution {
    pub name: String,
    pub path: PathBuf,
    pub projects: Vec<SolutionProject>,
}

pub fn parse_solution(path: &Path) -> Result<Solution> {
    let path = dunce::canonicalize(path)?;
    if !path.is_file() {
        return Err(AppError::invalid("The selected solution is not a file."));
    }
    let content = fs::read_to_string(&path)
        .map_err(|_| AppError::invalid("The solution must be a UTF-8 text file."))?;
    let name = path
        .file_stem()
        .map(|name| name.to_string_lossy().into_owned())
        .ok_or_else(|| AppError::invalid("The solution name is invalid."))?;
    let mut projects = Vec::new();
    for line in content.lines() {
        let line = line.trim();
        if !line.starts_with("Project(") {
            continue;
        }
        let Some((left, right)) = line.split_once('=') else {
            return Err(AppError::invalid("A solution project entry is malformed."));
        };
        let fields: Vec<&str> = right.split('"').collect();
        if fields.len() < 6 {
            return Err(AppError::invalid("A solution project entry is malformed."));
        }
        let project_type_guid = left
            .trim()
            .strip_prefix("Project(\"")
            .and_then(|value| value.strip_suffix("\")"))
            .unwrap_or_default()
            .to_string();
        projects.push(SolutionProject {
            name: fields[1].to_string(),
            path: fields[3].replace('\\', "/"),
            project_type_guid,
            project_guid: fields[5].to_string(),
        });
    }
    Ok(Solution {
        name,
        path,
        projects,
    })
}

pub fn create_solution_file(
    path: &Path,
    project_name: &str,
    project_relative_path: &str,
) -> Result<Solution> {
    let project_guid = Uuid::new_v4().to_string().to_uppercase();
    let content = format!(
        "Microsoft Visual Studio Solution File, Format Version 12.00\n\
         # Visual Studio Version 17\n\
         VisualStudioVersion = 17.0.31903.59\n\
         MinimumVisualStudioVersion = 10.0.40219.1\n\
         Project(\"{{{PROJECT_TYPE_GUID}}}\") = \"{project_name}\", \"{}\", \"{{{project_guid}}}\"\n\
         EndProject\n\
         Global\n\
         \tGlobalSection(SolutionConfigurationPlatforms) = preSolution\n\
         \t\tDebug|Any CPU = Debug|Any CPU\n\
         \t\tRelease|Any CPU = Release|Any CPU\n\
         \tEndGlobalSection\n\
         EndGlobal\n",
        project_relative_path.replace('/', "\\")
    );
    let mut file = OpenOptions::new().write(true).create_new(true).open(path)?;
    file.write_all(content.as_bytes())?;
    parse_solution(path)
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;

    #[test]
    fn created_solution_can_be_parsed() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("Sample.sln");
        create_solution_file(&path, "Sample", "Sample/Cargo.toml").unwrap();
        let solution = parse_solution(&path).unwrap();
        assert_eq!(solution.name, "Sample");
        assert_eq!(solution.projects.len(), 1);
        assert_eq!(solution.projects[0].path, "Sample/Cargo.toml");
        assert!(solution.projects[0].project_guid.starts_with('{'));
    }

    #[test]
    fn existing_solution_is_not_overwritten() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("Sample.sln");
        fs::write(&path, "original").unwrap();
        assert!(create_solution_file(&path, "Sample", "Sample/Cargo.toml").is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "original");
    }
}

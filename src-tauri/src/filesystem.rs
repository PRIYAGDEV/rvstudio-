use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Component, Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use walkdir::WalkDir;

use crate::error::{AppError, Result};

const MAX_FILE_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum EntryKind {
    File,
    Directory,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub kind: EntryKind,
    pub extension: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileDocument {
    pub path: String,
    pub content: String,
    pub language: String,
}

pub fn language_for_path(path: &Path) -> String {
    match path
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
        .as_str()
    {
        "rs" => "rust",
        "c" => "c",
        "h" => "c",
        "cc" | "cpp" | "cxx" | "hpp" => "cpp",
        "cs" => "csharp",
        "py" => "python",
        "js" | "mjs" | "cjs" => "javascript",
        "ts" => "typescript",
        "tsx" => "typescript",
        "jsx" => "javascript",
        "html" | "htm" => "html",
        "css" => "css",
        "json" => "json",
        "md" => "markdown",
        "xml" | "sln" => "xml",
        _ => "plaintext",
    }
    .to_string()
}

fn normalize_relative(relative: &str) -> Result<PathBuf> {
    let path = Path::new(relative);
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(value) => normalized.push(value),
            Component::CurDir => {}
            _ => {
                return Err(AppError::invalid(
                    "Paths must stay inside the open workspace.",
                ))
            }
        }
    }
    Ok(normalized)
}

fn workspace_root(root: &Path) -> Result<PathBuf> {
    let root = dunce::canonicalize(root)?;
    if !root.is_dir() {
        return Err(AppError::invalid("The workspace root is not a directory."));
    }
    Ok(root)
}

pub(crate) fn resolve_existing(root: &Path, relative: &str) -> Result<PathBuf> {
    let root = workspace_root(root)?;
    let candidate = root.join(normalize_relative(relative)?);
    let metadata = fs::symlink_metadata(&candidate)?;
    if metadata.file_type().is_symlink() {
        return Err(AppError::invalid("Symbolic links are not supported."));
    }
    let resolved = dunce::canonicalize(&candidate)?;
    if !resolved.starts_with(&root) {
        return Err(AppError::invalid(
            "Paths must stay inside the open workspace.",
        ));
    }
    Ok(resolved)
}

fn resolve_new(root: &Path, relative: &str) -> Result<PathBuf> {
    let root = workspace_root(root)?;
    let normalized = normalize_relative(relative)?;
    if normalized.as_os_str().is_empty() {
        return Err(AppError::invalid("A file or folder name is required."));
    }
    let candidate = root.join(&normalized);
    let parent = candidate
        .parent()
        .ok_or_else(|| AppError::invalid("The workspace root cannot be replaced."))?;
    let parent = dunce::canonicalize(parent)?;
    if !parent.starts_with(&root) || !parent.is_dir() {
        return Err(AppError::invalid(
            "The parent folder must exist inside the workspace.",
        ));
    }
    let name = candidate
        .file_name()
        .ok_or_else(|| AppError::invalid("A valid file or folder name is required."))?;
    Ok(parent.join(name))
}

fn relative_path(root: &Path, path: &Path) -> Result<String> {
    let relative = path
        .strip_prefix(root)
        .map_err(|_| AppError::invalid("Paths must stay inside the open workspace."))?;
    Ok(relative.to_string_lossy().replace('\\', "/"))
}

fn entry(root: &Path, path: &Path) -> Result<FileEntry> {
    let metadata = fs::metadata(path)?;
    let kind = if metadata.is_dir() {
        EntryKind::Directory
    } else {
        EntryKind::File
    };
    Ok(FileEntry {
        name: path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default(),
        path: relative_path(root, path)?,
        kind,
        extension: path
            .extension()
            .map(|extension| extension.to_string_lossy().into_owned()),
    })
}

pub fn list_directory(root: &Path, relative: &str) -> Result<Vec<FileEntry>> {
    let root = workspace_root(root)?;
    let directory = resolve_existing(&root, relative)?;
    if !directory.is_dir() {
        return Err(AppError::invalid("The selected path is not a folder."));
    }
    let mut entries = Vec::new();
    for item in fs::read_dir(directory)? {
        let item = item?;
        if item.file_type()?.is_symlink() {
            continue;
        }
        entries.push(entry(&root, &item.path())?);
    }
    entries.sort_by(|left, right| {
        left.kind
            .eq(&EntryKind::File)
            .cmp(&right.kind.eq(&EntryKind::File))
            .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
    });
    Ok(entries)
}

pub fn read_file(root: &Path, relative: &str) -> Result<FileDocument> {
    let root = workspace_root(root)?;
    let path = resolve_existing(&root, relative)?;
    if !path.is_file() {
        return Err(AppError::invalid("The selected path is not a file."));
    }
    if fs::metadata(&path)?.len() > MAX_FILE_BYTES {
        return Err(AppError::invalid(
            "Files larger than 10 MB cannot be opened.",
        ));
    }
    let content = String::from_utf8(fs::read(&path)?)
        .map_err(|_| AppError::invalid("Only UTF-8 text files can be opened."))?;
    Ok(FileDocument {
        path: relative_path(&root, &path)?,
        content,
        language: language_for_path(&path),
    })
}

pub fn write_file(root: &Path, relative: &str, content: &str) -> Result<FileDocument> {
    let root = workspace_root(root)?;
    let path = resolve_existing(&root, relative)?;
    if !path.is_file() {
        return Err(AppError::invalid("The selected path is not a file."));
    }
    if content.len() as u64 > MAX_FILE_BYTES {
        return Err(AppError::invalid(
            "Files larger than 10 MB cannot be saved.",
        ));
    }
    fs::write(&path, content)?;
    Ok(FileDocument {
        path: relative_path(&root, &path)?,
        content: content.to_string(),
        language: language_for_path(&path),
    })
}

pub fn create_file(root: &Path, relative: &str, content: &str) -> Result<FileDocument> {
    let root = workspace_root(root)?;
    if content.len() as u64 > MAX_FILE_BYTES {
        return Err(AppError::invalid(
            "Files larger than 10 MB cannot be created.",
        ));
    }
    let path = resolve_new(&root, relative)?;
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)?;
    if let Err(error) = file
        .write_all(content.as_bytes())
        .and_then(|_| file.flush())
    {
        drop(file);
        let _ = fs::remove_file(&path);
        return Err(error.into());
    }
    Ok(FileDocument {
        path: relative_path(&root, &path)?,
        content: content.to_string(),
        language: language_for_path(&path),
    })
}

pub fn create_folder(root: &Path, relative: &str) -> Result<FileEntry> {
    let root = workspace_root(root)?;
    let path = resolve_new(&root, relative)?;
    fs::create_dir(&path)?;
    entry(&root, &path)
}

pub fn rename_path(root: &Path, relative: &str, new_name: &str) -> Result<FileEntry> {
    let root = workspace_root(root)?;
    let mut components = Path::new(new_name).components();
    if !matches!(
        (components.next(), components.next()),
        (Some(Component::Normal(_)), None)
    ) {
        return Err(AppError::invalid("Enter one valid file or folder name."));
    }
    let source = resolve_existing(&root, relative)?;
    if source == root {
        return Err(AppError::invalid("The workspace root cannot be renamed."));
    }
    let parent = source
        .parent()
        .ok_or_else(|| AppError::invalid("The workspace root cannot be renamed."))?;
    let relative_parent = relative_path(&root, parent)?;
    let destination_relative = Path::new(&relative_parent)
        .join(new_name)
        .to_string_lossy()
        .replace('\\', "/");
    let destination = resolve_new(&root, &destination_relative)?;
    fs::rename(&source, &destination)?;
    entry(&root, &destination)
}

pub fn delete_path(root: &Path, relative: &str) -> Result<()> {
    let root = workspace_root(root)?;
    let path = resolve_existing(&root, relative)?;
    if path == root {
        return Err(AppError::invalid("The workspace root cannot be deleted."));
    }
    if path.is_dir() {
        fs::remove_dir_all(path)?;
    } else {
        fs::remove_file(path)?;
    }
    Ok(())
}

pub fn search_files(root: &Path, query: &str, limit: usize) -> Result<Vec<FileEntry>> {
    let root = workspace_root(root)?;
    let query = query.trim().to_lowercase();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let limit = limit.clamp(1, 200);
    let mut matches = Vec::new();
    let walker = WalkDir::new(&root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            if entry.depth() == 0 || entry.file_type().is_symlink() {
                return entry.depth() == 0;
            }
            if entry.file_type().is_dir() {
                let name = entry.file_name().to_string_lossy();
                return !matches!(
                    name.as_ref(),
                    ".git" | ".vs" | "target" | "node_modules" | "bin" | "obj" | "dist"
                );
            }
            true
        });
    for item in walker {
        let item = item.map_err(|error| AppError::internal(error.to_string()))?;
        if !item.file_type().is_file() {
            continue;
        }
        let path = item.path();
        let relative = relative_path(&root, path)?;
        let name = item.file_name().to_string_lossy();
        if name.to_lowercase().contains(&query) || relative.to_lowercase().contains(&query) {
            matches.push(entry(&root, path)?);
            if matches.len() >= limit {
                break;
            }
        }
    }
    matches.sort_by(|left, right| left.path.cmp(&right.path));
    Ok(matches)
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;

    #[test]
    fn files_are_created_read_updated_renamed_and_deleted() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        create_folder(root, "src").unwrap();
        create_file(root, "src/main.rs", "fn main() {}\n").unwrap();
        assert_eq!(read_file(root, "src/main.rs").unwrap().language, "rust");
        write_file(root, "src/main.rs", "fn main() { println!(\"Hi\"); }\n").unwrap();
        let renamed = rename_path(root, "src/main.rs", "lib.rs").unwrap();
        assert_eq!(renamed.path, "src/lib.rs");
        assert!(read_file(root, "src/lib.rs")
            .unwrap()
            .content
            .contains("Hi"));
        delete_path(root, "src").unwrap();
        assert!(!root.join("src").exists());
    }

    #[test]
    fn traversal_and_overwrite_are_rejected() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        create_file(root, "note.txt", "original").unwrap();
        assert!(create_file(root, "note.txt", "replacement").is_err());
        assert!(read_file(root, "../note.txt").is_err());
        assert!(create_folder(root, "/tmp/msv-escape").is_err());
        assert_eq!(read_file(root, "note.txt").unwrap().content, "original");
    }

    #[test]
    fn directories_sort_before_files() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        create_file(root, "a.txt", "a").unwrap();
        create_folder(root, "z").unwrap();
        let entries = list_directory(root, "").unwrap();
        assert_eq!(entries[0].kind, EntryKind::Directory);
        assert_eq!(entries[1].kind, EntryKind::File);
    }

    #[test]
    fn search_matches_real_files_and_skips_excluded_directories() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        create_folder(root, "src").unwrap();
        create_folder(root, "node_modules").unwrap();
        create_file(root, "src/main.rs", "fn main() {}\n").unwrap();
        create_file(root, "node_modules/main.js", "ignored").unwrap();
        let matches = search_files(root, "main", 20).unwrap();
        assert_eq!(matches.len(), 1);
        assert_eq!(matches[0].path, "src/main.rs");
        assert!(search_files(root, "", 20).unwrap().is_empty());
    }
}

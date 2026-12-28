export type Theme = 'dark' | 'light' | 'blue';
export type WorkspaceKind = 'solution' | 'project' | 'folder';
export type EntryKind = 'file' | 'directory';

export interface Settings {
  theme: Theme;
  fontFamily: string;
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  autosave: boolean;
  restoreWorkspace: boolean;
  terminalShell: string;
  solutionExplorerVisible: boolean;
  bottomPanelVisible: boolean;
  rightPanelWidth: number;
  bottomPanelHeight: number;
}

export const defaultSettings: Settings = {
  theme: 'dark',
  fontFamily: 'Cascadia Code',
  fontSize: 14,
  tabSize: 4,
  wordWrap: true,
  autosave: false,
  restoreWorkspace: true,
  terminalShell: 'PowerShell',
  solutionExplorerVisible: true,
  bottomPanelVisible: true,
  rightPanelWidth: 320,
  bottomPanelHeight: 220,
};

export interface Workspace {
  name: string;
  root: string;
  kind: WorkspaceKind;
  solutionPath: string | null;
}

export interface FileEntry {
  name: string;
  path: string;
  kind: EntryKind;
  extension: string | null;
}

export interface FileDocument {
  path: string;
  content: string;
  language: string;
}

export interface EditorDocument extends FileDocument {
  name: string;
  savedContent: string;
  dirty: boolean;
  pinned: boolean;
}

export interface SolutionProject {
  name: string;
  path: string;
  projectTypeGuid: string;
  projectGuid: string;
}

export interface Solution {
  name: string;
  path: string;
  projects: SolutionProject[];
}

export interface OpenedSolution {
  workspace: Workspace;
  solution: Solution;
}

export type ProjectType =
  | 'rustConsole'
  | 'rustLibrary'
  | 'cConsole'
  | 'cppConsole'
  | 'python'
  | 'javaScript'
  | 'empty';

export interface ProjectTemplate {
  id: string;
  name: string;
  language: string;
  projectType: ProjectType;
  description: string;
}

export interface CreateProjectRequest {
  name: string;
  location: string;
  solutionName: string;
  projectType: ProjectType;
}

export interface CreatedProject {
  name: string;
  projectPath: string;
  solutionPath: string;
  files: string[];
}

export interface OperationLog {
  id: number;
  time: string;
  message: string;
  kind: 'info' | 'success' | 'error';
}

export interface CursorPosition {
  line: number;
  column: number;
}

export function fileName(path: string): string {
  return path.split('/').pop() ?? path;
}

export function parentPath(path: string): string {
  return path.split('/').slice(0, -1).join('/');
}

export function joinPath(parent: string, name: string): string {
  return parent ? `${parent.replace(/\/$/, '')}/${name}` : name;
}

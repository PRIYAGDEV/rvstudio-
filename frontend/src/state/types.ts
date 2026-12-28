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
  buildConfiguration: string;
  startupProject: string;
  debugAdapterPath: string;
  debugAdapterArgs: string;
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
  buildConfiguration: 'Debug',
  startupProject: '',
  debugAdapterPath: '',
  debugAdapterArgs: '',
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

export type BottomPanelTab =
  | 'errors'
  | 'output'
  | 'locals'
  | 'callstack'
  | 'watch'
  | 'debug'
  | 'terminal'
  | 'package'
  | 'find'
  | 'git';

export type TerminalShell = 'PowerShell' | 'Command Prompt' | 'Bash';
export type TerminalStatus = 'running' | 'exited';

export interface TerminalStartRequest {
  shell: TerminalShell;
  rows: number;
  cols: number;
}

export interface TerminalSession {
  id: string;
  shell: TerminalShell;
  cwd: string;
  pid: number;
  rows: number;
  cols: number;
}

export interface TerminalEvent {
  sessionId: string;
  kind: 'output' | 'exit' | 'error';
  data?: string;
  exitCode?: number;
  signal?: string;
  message?: string;
}

export interface TerminalOutputChunk {
  id: number;
  data: string;
}

export interface TerminalTab {
  session: TerminalSession;
  status: TerminalStatus;
  output: TerminalOutputChunk[];
  exitCode: number | null;
  signal: string | null;
  error?: string;
}

export interface TerminalController {
  terminals: TerminalTab[];
  activeTerminalId: string | null;
  focusRequest: number;
  selectTerminal: (id: string) => void;
  focusActive: () => void;
  createTerminal: (shell?: TerminalShell) => Promise<string | null>;
  closeTerminal: (id: string) => Promise<boolean>;
  restartTerminal: (id: string) => Promise<boolean>;
  writeTerminal: (id: string, data: string) => Promise<void>;
  resizeTerminal: (id: string, cols: number, rows: number) => Promise<void>;
}

export type BuildKind = 'build' | 'rebuild' | 'clean' | 'run';

export interface BuildRequest {
  kind: BuildKind;
  configuration: string;
  projectPath: string | null;
}

export interface BuildSession {
  id: string;
  command: string;
  cwd: string;
}

export interface BuildOutputEvent {
  sessionId: string;
  stream: 'stdout' | 'stderr';
  line: string;
}

export interface Diagnostic {
  path: string;
  line: number;
  column: number;
  severity: 'error' | 'warning' | string;
  message: string;
}

export interface BuildCompleted {
  sessionId: string;
  success: boolean;
  exitCode: number | null;
  diagnostics: Diagnostic[];
  durationMs: number;
  command: string;
}

export interface ActiveBuild {
  session: BuildSession;
  kind: BuildKind;
}

export interface DebugStartRequest {
  projectPath: string | null;
  configuration: string;
}

export interface DebugSession {
  id: string;
  language: string;
  command: string;
}

export interface DebugEvent {
  sessionId: string;
  kind: string;
  body: {
    event?: string;
    body?: any;
    category?: string;
    output?: string;
    message?: string;
    reason?: string;
    [key: string]: any;
  };
}

export interface DebugFrame {
  id: number;
  name: string;
  line: number;
  column: number;
  source?: { path?: string };
}

export interface DebugVariable {
  name: string;
  value: string;
  type?: string;
  variablesReference?: number;
  scope?: string;
}

export interface WatchExpression {
  id: number;
  expression: string;
  value?: string;
  error?: string;
}

export interface DebugConsoleEntry {
  id: number;
  category: string;
  output: string;
}

export type DebugStatus = 'inactive' | 'starting' | 'running' | 'paused';
export type DebugAction = 'continue' | 'next' | 'stepIn' | 'stepOut' | 'pause';

export interface DebugUIState {
  session: DebugSession | null;
  status: DebugStatus;
  callStack: DebugFrame[];
  variables: DebugVariable[];
  watches: WatchExpression[];
  console: DebugConsoleEntry[];
  currentFrame: DebugFrame | null;
}

export interface Breakpoint {
  path: string;
  line: number;
  verified?: boolean;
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

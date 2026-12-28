import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open } from '@tauri-apps/plugin-dialog';
import type {
  BuildRequest,
  BuildSession,
  CreatedProject,
  CreateProjectRequest,
  DebugSession,
  DebugStartRequest,
  FileDocument,
  FileEntry,
  OpenedSolution,
  ProjectTemplate,
  Settings,
  Solution,
  TerminalSession,
  TerminalStartRequest,
  Workspace,
} from '../state/types';

export const isDesktop = Boolean(
  (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__,
);

export function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

export async function invokeDesktop<T>(command: string, args?: Record<string, unknown>) {
  if (!isDesktop) {
    throw new Error('The native backend is unavailable. Start MSV with "npm run tauri dev".');
  }
  return invoke<T>(command, args);
}

function onePath(selection: string | string[] | null): string | null {
  if (Array.isArray(selection)) return selection[0] ?? null;
  return selection;
}

export async function pickFolder(title = 'Select Folder'): Promise<string | null> {
  if (!isDesktop) throw new Error('Folder selection is available only in the desktop app.');
  return onePath(await open({ directory: true, multiple: false, title }));
}

export async function pickSolution(): Promise<string | null> {
  if (!isDesktop) throw new Error('Solution selection is available only in the desktop app.');
  return onePath(
    await open({
      directory: false,
      multiple: false,
      title: 'Open Project/Solution',
      filters: [{ name: 'Visual Studio Solution', extensions: ['sln'] }],
    }),
  );
}

export const workspaceApi = {
  current: () => invokeDesktop<Workspace>('current_workspace'),
  openFolder: (path: string) => invokeDesktop<Workspace>('open_folder', { path }),
  openSolution: (path: string) => invokeDesktop<OpenedSolution>('open_solution', { path }),
  readSolution: () => invokeDesktop<Solution>('read_solution'),
  list: (path: string) => invokeDesktop<FileEntry[]>('list_directory', { path }),
  read: (path: string) => invokeDesktop<FileDocument>('read_file', { path }),
  write: (path: string, content: string) =>
    invokeDesktop<FileDocument>('write_file', { path, content }),
  createFile: (path: string, content = '') =>
    invokeDesktop<FileDocument>('create_file', { path, content }),
  createFolder: (path: string) => invokeDesktop<FileEntry>('create_folder', { path }),
  rename: (path: string, newName: string) =>
    invokeDesktop<FileEntry>('rename_path', { path, newName }),
  remove: (path: string) => invokeDesktop<void>('delete_path', { path }),
  search: (query: string) => invokeDesktop<FileEntry[]>('search_files', { query }),
};

export const projectApi = {
  templates: () => invokeDesktop<ProjectTemplate[]>('list_project_templates'),
  create: (request: CreateProjectRequest) =>
    invokeDesktop<CreatedProject>('create_project', { request }),
};

export const settingsApi = {
  get: () => invokeDesktop<Settings>('get_settings'),
  update: (settings: Settings) =>
    invokeDesktop<Settings>('update_settings', { settings }),
};

export const buildApi = {
  start: (request: BuildRequest) => invokeDesktop<BuildSession>('start_build', { request }),
  cancel: (sessionId: string) => invokeDesktop<void>('cancel_build', { sessionId }),
};

export const debugApi = {
  start: (request: DebugStartRequest) => invokeDesktop<DebugSession>('start_debug', { request }),
  request: <T = unknown>(sessionId: string, method: string, params: unknown) =>
    invokeDesktop<T>('debug_request', { sessionId, method, params }),
  stop: (sessionId: string) => invokeDesktop<void>('stop_debug', { sessionId }),
};

export const terminalApi = {
  start: (request: TerminalStartRequest) => invokeDesktop<TerminalSession>('start_terminal', { request }),
  write: (sessionId: string, data: string) =>
    invokeDesktop<void>('write_terminal', { sessionId, data }),
  resize: (sessionId: string, cols: number, rows: number) =>
    invokeDesktop<void>('resize_terminal', { sessionId, cols, rows }),
  close: (sessionId: string) => invokeDesktop<void>('close_terminal', { sessionId }),
};

export const windowApi = {
  minimize: () => getCurrentWindow().minimize(),
  toggleMaximize: () => getCurrentWindow().toggleMaximize(),
  close: () => getCurrentWindow().close(),
  startDragging: () => getCurrentWindow().startDragging(),
};

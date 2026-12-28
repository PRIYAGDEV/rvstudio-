import { useCallback, useEffect, useRef, useState } from 'react';
import type { editor } from 'monaco-editor';
import { listen } from '@tauri-apps/api/event';
import type { MenuActions } from '../menus/menuModel';
import { useDebugger } from './useDebugger';
import { useTerminals } from './useTerminals';
import {
  buildApi,
  errorMessage,
  isDesktop,
  pickFolder,
  pickSolution,
  projectApi,
  settingsApi,
  windowApi,
  workspaceApi,
} from '../services/desktop';
import {
  defaultSettings,
  fileName,
  joinPath,
  parentPath,
  type ActiveBuild,
  type BottomPanelTab,
  type BuildCompleted,
  type BuildKind,
  type BuildOutputEvent,
  type CreateProjectRequest,
  type Diagnostic,
  type CursorPosition,
  type EditorDocument,
  type FileEntry,
  type OperationLog,
  type Settings,
  type Solution,
  type TerminalShell,
  type Theme,
  type Workspace,
} from './types';

export type DialogState =
  | { type: 'newProject' | 'settings' | 'about' }
  | { type: 'name'; mode: 'newFile' | 'newFolder' | 'rename'; parent: string; entry?: FileEntry }
  | { type: 'delete'; entry: FileEntry };

export function useIdeController() {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [solution, setSolution] = useState<Solution | null>(null);
  const [documents, setDocuments] = useState<EditorDocument[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [status, setStatus] = useState('Ready');
  const [logs, setLogs] = useState<OperationLog[]>([]);
  const [cursor, setCursor] = useState<CursorPosition>({ line: 1, column: 1 });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FileEntry[] | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [collapseKey, setCollapseKey] = useState(0);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [activeBuild, setActiveBuild] = useState<ActiveBuild | null>(null);
  const [bottomTab, setBottomTab] = useState<BottomPanelTab>('output');
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const documentsRef = useRef<EditorDocument[]>([]);
  const settingsRef = useRef(settings);
  const workspaceRef = useRef(workspace);
  const solutionRef = useRef(solution);
  const activePathRef = useRef(activePath);
  const activeBuildRef = useRef(activeBuild);
  const completedSessions = useRef(new Set<string>());
  const autosaveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const logId = useRef(0);
  settingsRef.current = settings;
  workspaceRef.current = workspace;
  solutionRef.current = solution;
  activePathRef.current = activePath;
  activeBuildRef.current = activeBuild;

  const log = useCallback((message: string, kind: OperationLog['kind'] = 'info') => {
    const entry: OperationLog = {
      id: ++logId.current,
      time: new Date().toLocaleTimeString(),
      message,
      kind,
    };
    setLogs((current) => [...current.slice(-199), entry]);
  }, []);

  const reportError = useCallback((reason: unknown) => {
    const message = errorMessage(reason);
    setNotice(message);
    setStatus('Error');
    log(message, 'error');
  }, [log]);

  const updateDocuments = useCallback((updater: (current: EditorDocument[]) => EditorDocument[]) => {
    const next = updater(documentsRef.current);
    documentsRef.current = next;
    setDocuments(next);
  }, []);

  const selectDocument = useCallback((path: string | null) => {
    activePathRef.current = path;
    setActivePath(path);
  }, []);

  const applyWorkspace = useCallback((nextWorkspace: Workspace, nextSolution: Solution | null) => {
    workspaceRef.current = nextWorkspace;
    setWorkspace(nextWorkspace);
    setSolution(nextSolution);
    updateDocuments(() => []);
    selectDocument(null);
    setSearchResults(null);
    setSearchQuery('');
    setRefreshKey((key) => key + 1);
  }, [selectDocument, updateDocuments]);

  useEffect(() => {
    let cancelled = false;
    if (!isDesktop) {
      setStatus('Native backend unavailable');
      return () => {
        cancelled = true;
      };
    }
    settingsApi.get()
      .then((loaded) => {
        if (cancelled) return;
        settingsRef.current = loaded;
        setSettings(loaded);
      })
      .catch(reportError);
    workspaceApi.current()
      .then(async (restored) => {
        if (cancelled) return;
        let restoredSolution: Solution | null = null;
        if (restored.kind === 'solution') {
          restoredSolution = await workspaceApi.readSolution();
        }
        if (cancelled) return;
        applyWorkspace(restored, restoredSolution);
        log(`Restored workspace ${restored.name}.`, 'success');
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [applyWorkspace, log, reportError]);

  useEffect(() => {
    if (!isDesktop) return;
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    Promise.all([
      listen<BuildOutputEvent>('msv://build-output', (event) => {
        const prefix = event.payload.sessionId.slice(0, 8);
        log(`[${prefix}] ${event.payload.line}`, event.payload.stream === 'stderr' ? 'error' : 'info');
      }),
      listen<BuildCompleted>('msv://build-complete', (event) => {
        const payload = event.payload;
        const active = activeBuildRef.current?.session.id === payload.sessionId ? activeBuildRef.current : null;
        if (active) {
          activeBuildRef.current = null;
          setActiveBuild(null);
        } else {
          completedSessions.current.add(payload.sessionId);
        }
        setDiagnostics(payload.diagnostics);
        const label = active?.kind ?? 'build';
        const result = payload.success ? 'completed successfully' : `failed with exit code ${payload.exitCode ?? 'unknown'}`;
        log(`${label} ${result} in ${payload.durationMs} ms.`, payload.success ? 'success' : 'error');
        setStatus(payload.success ? `${label} completed` : `${label} failed`);
      }),
    ])
      .then((listeners) => {
        if (disposed) listeners.forEach((unlisten) => unlisten());
        else unlisteners.push(...listeners);
      })
      .catch(reportError);
    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [log, reportError]);

  const openFolder = useCallback(async () => {
    try {
      const path = await pickFolder('Open Folder');
      if (!path) return;
      setStatus('Opening folder…');
      const opened = await workspaceApi.openFolder(path);
      applyWorkspace(opened, null);
      log(`Opened folder ${opened.root}.`, 'success');
      setStatus('Ready');
    } catch (reason) {
      reportError(reason);
    }
  }, [applyWorkspace, log, reportError]);

  const openSolution = useCallback(async () => {
    try {
      const path = await pickSolution();
      if (!path) return;
      setStatus('Opening solution…');
      const opened = await workspaceApi.openSolution(path);
      applyWorkspace(opened.workspace, opened.solution);
      log(`Opened solution ${opened.solution.name} with ${opened.solution.projects.length} project(s).`, 'success');
      setStatus('Ready');
    } catch (reason) {
      reportError(reason);
    }
  }, [applyWorkspace, log, reportError]);

  const openFile = useCallback(async (path: string) => {
    const existing = documentsRef.current.find((document) => document.path === path);
    if (existing) {
      selectDocument(path);
      return true;
    }
    try {
      setStatus(`Opening ${path}…`);
      const document = await workspaceApi.read(path);
      const editorDocument: EditorDocument = {
        ...document,
        name: fileName(path),
        savedContent: document.content,
        dirty: false,
        pinned: false,
      };
      updateDocuments((current) => [...current.filter((item) => item.path !== path), editorDocument]);
      selectDocument(path);
      setCursor({ line: 1, column: 1 });
      setStatus('Ready');
      return true;
    } catch (reason) {
      reportError(reason);
      return false;
    }
  }, [reportError, selectDocument, updateDocuments]);

  const openDiagnostic = useCallback(async (diagnostic: Diagnostic) => {
    let path = diagnostic.path.replace(/\\/g, '/');
    const root = workspaceRef.current?.root.replace(/\\/g, '/');
    if (root && path.startsWith(`${root}/`)) path = path.slice(root.length + 1);
    const opened = await openFile(path);
    if (!opened) return;
    setTimeout(() => {
      const instance = editorRef.current;
      if (!instance) return;
      const position = { lineNumber: diagnostic.line, column: diagnostic.column };
      instance.setPosition(position);
      instance.revealPositionInCenterIfOutsideViewport(position);
      instance.focus();
      setCursor({ line: diagnostic.line, column: diagnostic.column });
    }, 80);
  }, [openFile]);

  const saveDocument = useCallback(async (path: string): Promise<boolean> => {
    const document = documentsRef.current.find((item) => item.path === path);
    if (!document) return false;
    if (!document.dirty) return true;
    const timer = autosaveTimers.current.get(path);
    if (timer) clearTimeout(timer);
    autosaveTimers.current.delete(path);
    try {
      const saved = await workspaceApi.write(path, document.content);
      updateDocuments((current) => current.map((item) => item.path === path ? {
        ...item,
        savedContent: saved.content,
        dirty: item.content !== saved.content,
      } : item));
      log(`Saved ${path}.`, 'success');
      setStatus('Ready');
      return true;
    } catch (reason) {
      reportError(reason);
      return false;
    }
  }, [log, reportError, updateDocuments]);

  const changeDocument = useCallback((path: string, content: string) => {
    updateDocuments((current) => current.map((document) => document.path === path ? {
      ...document,
      content,
      dirty: content !== document.savedContent,
    } : document));
    setStatus('Editing…');
    if (settingsRef.current.autosave) {
      const previous = autosaveTimers.current.get(path);
      if (previous) clearTimeout(previous);
      autosaveTimers.current.set(path, setTimeout(() => void saveDocument(path), 800));
    }
  }, [saveDocument, updateDocuments]);

  const saveActive = useCallback(() => {
    if (activePathRef.current) void saveDocument(activePathRef.current);
  }, [saveDocument]);

  const saveAll = useCallback(async () => {
    const dirty = documentsRef.current.filter((document) => document.dirty);
    for (const document of dirty) await saveDocument(document.path);
  }, [saveDocument]);

  const closeDocument = useCallback((path: string) => {
    const document = documentsRef.current.find((item) => item.path === path);
    if (!document) return;
    if (document.dirty && !window.confirm(`${document.name} has unsaved changes. Close without saving?`)) return;
    const timer = autosaveTimers.current.get(path);
    if (timer) clearTimeout(timer);
    autosaveTimers.current.delete(path);
    const index = documentsRef.current.findIndex((item) => item.path === path);
    const remaining = documentsRef.current.filter((item) => item.path !== path);
    updateDocuments(() => remaining);
    if (activePathRef.current === path) selectDocument(remaining[Math.min(index, remaining.length - 1)]?.path ?? null);
  }, [selectDocument, updateDocuments]);

  const closeAll = useCallback(() => {
    if (documentsRef.current.some((document) => document.dirty) && !window.confirm('Close all documents without saving unsaved changes?')) return;
    autosaveTimers.current.forEach(clearTimeout);
    autosaveTimers.current.clear();
    updateDocuments(() => []);
    selectDocument(null);
  }, [selectDocument, updateDocuments]);

  const closeOthers = useCallback(() => {
    const active = activePathRef.current;
    if (!active) return;
    const closing = documentsRef.current.filter((document) => document.path !== active && !document.pinned);
    if (closing.some((document) => document.dirty) && !window.confirm('Close other documents without saving unsaved changes?')) return;
    closing.forEach((document) => {
      const timer = autosaveTimers.current.get(document.path);
      if (timer) clearTimeout(timer);
      autosaveTimers.current.delete(document.path);
    });
    updateDocuments((current) => current.filter((document) => document.path === active || document.pinned));
  }, [updateDocuments]);

  const togglePin = useCallback((path: string) => {
    updateDocuments((current) => current.map((document) => document.path === path ? { ...document, pinned: !document.pinned } : document));
  }, [updateDocuments]);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);
  const collapse = useCallback(() => setCollapseKey((key) => key + 1), []);

  const search = useCallback(async (query: string) => {
    setSearchQuery(query);
    if (!workspaceRef.current) return;
    try {
      setStatus(`Searching for ${query}…`);
      const results = await workspaceApi.search(query);
      setSearchResults(results);
      setStatus(`${results.length} file(s) found`);
    } catch (reason) {
      reportError(reason);
    }
  }, [reportError]);

  const clearSearch = useCallback(() => {
    setSearchResults(null);
    setSearchQuery('');
    setStatus('Ready');
  }, []);

  const getStartupProject = useCallback(() => {
    const configured = settingsRef.current.startupProject;
    const projects = solutionRef.current?.projects ?? [];
    if (configured && (projects.length === 0 || projects.some((project) => parentPath(project.path) === configured))) {
      return configured;
    }
    return projects[0] ? parentPath(projects[0].path) : '';
  }, []);

  const debuggerController = useDebugger({
    workspace,
    configuration: settings.buildConfiguration,
    startupProject: getStartupProject(),
    activePath,
    cursorLine: cursor.line,
    openDiagnostic,
    reportError,
    setStatus,
    log,
  });

  const terminalController = useTerminals({
    workspaceRoot: workspace?.root,
    defaultShell: settings.terminalShell as TerminalShell,
    reportError,
    log,
  });

  const startBuild = useCallback(async (kind: BuildKind) => {
    if (activeBuildRef.current) {
      setNotice('A build is already running. Cancel it before starting another.');
      return;
    }
    setDiagnostics([]);
    try {
      setStatus(`${kind} starting…`);
      const session = await buildApi.start({
        kind,
        configuration: settingsRef.current.buildConfiguration,
        projectPath: getStartupProject() || null,
      });
      if (completedSessions.current.has(session.id)) {
        completedSessions.current.delete(session.id);
        return;
      }
      const active = { session, kind };
      activeBuildRef.current = active;
      setActiveBuild(active);
      log(`Started ${kind}: ${session.command}`);
      setStatus(`${kind} running…`);
    } catch (reason) {
      reportError(reason);
    }
  }, [getStartupProject, log, reportError]);

  const cancelBuild = useCallback(async () => {
    const active = activeBuildRef.current;
    if (!active) return;
    try {
      await buildApi.cancel(active.session.id);
      log(`Cancellation requested for ${active.kind}.`);
      setStatus(`Canceling ${active.kind}…`);
    } catch (reason) {
      reportError(reason);
    }
  }, [log, reportError]);

  const updateSettings = useCallback(async (next: Settings, persist = true): Promise<boolean> => {
    settingsRef.current = next;
    setSettings(next);
    if (!persist) return true;
    try {
      const saved = await settingsApi.update(next);
      settingsRef.current = saved;
      setSettings(saved);
      return true;
    } catch (reason) {
      reportError(reason);
      return false;
    }
  }, [reportError]);

  const setLayout = useCallback((patch: Partial<Settings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
  }, []);

  const persistSettings = useCallback(async () => updateSettings(settingsRef.current), [updateSettings]);

  const setTheme = useCallback((theme: Theme) => {
    void updateSettings({ ...settingsRef.current, theme });
  }, [updateSettings]);

  const setBuildConfiguration = useCallback((buildConfiguration: string) => {
    void updateSettings({ ...settingsRef.current, buildConfiguration });
  }, [updateSettings]);

  const setStartupProject = useCallback((startupProject: string) => {
    void updateSettings({ ...settingsRef.current, startupProject });
  }, [updateSettings]);

  const setTerminalShell = useCallback((terminalShell: TerminalShell) => {
    void updateSettings({ ...settingsRef.current, terminalShell });
  }, [updateSettings]);

  const showTerminal = useCallback(() => {
    if (!settingsRef.current.bottomPanelVisible) {
      void updateSettings({ ...settingsRef.current, bottomPanelVisible: true });
    }
    setBottomTab('terminal');
    if (terminalController.terminals.length === 0) {
      void terminalController.createTerminal(settingsRef.current.terminalShell as TerminalShell);
    } else {
      terminalController.focusActive();
    }
  }, [terminalController.createTerminal, terminalController.focusActive, terminalController.terminals.length, updateSettings]);

  const saveSettingsDialog = useCallback(async (next: Settings) => {
    const saved = await updateSettings(next);
    if (saved) {
      setDialog(null);
      log('Saved IDE options.', 'success');
    }
    return saved;
  }, [log, updateSettings]);

  const createProject = useCallback(async (request: CreateProjectRequest): Promise<boolean> => {
    try {
      setStatus(`Creating ${request.name}…`);
      const created = await projectApi.create(request);
      const opened = await workspaceApi.openSolution(created.solutionPath);
      applyWorkspace(opened.workspace, opened.solution);
      log(`Created project ${created.name} with ${created.files.length} file(s).`, 'success');
      setStatus('Ready');
      setDialog(null);
      return true;
    } catch (reason) {
      reportError(reason);
      return false;
    }
  }, [applyWorkspace, log, reportError]);

  const submitNameDialog = useCallback(async (value: string): Promise<boolean> => {
    if (!dialog || dialog.type !== 'name') return false;
    try {
      if (dialog.mode === 'newFile') {
        const path = joinPath(dialog.parent, value);
        await workspaceApi.createFile(path);
        refresh();
        log(`Created file ${path}.`, 'success');
        setDialog(null);
        await openFile(path);
        return true;
      }
      if (dialog.mode === 'newFolder') {
        const path = joinPath(dialog.parent, value);
        await workspaceApi.createFolder(path);
        refresh();
        log(`Created folder ${path}.`, 'success');
        setDialog(null);
        return true;
      }
      const entry = dialog.entry;
      if (!entry) return false;
      const renamed = await workspaceApi.rename(entry.path, value);
      const oldActive = activePathRef.current;
      let newActive = oldActive;
      updateDocuments((current) => current.map((document) => {
        if (document.path !== entry.path && !document.path.startsWith(`${entry.path}/`)) return document;
        const path = `${renamed.path}${document.path.slice(entry.path.length)}`;
        if (oldActive === document.path) newActive = path;
        return { ...document, path, name: fileName(path) };
      }));
      if (oldActive && newActive !== oldActive) selectDocument(newActive);
      refresh();
      log(`Renamed ${entry.path} to ${renamed.path}.`, 'success');
      setDialog(null);
      return true;
    } catch (reason) {
      reportError(reason);
      return false;
    }
  }, [dialog, log, openFile, refresh, reportError, selectDocument, updateDocuments]);

  const deleteEntry = useCallback(async (): Promise<boolean> => {
    if (!dialog || dialog.type !== 'delete') return false;
    const entry = dialog.entry;
    try {
      await workspaceApi.remove(entry.path);
      const remaining = documentsRef.current.filter((document) => document.path !== entry.path && !document.path.startsWith(`${entry.path}/`));
      updateDocuments(() => remaining);
      if (activePathRef.current && !remaining.some((document) => document.path === activePathRef.current)) {
        selectDocument(remaining[0]?.path ?? null);
      }
      refresh();
      log(`Deleted ${entry.path}.`, 'success');
      setDialog(null);
      return true;
    } catch (reason) {
      reportError(reason);
      return false;
    }
  }, [dialog, log, refresh, reportError, selectDocument, updateDocuments]);

  const editorCommand = useCallback((command: string) => {
    const instance = editorRef.current;
    if (!instance) {
      setNotice('Open a document before using editor commands.');
      return;
    }
    instance.trigger('toolbar', command, null);
    instance.focus();
  }, []);

  const exit = useCallback(() => {
    if (!isDesktop) {
      setNotice('Window controls are available only in the desktop app.');
      return;
    }
    windowApi.close().catch(reportError);
  }, [reportError]);

  const menuActions: MenuActions = {
    newProject: () => setDialog({ type: 'newProject' }),
    openSolution: () => void openSolution(),
    openFolder: () => void openFolder(),
    save: saveActive,
    saveAll: () => void saveAll(),
    closeDocument: () => { if (activePathRef.current) closeDocument(activePathRef.current); },
    closeAll,
    closeOthers,
    exit,
    undo: () => editorCommand('undo'),
    redo: () => editorCommand('redo'),
    find: () => editorCommand('actions.find'),
    replace: () => editorCommand('editor.action.startFindReplaceAction'),
    goToLine: () => editorCommand('editor.action.gotoLine'),
    format: () => editorCommand('editor.action.formatDocument'),
    toggleExplorer: () => void updateSettings({ ...settingsRef.current, solutionExplorerVisible: !settingsRef.current.solutionExplorerVisible }),
    toggleBottom: () => void updateSettings({ ...settingsRef.current, bottomPanelVisible: !settingsRef.current.bottomPanelVisible }),
    showTerminal,
    setTheme,
    openSettings: () => setDialog({ type: 'settings' }),
    build: (kind) => void startBuild(kind),
    startDebug: () => void debuggerController.startDebug(),
    stopDebug: () => void debuggerController.stopDebug(),
    debugAction: (action) => void debuggerController.debugAction(action),
    toggleBreakpoint: debuggerController.toggleActiveBreakpoint,
    newFile: () => setDialog({ type: 'name', mode: 'newFile', parent: '' }),
    about: () => setDialog({ type: 'about' }),
  };

  return {
    settings,
    workspace,
    solution,
    documents,
    activePath,
    status,
    logs,
    cursor,
    searchQuery,
    searchResults,
    refreshKey,
    collapseKey,
    dialog,
    notice,
    diagnostics,
    activeBuild,
    bottomTab,
    startupProject: getStartupProject(),
    debugger: debuggerController,
    terminal: terminalController,
    editorRef,
    menuActions,
    showTerminal,
    setBottomTab,
    setDialog,
    setNotice,
    setSearchQuery,
    setCursor,
    openFolder,
    openSolution,
    openFile,
    openDiagnostic,
    startBuild,
    cancelBuild,
    setBuildConfiguration,
    setStartupProject,
    setTerminalShell,
    saveActive,
    saveAll,
    closeDocument,
    changeDocument,
    togglePin,
    refresh,
    collapse,
    search,
    clearSearch,
    setLayout,
    persistSettings,
    createProject,
    submitNameDialog,
    deleteEntry,
    saveSettingsDialog,
    undo: () => editorCommand('undo'),
    redo: () => editorCommand('redo'),
  };
}

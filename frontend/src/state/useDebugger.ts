import { useCallback, useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { debugApi, isDesktop } from '../services/desktop';
import type {
  Breakpoint,
  DebugAction,
  DebugEvent,
  DebugFrame,
  DebugSession,
  DebugUIState,
  Diagnostic,
  OperationLog,
  Workspace,
} from './types';

interface DebuggerDeps {
  workspace: Workspace | null;
  configuration: string;
  startupProject: string;
  activePath: string | null;
  cursorLine: number;
  openDiagnostic: (diagnostic: Diagnostic) => Promise<void>;
  reportError: (reason: unknown) => void;
  setStatus: (status: string) => void;
  log: (message: string, kind?: OperationLog['kind']) => void;
}

const initialDebug: DebugUIState = {
  session: null,
  status: 'inactive',
  callStack: [],
  variables: [],
  watches: [],
  console: [],
  currentFrame: null,
};

export function useDebugger(deps: DebuggerDeps) {
  const [debug, setDebug] = useState<DebugUIState>(initialDebug);
  const [breakpoints, setBreakpoints] = useState<Breakpoint[]>([]);
  const debugRef = useRef(debug);
  const breakpointsRef = useRef(breakpoints);
  const latest = useRef(deps);
  const threadId = useRef<number | null>(null);
  const frameId = useRef<number | null>(null);
  const consoleId = useRef(0);
  const watchId = useRef(0);
  debugRef.current = debug;
  breakpointsRef.current = breakpoints;
  latest.current = deps;

  const updateDebug = useCallback((updater: (current: DebugUIState) => DebugUIState) => {
    const next = updater(debugRef.current);
    debugRef.current = next;
    setDebug(next);
  }, []);

  const updateBreakpoints = useCallback((updater: (current: Breakpoint[]) => Breakpoint[]) => {
    const next = updater(breakpointsRef.current);
    breakpointsRef.current = next;
    setBreakpoints(next);
  }, []);

  const resetDebug = useCallback(() => {
    threadId.current = null;
    frameId.current = null;
    latest.current.setStatus('Ready');
    updateDebug((current) => ({
      ...initialDebug,
      console: current.console,
      watches: current.watches,
    }));
  }, [updateDebug]);

  const appendConsole = useCallback((category: string, output: string) => {
    if (!output) return;
    const entry = { id: ++consoleId.current, category, output };
    updateDebug((current) => ({
      ...current,
      console: [...current.console.slice(-199), entry],
    }));
  }, [updateDebug]);

  const debugRequest = useCallback(async <T = unknown>(method: string, params: unknown): Promise<T> => {
    const session = debugRef.current.session;
    if (!session) throw new Error('No debug session is running.');
    return debugApi.request<T>(session.id, method, params);
  }, []);

  const evaluateWatches = useCallback(async (frame: number) => {
    for (const watch of debugRef.current.watches) {
      try {
        const result = await debugRequest<{ result?: string }>('evaluate', {
          expression: watch.expression,
          frameId: frame,
          context: 'watch',
        });
        updateDebug((current) => ({
          ...current,
          watches: current.watches.map((item) => item.id === watch.id ? { ...item, value: result.result ?? '', error: undefined } : item),
        }));
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : String(reason);
        updateDebug((current) => ({
          ...current,
          watches: current.watches.map((item) => item.id === watch.id ? { ...item, error: message } : item),
        }));
      }
    }
  }, [debugRequest, updateDebug]);

  const openFrame = useCallback(async (frame: DebugFrame) => {
    frameId.current = frame.id;
    updateDebug((current) => ({ ...current, currentFrame: frame, status: 'paused' }));
    try {
      const scopes = await debugRequest<{ scopes: { name: string; variablesReference: number }[] }>('scopes', { frameId: frame.id });
      const variables: DebugUIState['variables'] = [];
      for (const scope of scopes.scopes) {
        if (!scope.variablesReference) continue;
        const result = await debugRequest<{ variables: DebugUIState['variables'] }>('variables', {
          variablesReference: scope.variablesReference,
        });
        variables.push(...result.variables.map((variable) => ({ ...variable, scope: scope.name })));
      }
      updateDebug((current) => ({ ...current, variables }));
      await evaluateWatches(frame.id);
      if (frame.source?.path) {
        await latest.current.openDiagnostic({
          path: frame.source.path,
          line: frame.line,
          column: frame.column,
          severity: 'info',
          message: frame.name,
        });
        latest.current.setStatus('Paused');
      }
    } catch (reason) {
      latest.current.reportError(reason);
    }
  }, [debugRequest, evaluateWatches, updateDebug]);

  const handleStopped = useCallback(async (sessionId: string, body: { threadId?: number }) => {
    if (debugRef.current.session?.id !== sessionId || !body.threadId) return;
    threadId.current = body.threadId;
    latest.current.setStatus('Paused');
    try {
      const stack = await debugRequest<{ stackFrames: DebugFrame[] }>('stackTrace', {
        threadId: body.threadId,
        startFrame: 0,
        levels: 100,
      });
      updateDebug((current) => ({ ...current, callStack: stack.stackFrames, status: 'paused' }));
      if (stack.stackFrames[0]) await openFrame(stack.stackFrames[0]);
    } catch (reason) {
      latest.current.reportError(reason);
    }
  }, [debugRequest, openFrame, updateDebug]);

  useEffect(() => {
    if (!isDesktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen<DebugEvent>('msv://debug-event', (event) => {
      const { sessionId, kind, body } = event.payload;
      if (kind === 'output') {
        appendConsole(body.category ?? 'stderr', body.output ?? '');
        return;
      }
      if (kind === 'error') {
        latest.current.reportError(body.message ?? 'Debug adapter error');
        return;
      }
      if (kind === 'ended') {
        resetDebug();
        latest.current.log(`Debug session ended: ${body.reason ?? 'closed'}.`);
        return;
      }
      if (kind !== 'event' || debugRef.current.session?.id !== sessionId) return;
      const name = body.event;
      const eventBody = body.body ?? {};
      if (name === 'output') {
        appendConsole(eventBody.category ?? 'stdout', eventBody.output ?? '');
      } else if (name === 'stopped') {
        void handleStopped(sessionId, eventBody);
      } else if (name === 'continued') {
        updateDebug((current) => ({ ...current, status: 'running', currentFrame: null, variables: [] }));
        latest.current.setStatus('Running');
      } else if (name === 'exited') {
        appendConsole('exit', `Process exited with code ${eventBody.exitCode ?? 'unknown'}.\n`);
      } else if (name === 'terminated') {
        resetDebug();
        latest.current.log('Debuggee terminated.', 'success');
      }
    }).then((dispose) => {
      if (disposed) dispose();
      else unlisten = dispose;
    }).catch(latest.current.reportError);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [appendConsole, handleStopped, resetDebug, updateDebug]);

  const syncBreakpoints = useCallback(async (path: string, lines: number[]) => {
    const session = debugRef.current.session;
    if (!session) return;
    const root = latest.current.workspace?.root.replace(/[\\/]+$/, '');
    const absolutePath = root ? `${root}/${path.replace(/\\/g, '/')}` : path;
    const result = await debugApi.request<{ breakpoints?: { line: number; verified?: boolean }[] }>(
      session.id,
      'setBreakpoints',
      {
        source: { path: absolutePath },
        breakpoints: lines.map((line) => ({ line })),
        sourceModified: false,
      },
    );
    updateBreakpoints((current) => current.map((breakpoint) => {
      if (breakpoint.path !== path) return breakpoint;
      const verified = result.breakpoints?.find((item) => item.line === breakpoint.line)?.verified;
      return { ...breakpoint, verified };
    }));
  }, [updateBreakpoints]);

  const startDebug = useCallback(async () => {
    if (debugRef.current.session) return;
    updateDebug((current) => ({ ...current, status: 'starting' }));
    latest.current.setStatus('Starting debugger…');
    let session: DebugSession | null = null;
    try {
      session = await debugApi.start({
        projectPath: latest.current.startupProject || null,
        configuration: latest.current.configuration,
      });
      updateDebug((current) => ({
        ...initialDebug,
        session,
        status: 'running',
        console: current.console,
        watches: current.watches,
      }));
      latest.current.setStatus('Running');
      const groups = new Map<string, number[]>();
      for (const breakpoint of breakpointsRef.current) {
        groups.set(breakpoint.path, [...(groups.get(breakpoint.path) ?? []), breakpoint.line]);
      }
      for (const [path, lines] of groups) await syncBreakpoints(path, lines);
      await debugRequest('configurationDone', {});
      latest.current.log(`Started ${session.language} debugging: ${session.command}`, 'success');
    } catch (reason) {
      if (session) await debugApi.stop(session.id).catch(() => undefined);
      resetDebug();
      latest.current.reportError(reason);
    }
  }, [debugRequest, resetDebug, syncBreakpoints, updateDebug]);

  const stopDebug = useCallback(async () => {
    const session = debugRef.current.session;
    if (!session) return;
    latest.current.setStatus('Stopping debugger…');
    try {
      await debugRequest('disconnect', { terminateDebuggee: true });
    } catch {
    }
    await debugApi.stop(session.id).catch(latest.current.reportError);
    resetDebug();
    latest.current.log('Debug session stopped.');
  }, [debugRequest, resetDebug]);

  const toggleBreakpoint = useCallback(async (path: string, line: number) => {
    const existing = breakpointsRef.current.some((breakpoint) => breakpoint.path === path && breakpoint.line === line);
    const next = existing
      ? breakpointsRef.current.filter((breakpoint) => !(breakpoint.path === path && breakpoint.line === line))
      : [...breakpointsRef.current, { path, line }];
    updateBreakpoints(() => next);
    if (debugRef.current.session) {
      try {
        await syncBreakpoints(path, next.filter((breakpoint) => breakpoint.path === path).map((breakpoint) => breakpoint.line));
      } catch (reason) {
        latest.current.reportError(reason);
      }
    }
  }, [syncBreakpoints, updateBreakpoints]);

  const toggleActiveBreakpoint = useCallback(() => {
    const { activePath, cursorLine } = latest.current;
    if (activePath) void toggleBreakpoint(activePath, cursorLine);
  }, [toggleBreakpoint]);

  const getThreadId = useCallback(async () => {
    if (threadId.current) return threadId.current;
    const result = await debugRequest<{ threads: { id: number }[] }>('threads', {});
    const id = result.threads[0]?.id;
    if (!id) throw new Error('The debug adapter reported no threads.');
    threadId.current = id;
    return id;
  }, [debugRequest]);

  const debugAction = useCallback(async (action: DebugAction) => {
    if (!debugRef.current.session) return;
    try {
      const id = await getThreadId();
      await debugRequest(action, { threadId: id });
      if (action !== 'pause') {
        updateDebug((current) => ({ ...current, status: 'running', currentFrame: null, variables: [] }));
        latest.current.setStatus('Running');
      }
    } catch (reason) {
      latest.current.reportError(reason);
    }
  }, [debugRequest, getThreadId, updateDebug]);

  const addWatch = useCallback((expression: string) => {
    const trimmed = expression.trim();
    if (!trimmed) return;
    const watch = { id: ++watchId.current, expression: trimmed };
    updateDebug((current) => ({ ...current, watches: [...current.watches, watch] }));
    if (frameId.current) void evaluateWatches(frameId.current);
  }, [evaluateWatches, updateDebug]);

  const removeWatch = useCallback((id: number) => {
    updateDebug((current) => ({ ...current, watches: current.watches.filter((watch) => watch.id !== id) }));
  }, [updateDebug]);

  const evaluateConsole = useCallback(async (expression: string) => {
    const trimmed = expression.trim();
    if (!trimmed || !debugRef.current.session) return;
    appendConsole('input', `> ${trimmed}\n`);
    try {
      const result = await debugRequest<{ result?: string }>('evaluate', {
        expression: trimmed,
        frameId: frameId.current ?? undefined,
        context: 'repl',
      });
      appendConsole('result', `${result.result ?? ''}\n`);
    } catch (reason) {
      appendConsole('error', `${reason instanceof Error ? reason.message : String(reason)}\n`);
    }
  }, [appendConsole, debugRequest]);

  let currentLine: number | undefined;
  const frame = debug.currentFrame;
  if (frame?.source?.path && latest.current.activePath) {
    let path = frame.source.path.replace(/\\/g, '/');
    const root = latest.current.workspace?.root.replace(/\\/g, '/').replace(/\/$/, '');
    if (root && path.startsWith(`${root}/`)) path = path.slice(root.length + 1);
    if (path === latest.current.activePath) currentLine = frame.line;
  }

  return {
    debug,
    breakpoints,
    currentLine,
    startDebug,
    stopDebug,
    debugAction,
    toggleBreakpoint,
    toggleActiveBreakpoint,
    selectFrame: openFrame,
    addWatch,
    removeWatch,
    evaluateConsole,
  };
}

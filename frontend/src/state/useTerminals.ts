import { useCallback, useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { isDesktop, terminalApi } from '../services/desktop';
import type {
  OperationLog,
  TerminalController,
  TerminalEvent,
  TerminalShell,
  TerminalTab,
} from './types';

const MAX_OUTPUT_CHUNKS = 2000;
const MAX_PENDING_EVENTS = 2000;

interface TerminalDeps {
  workspaceRoot: string | undefined;
  defaultShell: TerminalShell;
  reportError: (reason: unknown) => void;
  log: (message: string, kind?: OperationLog['kind']) => void;
}

export function useTerminals(deps: TerminalDeps): TerminalController {
  const [terminals, setTerminals] = useState<TerminalTab[]>([]);
  const [activeTerminalId, setActiveTerminalId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const terminalsRef = useRef<TerminalTab[]>([]);
  const activeTerminalRef = useRef<string | null>(null);
  const pendingEvents = useRef(new Map<string, TerminalEvent[]>());
  const operationQueues = useRef(new Map<string, Promise<void>>());
  const outputId = useRef(0);
  const latest = useRef(deps);
  terminalsRef.current = terminals;
  activeTerminalRef.current = activeTerminalId;
  latest.current = deps;

  const updateTerminals = useCallback((updater: (current: TerminalTab[]) => TerminalTab[]) => {
    const next = updater(terminalsRef.current);
    terminalsRef.current = next;
    setTerminals(next);
  }, []);

  const updateActive = useCallback((id: string | null) => {
    activeTerminalRef.current = id;
    setActiveTerminalId(id);
  }, []);

  const applyEvent = useCallback((event: TerminalEvent) => {
    if (event.kind === 'error') {
      latest.current.reportError(event.message ?? 'Terminal error');
    }
    updateTerminals((current) => current.map((tab) => {
      if (tab.session.id !== event.sessionId) return tab;
      if (event.kind === 'output') {
        if (!event.data) return tab;
        return {
          ...tab,
          output: [
            ...tab.output.slice(-(MAX_OUTPUT_CHUNKS - 1)),
            { id: ++outputId.current, data: event.data },
          ],
        };
      }
      if (event.kind === 'exit') {
        return {
          ...tab,
          status: 'exited',
          exitCode: event.exitCode ?? null,
          signal: event.signal ?? null,
        };
      }
      return { ...tab, error: event.message ?? 'Terminal error' };
    }));
  }, [updateTerminals]);

  const handleEvent = useCallback((event: TerminalEvent) => {
    if (terminalsRef.current.some((tab) => tab.session.id === event.sessionId)) {
      applyEvent(event);
      return;
    }
    const pending = pendingEvents.current.get(event.sessionId) ?? [];
    if (pending.length < MAX_PENDING_EVENTS) pending.push(event);
    pendingEvents.current.set(event.sessionId, pending);
  }, [applyEvent]);

  useEffect(() => {
    if (!isDesktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen<TerminalEvent>('msv://terminal-event', (event) => handleEvent(event.payload))
      .then((dispose) => {
        if (disposed) dispose();
        else unlisten = dispose;
      })
      .catch(latest.current.reportError);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [handleEvent]);

  const createTerminal = useCallback(async (shell?: TerminalShell): Promise<string | null> => {
    if (!latest.current.workspaceRoot) {
      latest.current.reportError('Open a folder, project, or solution before opening a terminal.');
      return null;
    }
    try {
      const session = await terminalApi.start({
        shell: shell ?? latest.current.defaultShell,
        rows: 24,
        cols: 100,
      });
      const pending = pendingEvents.current.get(session.id) ?? [];
      pendingEvents.current.delete(session.id);
      updateTerminals((current) => [...current.filter((tab) => tab.session.id !== session.id), {
        session,
        status: 'running',
        output: [],
        exitCode: null,
        signal: null,
      }]);
      updateActive(session.id);
      setFocusRequest((request) => request + 1);
      pending.forEach(applyEvent);
      latest.current.log(`Started ${session.shell} terminal (PID ${session.pid}) in ${session.cwd}.`, 'success');
      return session.id;
    } catch (reason) {
      latest.current.reportError(reason);
      return null;
    }
  }, [applyEvent, updateActive, updateTerminals]);

  const selectTerminal = useCallback((id: string) => {
    if (!terminalsRef.current.some((tab) => tab.session.id === id)) return;
    updateActive(id);
    setFocusRequest((request) => request + 1);
  }, [updateActive]);

  const focusActive = useCallback(() => {
    if (activeTerminalRef.current) setFocusRequest((request) => request + 1);
  }, []);

  const enqueue = useCallback((id: string, operation: () => Promise<void>): Promise<void> => {
    const previous = operationQueues.current.get(id) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(operation).catch((reason) => {
      if (terminalsRef.current.some((tab) => tab.session.id === id)) {
        latest.current.reportError(reason);
      }
    });
    operationQueues.current.set(id, next);
    void next.finally(() => {
      if (operationQueues.current.get(id) === next) operationQueues.current.delete(id);
    });
    return next;
  }, []);

  const writeTerminal = useCallback((id: string, data: string): Promise<void> => {
    if (!data) return Promise.resolve();
    return enqueue(id, async () => {
      const tab = terminalsRef.current.find((item) => item.session.id === id);
      if (tab?.status !== 'running') return;
      await terminalApi.write(id, data);
    });
  }, [enqueue]);

  const resizeTerminal = useCallback((id: string, cols: number, rows: number): Promise<void> => {
    return enqueue(id, async () => {
      const tab = terminalsRef.current.find((item) => item.session.id === id);
      if (tab?.status !== 'running') return;
      if (tab.session.cols === cols && tab.session.rows === rows) return;
      await terminalApi.resize(id, cols, rows);
      updateTerminals((current) => current.map((item) => item.session.id === id ? {
        ...item,
        session: { ...item.session, cols, rows },
      } : item));
    });
  }, [enqueue, updateTerminals]);

  const removeTab = useCallback((id: string) => {
    const current = terminalsRef.current;
    const index = current.findIndex((tab) => tab.session.id === id);
    if (index < 0) return;
    const next = current.filter((tab) => tab.session.id !== id);
    updateTerminals(() => next);
    if (activeTerminalRef.current === id) {
      updateActive(next[Math.min(index, next.length - 1)]?.session.id ?? null);
    }
  }, [updateActive, updateTerminals]);

  const closeTerminal = useCallback(async (id: string): Promise<boolean> => {
    const tab = terminalsRef.current.find((item) => item.session.id === id);
    if (!tab) return false;
    if (tab.status === 'running') {
      try {
        await terminalApi.close(id);
      } catch (reason) {
        const current = terminalsRef.current.find((item) => item.session.id === id);
        if (current?.status !== 'exited') {
          latest.current.reportError(reason);
          return false;
        }
      }
    }
    removeTab(id);
    operationQueues.current.delete(id);
    latest.current.log(`Closed ${tab.session.shell} terminal (PID ${tab.session.pid}).`);
    return true;
  }, [removeTab]);

  const restartTerminal = useCallback(async (id: string): Promise<boolean> => {
    const tab = terminalsRef.current.find((item) => item.session.id === id);
    if (!tab) return false;
    if (!await closeTerminal(id)) return false;
    return await createTerminal(tab.session.shell) !== null;
  }, [closeTerminal, createTerminal]);

  return {
    terminals,
    activeTerminalId,
    focusRequest,
    selectTerminal,
    focusActive,
    createTerminal,
    closeTerminal,
    restartTerminal,
    writeTerminal,
    resizeTerminal,
  };
}

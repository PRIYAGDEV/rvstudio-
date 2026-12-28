import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { TerminalPanel } from '../terminal/TerminalPanel';
import type {
  BottomPanelTab,
  DebugFrame,
  DebugUIState,
  Diagnostic,
  OperationLog,
  TerminalController,
  TerminalShell,
  Theme,
} from '../state/types';

const tabs: { id: BottomPanelTab; label: string; unavailable?: boolean }[] = [
  { id: 'errors', label: 'Error List' },
  { id: 'output', label: 'Output' },
  { id: 'locals', label: 'Locals' },
  { id: 'callstack', label: 'Call Stack' },
  { id: 'watch', label: 'Watch 1' },
  { id: 'debug', label: 'Debug Console' },
  { id: 'terminal', label: 'Terminal' },
  { id: 'package', label: 'Package Manager Console', unavailable: true },
  { id: 'find', label: 'Find Results', unavailable: true },
  { id: 'git', label: 'Git Changes', unavailable: true },
];

interface BottomPanelProps {
  logs: OperationLog[];
  diagnostics: Diagnostic[];
  building: boolean;
  debug: DebugUIState;
  activeTab: BottomPanelTab;
  onActiveTabChange: (tab: BottomPanelTab) => void;
  terminal: TerminalController;
  terminalShell: TerminalShell;
  onTerminalShellChange: (shell: TerminalShell) => void;
  fontFamily: string;
  fontSize: number;
  theme: Theme;
  onDiagnostic: (diagnostic: Diagnostic) => void;
  onCancelBuild: () => void;
  onSelectFrame: (frame: DebugFrame) => void;
  onAddWatch: (expression: string) => void;
  onRemoveWatch: (id: number) => void;
  onEvaluateConsole: (expression: string) => Promise<void>;
  onClose: () => void;
  onResizeStart: (event: React.PointerEvent<HTMLDivElement>) => void;
}

export function BottomPanel(props: BottomPanelProps) {
  const activeTab = props.activeTab;
  const [watchInput, setWatchInput] = useState('');
  const [consoleInput, setConsoleInput] = useState('');
  const outputRef = useRef<HTMLDivElement>(null);
  const consoleRef = useRef<HTMLDivElement>(null);
  const active = tabs.find((tab) => tab.id === activeTab)!;
  useEffect(() => {
    if (activeTab === 'output' && outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
    if (activeTab === 'debug' && consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [props.logs, props.debug.console, activeTab]);

  const submitWatch = (event: FormEvent) => {
    event.preventDefault();
    if (!watchInput.trim()) return;
    props.onAddWatch(watchInput);
    setWatchInput('');
  };

  const submitConsole = async (event: FormEvent) => {
    event.preventDefault();
    if (!consoleInput.trim() || !props.debug.session) return;
    const expression = consoleInput;
    setConsoleInput('');
    await props.onEvaluateConsole(expression);
  };

  return (
    <section className="bottom-panel" aria-label="Bottom tool windows">
      <div className="panel-resize-horizontal" onPointerDown={props.onResizeStart} role="separator" aria-orientation="horizontal" />
      <div className="bottom-tab-strip">
        <div className="bottom-tabs" role="tablist">
          {tabs.map((tab) => (
            <button
              role="tab"
              aria-selected={activeTab === tab.id}
              className={activeTab === tab.id ? 'bottom-tab active' : 'bottom-tab'}
              key={tab.id}
              onClick={() => props.onActiveTabChange(tab.id)}
              title={tab.unavailable ? `${tab.label} — Not implemented` : tab.label}
            >
              {tab.label}
              {tab.id === 'errors' && props.diagnostics.length > 0 && <span className="diagnostic-count">{props.diagnostics.length}</span>}
              {tab.unavailable && <span className="tab-status-dot" />}
            </button>
          ))}
        </div>
        {props.building && <button className="build-cancel" onClick={props.onCancelBuild}>Cancel Build</button>}
        <button className="panel-close" aria-label="Close bottom panel" onClick={props.onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="bottom-content">
        {activeTab === 'output' && (
          <div ref={outputRef} className="output-log" role="log">
            {props.logs.length === 0 && <div className="panel-empty">IDE and build output will appear here.</div>}
            {props.logs.map((log) => (
              <div className={`output-line ${log.kind}`} key={log.id}>
                <span>{log.time}</span>
                <span>{log.message}</span>
              </div>
            ))}
          </div>
        )}
        {activeTab === 'errors' && (
          props.diagnostics.length === 0 ? (
            <div className="panel-empty">
              <Icon name="info" size={18} />
              <span>No build diagnostics. Language servers are not connected; LSP diagnostics are not implemented yet.</span>
            </div>
          ) : (
            <div className="diagnostic-list" role="table" aria-label="Build diagnostics">
              {props.diagnostics.map((diagnostic, index) => (
                <button
                  className="diagnostic-row"
                  role="row"
                  key={`${diagnostic.path}-${diagnostic.line}-${diagnostic.column}-${index}`}
                  onClick={() => props.onDiagnostic(diagnostic)}
                  title="Open diagnostic location"
                >
                  <span className={diagnostic.severity === 'warning' ? 'diagnostic-warning' : 'diagnostic-error'}>{diagnostic.severity}</span>
                  <span>{diagnostic.path}</span>
                  <span>{diagnostic.line}:{diagnostic.column}</span>
                  <span>{diagnostic.message}</span>
                </button>
              ))}
            </div>
          )
        )}
        {activeTab === 'locals' && (
          props.debug.variables.length === 0 ? (
            <div className="panel-empty">No variables. Start debugging and pause at a breakpoint to inspect locals.</div>
          ) : (
            <div className="debug-table" role="table" aria-label="Local variables">
              <div className="debug-table-header" role="row"><span>Scope</span><span>Name</span><span>Value</span><span>Type</span></div>
              {props.debug.variables.map((variable, index) => (
                <div className="debug-table-row" role="row" key={`${variable.scope}-${variable.name}-${index}`}>
                  <span>{variable.scope}</span><span>{variable.name}</span><span className="debug-value">{variable.value}</span><span>{variable.type}</span>
                </div>
              ))}
            </div>
          )
        )}
        {activeTab === 'callstack' && (
          props.debug.callStack.length === 0 ? (
            <div className="panel-empty">No call stack. The stack appears when the debuggee is paused.</div>
          ) : (
            <div className="debug-frames">
              {props.debug.callStack.map((frame) => (
                <button
                  className={props.debug.currentFrame?.id === frame.id ? 'debug-frame active' : 'debug-frame'}
                  key={frame.id}
                  onClick={() => props.onSelectFrame(frame)}
                >
                  <span>{frame.name}</span>
                  <span>{frame.source?.path ?? 'Unknown source'}:{frame.line}:{frame.column}</span>
                </button>
              ))}
            </div>
          )
        )}
        {activeTab === 'watch' && (
          <div className="debug-watch">
            <form className="debug-input-form" onSubmit={submitWatch}>
              <input value={watchInput} placeholder="Expression to watch" aria-label="Watch expression" onChange={(event) => setWatchInput(event.target.value)} />
              <button type="submit">Add Watch</button>
            </form>
            {props.debug.watches.length === 0 && <div className="panel-empty compact">No watch expressions.</div>}
            {props.debug.watches.map((watch) => (
              <div className="debug-watch-row" key={watch.id}>
                <span>{watch.expression}</span>
                <span className={watch.error ? 'debug-value error' : 'debug-value'}>{watch.error ?? watch.value ?? 'Not evaluated'}</span>
                <button aria-label={`Remove watch ${watch.expression}`} onClick={() => props.onRemoveWatch(watch.id)}>×</button>
              </div>
            ))}
          </div>
        )}
        {activeTab === 'debug' && (
          <div className="debug-console">
            <div ref={consoleRef} className="debug-console-output" role="log">
              {props.debug.console.length === 0 && <div className="panel-empty compact">Debug adapter and debuggee output will appear here.</div>}
              {props.debug.console.map((entry) => <pre className={`debug-console-line ${entry.category}`} key={entry.id}>{entry.output}</pre>)}
            </div>
            <form className="debug-input-form" onSubmit={submitConsole}>
              <span>&gt;</span>
              <input
                value={consoleInput}
                disabled={!props.debug.session}
                placeholder={props.debug.session ? 'Evaluate expression in debug console' : 'Start debugging to evaluate expressions'}
                aria-label="Debug console expression"
                onChange={(event) => setConsoleInput(event.target.value)}
              />
              <button type="submit" disabled={!props.debug.session}>Evaluate</button>
            </form>
          </div>
        )}
        {activeTab === 'terminal' && (
          <TerminalPanel
            controller={props.terminal}
            defaultShell={props.terminalShell}
            onDefaultShellChange={props.onTerminalShellChange}
            fontFamily={props.fontFamily}
            fontSize={props.fontSize}
            theme={props.theme}
          />
        )}
        {active.unavailable && activeTab !== 'errors' && activeTab !== 'output' && (
          <div className="panel-empty">
            <Icon name="warning" size={18} />
            <span>{active.label} is not implemented yet. No simulated output is shown.</span>
          </div>
        )}
      </div>
    </section>
  );
}

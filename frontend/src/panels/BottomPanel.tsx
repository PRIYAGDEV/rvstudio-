import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import type { Diagnostic, OperationLog } from '../state/types';

type PanelTab = 'errors' | 'output' | 'terminal' | 'package' | 'debug' | 'find' | 'git';

const tabs: { id: PanelTab; label: string; unavailable?: boolean }[] = [
  { id: 'errors', label: 'Error List' },
  { id: 'output', label: 'Output' },
  { id: 'terminal', label: 'Terminal', unavailable: true },
  { id: 'package', label: 'Package Manager Console', unavailable: true },
  { id: 'debug', label: 'Debug Console', unavailable: true },
  { id: 'find', label: 'Find Results', unavailable: true },
  { id: 'git', label: 'Git Changes', unavailable: true },
];

interface BottomPanelProps {
  logs: OperationLog[];
  diagnostics: Diagnostic[];
  building: boolean;
  onDiagnostic: (diagnostic: Diagnostic) => void;
  onCancelBuild: () => void;
  onClose: () => void;
  onResizeStart: (event: React.PointerEvent<HTMLDivElement>) => void;
}

export function BottomPanel(props: BottomPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('output');
  const outputRef = useRef<HTMLDivElement>(null);
  const active = tabs.find((tab) => tab.id === activeTab)!;
  useEffect(() => {
    if (activeTab === 'output' && outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [props.logs, activeTab]);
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
              onClick={() => setActiveTab(tab.id)}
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

import { useState } from 'react';
import { Icon } from '../components/Icon';
import type { OperationLog } from '../state/types';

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
  onClose: () => void;
  onResizeStart: (event: React.PointerEvent<HTMLDivElement>) => void;
}

export function BottomPanel({ logs, onClose, onResizeStart }: BottomPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('output');
  const active = tabs.find((tab) => tab.id === activeTab)!;
  return (
    <section className="bottom-panel" aria-label="Bottom tool windows">
      <div className="panel-resize-horizontal" onPointerDown={onResizeStart} role="separator" aria-orientation="horizontal" />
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
              {tab.unavailable && <span className="tab-status-dot" />}
            </button>
          ))}
        </div>
        <button className="panel-close" aria-label="Close bottom panel" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="bottom-content">
        {activeTab === 'output' && (
          <div className="output-log" role="log">
            {logs.length === 0 && <div className="panel-empty">IDE operation output will appear here.</div>}
            {logs.map((log) => (
              <div className={`output-line ${log.kind}`} key={log.id}>
                <span>{log.time}</span>
                <span>{log.message}</span>
              </div>
            ))}
          </div>
        )}
        {activeTab === 'errors' && (
          <div className="panel-empty">
            <Icon name="info" size={18} />
            <span>Language servers are not connected. Diagnostics are not implemented yet.</span>
          </div>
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

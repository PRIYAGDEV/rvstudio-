import { Icon } from '../components/Icon';
import type { TerminalController, TerminalShell, Theme } from '../state/types';
import { TerminalView } from './TerminalView';

interface TerminalPanelProps {
  controller: TerminalController;
  defaultShell: TerminalShell;
  onDefaultShellChange: (shell: TerminalShell) => void;
  fontFamily: string;
  fontSize: number;
  theme: Theme;
}

const shells: TerminalShell[] = ['PowerShell', 'Command Prompt', 'Bash'];

export function TerminalPanel(props: TerminalPanelProps) {
  const { controller } = props;
  const active = controller.terminals.find((tab) => tab.session.id === controller.activeTerminalId)
    ?? controller.terminals[0];
  const create = () => void controller.createTerminal(props.defaultShell);

  return (
    <div className="terminal-panel">
      <div className="terminal-toolbar">
        <div className="terminal-tabs" role="tablist" aria-label="Terminal sessions">
          {controller.terminals.map((tab, index) => {
            const selected = active?.session.id === tab.session.id;
            const label = `${tab.session.shell} ${index + 1}`;
            return (
              <div className={selected ? 'terminal-tab active' : 'terminal-tab'} key={tab.session.id}>
                <button
                  className="terminal-tab-select"
                  role="tab"
                  aria-selected={selected}
                  title={`${tab.session.shell} — PID ${tab.session.pid} — ${tab.session.cwd}`}
                  onClick={() => controller.selectTerminal(tab.session.id)}
                >
                  <span className={`terminal-status-dot ${tab.status}`} />
                  <span>{label}</span>
                  {tab.status === 'exited' && <small>Exited</small>}
                </button>
                <button
                  className="terminal-tab-close"
                  aria-label={`Close ${label}`}
                  title={`Close ${label}`}
                  onClick={() => void controller.closeTerminal(tab.session.id)}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
        <div className="terminal-toolbar-actions">
          <select
            aria-label="New terminal shell"
            title="Shell for new terminals"
            value={props.defaultShell}
            onChange={(event) => props.onDefaultShellChange(event.target.value as TerminalShell)}
          >
            {shells.map((shell) => <option key={shell}>{shell}</option>)}
          </select>
          <button aria-label="New terminal" title="New Terminal" onClick={create}>+</button>
          <button
            aria-label="Restart terminal"
            title="Restart Terminal"
            disabled={!active}
            onClick={() => active && void controller.restartTerminal(active.session.id)}
          >
            <Icon name="redo" size={14} />
          </button>
          <button
            aria-label="Close terminal"
            title="Close Terminal"
            disabled={!active}
            onClick={() => active && void controller.closeTerminal(active.session.id)}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      </div>
      <div className="terminal-content">
        {active ? (
          <TerminalView
            key={active.session.id}
            tab={active}
            fontFamily={props.fontFamily}
            fontSize={props.fontSize}
            theme={props.theme}
            focusRequest={controller.focusRequest}
            onWrite={controller.writeTerminal}
            onResize={controller.resizeTerminal}
          />
        ) : (
          <div className="panel-empty terminal-empty">
            <span>No terminals open. Start a real shell in the current workspace.</span>
            <button className="dialog-button primary" onClick={create}>New Terminal</button>
          </div>
        )}
      </div>
    </div>
  );
}

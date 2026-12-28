import { Icon, MsvIcon } from '../components/Icon';
import { isDesktop } from '../services/desktop';
import type { Workspace } from '../state/types';

interface StartPageProps {
  workspace: Workspace | null;
  onNewProject: () => void;
  onOpenSolution: () => void;
  onOpenFolder: () => void;
}

export function StartPage(props: StartPageProps) {
  const disabled = !isDesktop;
  return (
    <section className="start-page">
      <div className="start-page-header">
        <MsvIcon size={44} />
        <div>
          <h1>My Visual Studio</h1>
          <p>Build, edit, and manage native projects.</p>
        </div>
      </div>
      {!isDesktop && (
        <div className="backend-warning" role="status">
          <Icon name="warning" size={18} />
          <span>The native backend is unavailable in this browser preview. Start the app with <code>npm run tauri dev</code>.</span>
        </div>
      )}
      <div className="start-page-grid">
        <div className="start-section">
          <h2>Get started</h2>
          <button disabled={disabled} onClick={props.onNewProject}>
            <Icon name="new-file" size={18} />
            <span><strong>Create a new project</strong><small>Start from a real project template</small></span>
          </button>
          <button disabled={disabled} onClick={props.onOpenSolution}>
            <Icon name="open" size={18} />
            <span><strong>Open a project or solution</strong><small>Open a Visual Studio .sln file</small></span>
          </button>
          <button disabled={disabled} onClick={props.onOpenFolder}>
            <Icon name="folder-open" size={18} />
            <span><strong>Open a local folder</strong><small>Browse and edit files in any folder</small></span>
          </button>
        </div>
        <div className="start-section current-workspace">
          <h2>Current workspace</h2>
          {props.workspace ? (
            <div className="workspace-card">
              <Icon name={props.workspace.kind === 'solution' ? 'solution' : 'folder'} size={28} />
              <strong>{props.workspace.name}</strong>
              <span>{props.workspace.kind}</span>
              <code>{props.workspace.root}</code>
            </div>
          ) : (
            <p className="start-muted">No workspace is open. Folders and solutions are opened separately.</p>
          )}
          <div className="start-status-note">
            <Icon name="info" size={15} />
            <span>Build, run, DAP debugging, and integrated terminals use real processes and adapters. Git and LSP features are not implemented yet and are marked accordingly.</span>
          </div>
        </div>
      </div>
    </section>
  );
}

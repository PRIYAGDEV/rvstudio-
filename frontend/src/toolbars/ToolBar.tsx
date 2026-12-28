import type { FormEvent } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { isDesktop } from '../services/desktop';

interface ToolBarProps {
  hasWorkspace: boolean;
  hasDocument: boolean;
  hasDirty: boolean;
  searchQuery: string;
  onSearchQuery: (query: string) => void;
  onSearch: (query: string) => void;
  onNewProject: () => void;
  onOpenSolution: () => void;
  onSave: () => void;
  onSaveAll: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

interface ToolButtonProps {
  icon: IconName;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  unavailable?: boolean;
}

function ToolButton({ icon, label, onClick, disabled, unavailable }: ToolButtonProps) {
  return (
    <button
      className="tool-button"
      aria-label={label}
      disabled={disabled || unavailable || !isDesktop}
      title={unavailable ? `${label} — Not implemented` : !isDesktop ? 'Available in the desktop app' : label}
      onClick={onClick}
    >
      <Icon name={icon} size={17} />
      {unavailable && <span className="tool-unavailable-dot" />}
    </button>
  );
}

export function ToolBar(props: ToolBarProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (props.searchQuery.trim()) props.onSearch(props.searchQuery.trim());
  };
  return (
    <div className="tool-bar" role="toolbar" aria-label="IDE toolbar">
      <ToolButton icon="new-file" label="New Project" onClick={props.onNewProject} />
      <ToolButton icon="open" label="Open Project/Solution" onClick={props.onOpenSolution} />
      <span className="tool-separator" />
      <ToolButton icon="save" label="Save" onClick={props.onSave} disabled={!props.hasDocument} />
      <ToolButton icon="save-all" label="Save All" onClick={props.onSaveAll} disabled={!props.hasDirty} />
      <ToolButton icon="undo" label="Undo" onClick={props.onUndo} disabled={!props.hasDocument} />
      <ToolButton icon="redo" label="Redo" onClick={props.onRedo} disabled={!props.hasDocument} />
      <span className="tool-separator" />
      <select aria-label="Build configuration" disabled title="Build configurations — Not implemented">
        <option>Debug</option>
      </select>
      <select aria-label="Build platform" disabled title="Build platforms — Not implemented">
        <option>Any CPU</option>
      </select>
      <select aria-label="Startup project" disabled title="Startup project selection — Not implemented">
        <option>Startup Project</option>
      </select>
      <span className="tool-separator" />
      <ToolButton icon="build" label="Build Solution" unavailable />
      <ToolButton icon="refresh" label="Rebuild Solution" unavailable />
      <ToolButton icon="trash" label="Clean Solution" unavailable />
      <ToolButton icon="debug" label="Start Debugging" unavailable />
      <ToolButton icon="run" label="Start Without Debugging" unavailable />
      <form className="tool-search" onSubmit={submit}>
        <Icon name="search" size={14} />
        <input
          value={props.searchQuery}
          disabled={!props.hasWorkspace || !isDesktop}
          placeholder="Search files"
          aria-label="Search files in workspace"
          onChange={(event) => props.onSearchQuery(event.target.value)}
        />
      </form>
    </div>
  );
}

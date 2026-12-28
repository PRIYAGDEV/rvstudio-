import type { FormEvent } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { isDesktop } from '../services/desktop';
import { parentPath, type BuildKind, type DebugAction, type SolutionProject } from '../state/types';

interface ToolBarProps {
  hasWorkspace: boolean;
  hasDocument: boolean;
  hasDirty: boolean;
  building: boolean;
  debugging: boolean;
  debugPaused: boolean;
  configuration: string;
  startupProject: string;
  startupProjects: SolutionProject[];
  searchQuery: string;
  onSearchQuery: (query: string) => void;
  onSearch: (query: string) => void;
  onNewProject: () => void;
  onOpenSolution: () => void;
  onSave: () => void;
  onSaveAll: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onConfiguration: (configuration: string) => void;
  onStartupProject: (path: string) => void;
  onBuild: (kind: BuildKind) => void;
  onCancelBuild: () => void;
  onStartDebug: () => void;
  onStopDebug: () => void;
  onDebugAction: (action: DebugAction) => void;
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
      {unavailable && <span className="tool-unavailable-dot">N/I</span>}
    </button>
  );
}

export function ToolBar(props: ToolBarProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (props.searchQuery.trim()) props.onSearch(props.searchQuery.trim());
  };
  const buildDisabled = !props.hasWorkspace || props.building;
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
      <select
        aria-label="Build configuration"
        value={props.configuration}
        disabled={!props.hasWorkspace || props.building}
        title="Build configuration"
        onChange={(event) => props.onConfiguration(event.target.value)}
      >
        <option>Debug</option>
        <option>Release</option>
      </select>
      <select aria-label="Build platform" disabled title="Build platforms — Not implemented">
        <option>Any CPU</option>
      </select>
      <select
        aria-label="Startup project"
        value={props.startupProject}
        disabled={!props.hasWorkspace || props.building}
        title="Startup project"
        onChange={(event) => props.onStartupProject(event.target.value)}
      >
        <option value="">Current Folder</option>
        {props.startupProjects.map((project) => {
          const path = parentPath(project.path);
          return <option value={path} key={project.projectGuid}>{project.name}</option>;
        })}
      </select>
      <span className="tool-separator" />
      <ToolButton icon="build" label="Build Solution" onClick={() => props.onBuild('build')} disabled={buildDisabled} />
      <ToolButton icon="refresh" label="Rebuild Solution" onClick={() => props.onBuild('rebuild')} disabled={buildDisabled} />
      <ToolButton icon="trash" label="Clean Solution" onClick={() => props.onBuild('clean')} disabled={buildDisabled} />
      <ToolButton icon="close" label="Cancel Build" onClick={props.onCancelBuild} disabled={!props.building} />
      <ToolButton icon="debug" label="Start Debugging" onClick={props.onStartDebug} disabled={buildDisabled || props.debugging} />
      <ToolButton icon="run" label="Start Without Debugging" onClick={() => props.onBuild('run')} disabled={buildDisabled || props.debugging} />
      {props.debugging && (
        <>
          <span className="tool-separator" />
          <ToolButton icon="close" label="Stop Debugging" onClick={props.onStopDebug} />
          <ToolButton icon="run" label="Continue" onClick={() => props.onDebugAction('continue')} disabled={!props.debugPaused} />
          <ToolButton icon="redo" label="Step Over" onClick={() => props.onDebugAction('next')} disabled={!props.debugPaused} />
          <ToolButton icon="chevron-down" label="Step Into" onClick={() => props.onDebugAction('stepIn')} disabled={!props.debugPaused} />
          <ToolButton icon="chevron-right" label="Step Out" onClick={() => props.onDebugAction('stepOut')} disabled={!props.debugPaused} />
          <ToolButton icon="pause" label="Pause" onClick={() => props.onDebugAction('pause')} disabled={props.debugPaused} />
        </>
      )}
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

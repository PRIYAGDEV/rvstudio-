import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { Icon } from '../components/Icon';
import { errorMessage, workspaceApi } from '../services/desktop';
import {
  fileName,
  parentPath,
  type FileEntry,
  type Solution,
  type Workspace,
} from '../state/types';

interface ContextMenuState {
  entry: FileEntry;
  x: number;
  y: number;
}

interface ExplorerShared {
  refreshKey: number;
  collapseKey: number;
  onOpenFile: (path: string) => void;
  onContextMenu: (entry: FileEntry, event: MouseEvent) => void;
}

interface SolutionExplorerProps extends Omit<ExplorerShared, 'onContextMenu'> {
  workspace: Workspace | null;
  solution: Solution | null;
  searchQuery: string;
  searchResults: FileEntry[] | null;
  onSearchQuery: (query: string) => void;
  onSearch: (query: string) => void;
  onClearSearch: () => void;
  onRefresh: () => void;
  onCollapse: () => void;
  onNewFile: (parent: string) => void;
  onNewFolder: (parent: string) => void;
  onRename: (entry: FileEntry) => void;
  onDelete: (entry: FileEntry) => void;
}

function TreeNode({ entry, depth, shared }: { entry: FileEntry; depth: number; shared: ExplorerShared }) {
  const [expanded, setExpanded] = useState(depth === 0);
  const [children, setChildren] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (shared.collapseKey > 0) setExpanded(false);
  }, [shared.collapseKey]);

  useEffect(() => {
    if (entry.kind !== 'directory' || !expanded) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    workspaceApi
      .list(entry.path)
      .then((entries) => {
        if (!cancelled) setChildren(entries);
      })
      .catch((reason) => {
        if (!cancelled) setError(errorMessage(reason));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entry.kind, entry.path, expanded, shared.refreshKey]);

  const activate = () => {
    if (entry.kind === 'directory') setExpanded((value) => !value);
    else shared.onOpenFile(entry.path);
  };

  return (
    <div className="tree-node">
      <div
        className="tree-row"
        style={{ paddingLeft: `${6 + depth * 14}px` }}
        onClick={activate}
        onContextMenu={(event) => shared.onContextMenu(entry, event)}
        role="treeitem"
        aria-expanded={entry.kind === 'directory' ? expanded : undefined}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') activate();
        }}
      >
        <span className="tree-chevron">
          {entry.kind === 'directory' && (
            <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={12} />
          )}
        </span>
        <Icon
          name={entry.kind === 'directory' ? (expanded ? 'folder-open' : 'folder') : 'file'}
          size={15}
          className={entry.kind === 'directory' ? 'tree-folder-icon' : 'tree-file-icon'}
        />
        <span className="tree-label" title={entry.path}>{entry.name}</span>
      </div>
      {error && <div className="tree-error" style={{ paddingLeft: `${28 + depth * 14}px` }}>{error}</div>}
      {loading && <div className="tree-loading" style={{ paddingLeft: `${28 + depth * 14}px` }}>Loading…</div>}
      {expanded && !loading && children.map((child) => (
        <TreeNode entry={child} depth={depth + 1} shared={shared} key={child.path} />
      ))}
    </div>
  );
}

export function SolutionExplorer(props: SolutionExplorerProps) {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const shared = useMemo<ExplorerShared>(() => ({
    refreshKey: props.refreshKey,
    collapseKey: props.collapseKey,
    onOpenFile: props.onOpenFile,
    onContextMenu: (entry, event) => {
      event.preventDefault();
      event.stopPropagation();
      setContextMenu({ entry, x: event.clientX, y: event.clientY });
    },
  }), [props.refreshKey, props.collapseKey, props.onOpenFile]);

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setContextMenu(null);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const rootEntry: FileEntry | null = props.workspace ? {
    name: props.workspace.name,
    path: '',
    kind: 'directory',
    extension: null,
  } : null;

  const projectEntry = (path: string, name: string): FileEntry => ({
    name,
    path: parentPath(path),
    kind: 'directory',
    extension: null,
  });

  const selectedDirectory = contextMenu
    ? contextMenu.entry.kind === 'directory'
      ? contextMenu.entry.path
      : parentPath(contextMenu.entry.path)
    : '';

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    if (props.searchQuery.trim()) props.onSearch(props.searchQuery.trim());
  };

  const contextAction = (action: () => void) => {
    action();
    setContextMenu(null);
  };

  return (
    <aside className="solution-explorer" aria-label="Solution Explorer">
      <div className="panel-titlebar">
        <span>Solution Explorer</span>
        <div className="panel-title-actions">
          <button aria-label="Refresh Solution Explorer" title="Refresh" onClick={props.onRefresh} disabled={!props.workspace}>
            <Icon name="refresh" size={14} />
          </button>
          <button aria-label="Collapse all" title="Collapse All" onClick={props.onCollapse} disabled={!props.workspace}>
            <Icon name="chevron-down" size={14} />
          </button>
        </div>
      </div>
      <form className="explorer-search" onSubmit={submitSearch}>
        <Icon name="search" size={13} />
        <input
          value={props.searchQuery}
          placeholder="Search within solution"
          aria-label="Search within solution"
          disabled={!props.workspace}
          onChange={(event) => props.onSearchQuery(event.target.value)}
        />
      </form>
      <div className="explorer-toolbar">
        <button
          title="New File"
          aria-label="New File"
          disabled={!props.workspace}
          onClick={() => props.onNewFile('')}
        >
          <Icon name="new-file" size={14} />
        </button>
        <button
          title="New Folder"
          aria-label="New Folder"
          disabled={!props.workspace}
          onClick={() => props.onNewFolder('')}
        >
          <Icon name="folder" size={14} />
        </button>
        <span className="toolbar-spring" />
        <button title="Collapse All" aria-label="Collapse All" disabled={!props.workspace} onClick={props.onCollapse}>
          <Icon name="chevron-right" size={14} />
        </button>
      </div>
      <div className="explorer-tree" role="tree">
        {!props.workspace && <div className="panel-empty compact">Open a folder, project, or solution to begin.</div>}
        {props.searchResults && (
          <div className="search-results">
            <div className="search-results-header">
              <span>Search Results</span>
              <button onClick={props.onClearSearch}>Clear</button>
            </div>
            {props.searchResults.length === 0 && <div className="panel-empty compact">No files found.</div>}
            {props.searchResults.map((entry) => (
              <button className="search-result" key={entry.path} onClick={() => props.onOpenFile(entry.path)} title={entry.path}>
                <Icon name="file" size={14} />
                <span>{entry.path}</span>
              </button>
            ))}
          </div>
        )}
        {!props.searchResults && props.workspace?.kind === 'solution' && props.solution && (
          <>
            <div className="solution-name-row">
              <Icon name="chevron-down" size={12} />
              <Icon name="solution" size={15} />
              <span>Solution '{props.solution.name}'</span>
            </div>
            {props.solution.projects.map((project) => (
              <TreeNode
                key={project.projectGuid}
                entry={projectEntry(project.path, project.name)}
                depth={1}
                shared={shared}
              />
            ))}
            {props.workspace.solutionPath && (
              <TreeNode
                entry={{
                  name: fileName(props.workspace.solutionPath),
                  path: fileName(props.workspace.solutionPath),
                  kind: 'file',
                  extension: 'sln',
                }}
                depth={1}
                shared={shared}
              />
            )}
          </>
        )}
        {!props.searchResults && props.workspace && props.workspace.kind !== 'solution' && rootEntry && (
          <TreeNode entry={rootEntry} depth={0} shared={shared} />
        )}
      </div>
      {contextMenu && (
        <div ref={menuRef} className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} role="menu">
          {contextMenu.entry.kind === 'file' && (
            <button onClick={() => contextAction(() => props.onOpenFile(contextMenu.entry.path))}>Open</button>
          )}
          <button onClick={() => contextAction(() => props.onNewFile(selectedDirectory))}>Add New File…</button>
          <button onClick={() => contextAction(() => props.onNewFolder(selectedDirectory))}>Add New Folder…</button>
          <div className="menu-separator" />
          <button
            disabled={!contextMenu.entry.path}
            onClick={() => contextAction(() => props.onRename(contextMenu.entry))}
          >
            Rename…
          </button>
          <button
            className="danger-item"
            disabled={!contextMenu.entry.path}
            onClick={() => contextAction(() => props.onDelete(contextMenu.entry))}
          >
            Delete
          </button>
          <div className="menu-separator" />
          <button onClick={() => contextAction(props.onRefresh)}>Refresh</button>
          <button disabled title="Copy — Not implemented">Copy <span>Not implemented</span></button>
          <button disabled title="Paste — Not implemented">Paste <span>Not implemented</span></button>
        </div>
      )}
    </aside>
  );
}

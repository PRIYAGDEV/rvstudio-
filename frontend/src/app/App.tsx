import { useEffect, type PointerEvent as ReactPointerEvent } from 'react';
import { StatusBar } from '../components/StatusBar';
import { TitleBar } from '../components/TitleBar';
import { ConfirmDialog } from '../dialogs/ConfirmDialog';
import { AboutDialog } from '../dialogs/AboutDialog';
import { NameDialog } from '../dialogs/NameDialog';
import { NewProjectDialog } from '../dialogs/NewProjectDialog';
import { SettingsDialog } from '../dialogs/SettingsDialog';
import { EditorArea } from '../editor/EditorArea';
import { SolutionExplorer } from '../explorer/SolutionExplorer';
import { MenuBar } from '../menus/MenuBar';
import { createMenuModel } from '../menus/menuModel';
import { ActivityBar } from '../panels/ActivityBar';
import { BottomPanel } from '../panels/BottomPanel';
import { parentPath, type TerminalShell } from '../state/types';
import { useIdeController } from '../state/useIdeController';
import { ToolBar } from '../toolbars/ToolBar';
import { StartPage } from './StartPage';

export default function App() {
  const ide = useIdeController();
  const activeDocument = ide.documents.find((document) => document.path === ide.activePath);
  const menus = createMenuModel(ide.menuActions, {
    hasWorkspace: Boolean(ide.workspace),
    hasDocument: Boolean(activeDocument),
    hasDirty: ide.documents.some((document) => document.dirty),
    building: Boolean(ide.activeBuild),
    debugging: Boolean(ide.debugger.debug.session),
    debugPaused: ide.debugger.debug.status === 'paused',
    explorerVisible: ide.settings.solutionExplorerVisible,
    bottomVisible: ide.settings.bottomPanelVisible,
    theme: ide.settings.theme,
  });

  useEffect(() => {
    document.documentElement.dataset.theme = ide.settings.theme;
  }, [ide.settings.theme]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (ide.dialog) return;
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (modifier && event.code === 'Backquote') {
        event.preventDefault();
        ide.showTerminal();
      } else if (!modifier && event.shiftKey && key === 'f5') {
        event.preventDefault();
        void ide.debugger.stopDebug();
      } else if (!modifier && key === 'f5') {
        event.preventDefault();
        if (ide.debugger.debug.session) void ide.debugger.debugAction('continue');
        else void ide.debugger.startDebug();
      } else if (!modifier && key === 'f9') {
        event.preventDefault();
        ide.debugger.toggleActiveBreakpoint();
      } else if (!modifier && key === 'f10') {
        event.preventDefault();
        void ide.debugger.debugAction('next');
      } else if (!modifier && event.shiftKey && key === 'f11') {
        event.preventDefault();
        void ide.debugger.debugAction('stepOut');
      } else if (!modifier && key === 'f11') {
        event.preventDefault();
        void ide.debugger.debugAction('stepIn');
      } else if (modifier && key === 's') {
        event.preventDefault();
        if (event.shiftKey) void ide.saveAll();
        else ide.saveActive();
      } else if (modifier && event.shiftKey && key === 'b') {
        event.preventDefault();
        void ide.startBuild('build');
      } else if (modifier && key === 'f5') {
        event.preventDefault();
        void ide.startBuild('run');
      } else if (modifier && event.shiftKey && key === 'n') {
        event.preventDefault();
        ide.setDialog({ type: 'newProject' });
      } else if (modifier && event.shiftKey && key === 'o') {
        event.preventDefault();
        void ide.openSolution();
      } else if (modifier && event.altKey && key === 'l') {
        event.preventDefault();
        ide.menuActions.toggleExplorer();
      } else if (modifier && key === 'f4' && ide.activePath) {
        event.preventDefault();
        ide.closeDocument(ide.activePath);
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [ide]);

  const resizeRight = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = ide.settings.rightPanelWidth;
    const move = (moveEvent: PointerEvent) => {
      ide.setLayout({ rightPanelWidth: Math.max(240, Math.min(640, startWidth + startX - moveEvent.clientX)) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      void ide.persistSettings();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const resizeBottom = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = ide.settings.bottomPanelHeight;
    const move = (moveEvent: PointerEvent) => {
      ide.setLayout({ bottomPanelHeight: Math.max(120, Math.min(520, startHeight + startY - moveEvent.clientY)) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      void ide.persistSettings();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="ide-shell">
      <TitleBar workspaceName={ide.workspace?.name} onError={ide.setNotice} />
      <MenuBar menus={menus} />
      <ToolBar
        hasWorkspace={Boolean(ide.workspace)}
        hasDocument={Boolean(activeDocument)}
        hasDirty={ide.documents.some((document) => document.dirty)}
        building={Boolean(ide.activeBuild)}
        debugging={Boolean(ide.debugger.debug.session)}
        debugPaused={ide.debugger.debug.status === 'paused'}
        configuration={ide.settings.buildConfiguration}
        startupProject={ide.startupProject}
        startupProjects={ide.solution?.projects ?? []}
        searchQuery={ide.searchQuery}
        onSearchQuery={ide.setSearchQuery}
        onSearch={(query) => void ide.search(query)}
        onNewProject={() => ide.setDialog({ type: 'newProject' })}
        onOpenSolution={() => void ide.openSolution()}
        onSave={ide.saveActive}
        onSaveAll={() => void ide.saveAll()}
        onUndo={ide.undo}
        onRedo={ide.redo}
        onConfiguration={ide.setBuildConfiguration}
        onStartupProject={ide.setStartupProject}
        onBuild={(kind) => void ide.startBuild(kind)}
        onCancelBuild={() => void ide.cancelBuild()}
        onStartDebug={() => void ide.debugger.startDebug()}
        onStopDebug={() => void ide.debugger.stopDebug()}
        onDebugAction={(action) => void ide.debugger.debugAction(action)}
      />
      <div className="main-workspace">
        <ActivityBar
          explorerVisible={ide.settings.solutionExplorerVisible}
          bottomVisible={ide.settings.bottomPanelVisible}
          onToggleExplorer={ide.menuActions.toggleExplorer}
          onToggleBottom={ide.menuActions.toggleBottom}
          onOpenSettings={ide.menuActions.openSettings}
        />
        <div
          className="workspace-body"
          style={{
            gridTemplateColumns: ide.settings.solutionExplorerVisible
              ? `minmax(0, 1fr) 5px ${ide.settings.rightPanelWidth}px`
              : 'minmax(0, 1fr)',
          }}
        >
          <main
            className="center-panel"
            style={{
              gridTemplateRows: ide.settings.bottomPanelVisible
                ? `minmax(0, 1fr) ${ide.settings.bottomPanelHeight}px`
                : 'minmax(0, 1fr)',
            }}
          >
            <div className="document-workspace">
              {activeDocument && ide.activePath ? (
                <EditorArea
                  documents={ide.documents}
                  activePath={ide.activePath}
                  settings={ide.settings}
                  editorRef={ide.editorRef}
                  onSelect={(path) => ide.openFile(path)}
                  onChange={ide.changeDocument}
                  onClose={ide.closeDocument}
                  onTogglePin={ide.togglePin}
                  onCursor={ide.setCursor}
                  breakpoints={ide.debugger.breakpoints.filter((breakpoint) => breakpoint.path === ide.activePath).map((breakpoint) => breakpoint.line)}
                  currentLine={ide.debugger.currentLine}
                  onToggleBreakpoint={(path, line) => void ide.debugger.toggleBreakpoint(path, line)}
                />
              ) : (
                <StartPage
                  workspace={ide.workspace}
                  onNewProject={() => ide.setDialog({ type: 'newProject' })}
                  onOpenSolution={() => void ide.openSolution()}
                  onOpenFolder={() => void ide.openFolder()}
                />
              )}
            </div>
            {ide.settings.bottomPanelVisible && (
              <BottomPanel
                logs={ide.logs}
                diagnostics={ide.diagnostics}
                building={Boolean(ide.activeBuild)}
                debug={ide.debugger.debug}
                activeTab={ide.bottomTab}
                onActiveTabChange={ide.setBottomTab}
                terminal={ide.terminal}
                terminalShell={ide.settings.terminalShell as TerminalShell}
                onTerminalShellChange={ide.setTerminalShell}
                fontFamily={ide.settings.fontFamily}
                fontSize={ide.settings.fontSize}
                theme={ide.settings.theme}
                onDiagnostic={(diagnostic) => void ide.openDiagnostic(diagnostic)}
                onCancelBuild={() => void ide.cancelBuild()}
                onSelectFrame={(frame) => void ide.debugger.selectFrame(frame)}
                onAddWatch={ide.debugger.addWatch}
                onRemoveWatch={ide.debugger.removeWatch}
                onEvaluateConsole={ide.debugger.evaluateConsole}
                onClose={ide.menuActions.toggleBottom}
                onResizeStart={resizeBottom}
              />
            )}
          </main>
          {ide.settings.solutionExplorerVisible && (
            <>
              <div
                className="panel-resize-vertical"
                role="separator"
                aria-orientation="vertical"
                onPointerDown={resizeRight}
              />
              <SolutionExplorer
                workspace={ide.workspace}
                solution={ide.solution}
                refreshKey={ide.refreshKey}
                collapseKey={ide.collapseKey}
                searchQuery={ide.searchQuery}
                searchResults={ide.searchResults}
                onSearchQuery={ide.setSearchQuery}
                onSearch={(query) => void ide.search(query)}
                onClearSearch={ide.clearSearch}
                onRefresh={ide.refresh}
                onCollapse={ide.collapse}
                onOpenFile={(path) => void ide.openFile(path)}
                onNewFile={(parent) => ide.setDialog({ type: 'name', mode: 'newFile', parent })}
                onNewFolder={(parent) => ide.setDialog({ type: 'name', mode: 'newFolder', parent })}
                onRename={(entry) => ide.setDialog({ type: 'name', mode: 'rename', parent: parentPath(entry.path), entry })}
                onDelete={(entry) => ide.setDialog({ type: 'delete', entry })}
              />
            </>
          )}
        </div>
      </div>
      <StatusBar
        status={ide.status}
        document={activeDocument}
        cursor={ide.cursor}
        onShowOutput={() => {
          if (!ide.settings.bottomPanelVisible) ide.menuActions.toggleBottom();
        }}
      />
      {ide.dialog?.type === 'newProject' && (
        <NewProjectDialog onCreate={ide.createProject} onClose={() => ide.setDialog(null)} />
      )}
      {ide.dialog?.type === 'settings' && (
        <SettingsDialog settings={ide.settings} onSave={ide.saveSettingsDialog} onClose={() => ide.setDialog(null)} />
      )}
      {ide.dialog?.type === 'about' && <AboutDialog onClose={() => ide.setDialog(null)} />}
      {ide.dialog?.type === 'name' && (
        <NameDialog
          key={`${ide.dialog.mode}-${ide.dialog.entry?.path ?? ide.dialog.parent}`}
          title={ide.dialog.mode === 'newFile' ? 'Add New File' : ide.dialog.mode === 'newFolder' ? 'Add New Folder' : 'Rename'}
          label={ide.dialog.mode === 'rename' ? 'New name' : 'Name'}
          initialValue={ide.dialog.entry?.name}
          submitLabel={ide.dialog.mode === 'rename' ? 'Rename' : 'Create'}
          onSubmit={ide.submitNameDialog}
          onClose={() => ide.setDialog(null)}
        />
      )}
      {ide.dialog?.type === 'delete' && (
        <ConfirmDialog
          title="Delete"
          message={`Permanently delete '${ide.dialog.entry.path}'? This action cannot be undone.`}
          confirmLabel="Delete"
          onConfirm={ide.deleteEntry}
          onClose={() => ide.setDialog(null)}
        />
      )}
      {ide.notice && (
        <div className="notice-toast" role="alert">
          <span>{ide.notice}</span>
          <button aria-label="Dismiss notification" onClick={() => ide.setNotice(null)}>×</button>
        </div>
      )}
    </div>
  );
}

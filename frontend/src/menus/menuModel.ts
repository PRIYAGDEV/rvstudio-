import type { BuildKind, DebugAction, Theme } from '../state/types';

export interface MenuItem {
  id: string;
  label: string;
  shortcut?: string;
  action?: () => void;
  disabled?: boolean;
  unavailable?: boolean;
  checked?: boolean;
  separator?: boolean;
}

export interface MenuDefinition {
  id: string;
  label: string;
  items: MenuItem[];
}

export interface MenuActions {
  newProject: () => void;
  openSolution: () => void;
  openFolder: () => void;
  save: () => void;
  saveAll: () => void;
  closeDocument: () => void;
  closeAll: () => void;
  closeOthers: () => void;
  exit: () => void;
  undo: () => void;
  redo: () => void;
  find: () => void;
  replace: () => void;
  goToLine: () => void;
  format: () => void;
  toggleExplorer: () => void;
  toggleBottom: () => void;
  showTerminal: () => void;
  setTheme: (theme: Theme) => void;
  openSettings: () => void;
  build: (kind: BuildKind) => void;
  startDebug: () => void;
  stopDebug: () => void;
  debugAction: (action: DebugAction) => void;
  toggleBreakpoint: () => void;
  newFile: () => void;
  about: () => void;
}

interface MenuState {
  hasWorkspace: boolean;
  hasDocument: boolean;
  hasDirty: boolean;
  building: boolean;
  debugging: boolean;
  debugPaused: boolean;
  explorerVisible: boolean;
  bottomVisible: boolean;
  theme: Theme;
}

const unavailable = (id: string, label: string, shortcut?: string): MenuItem => ({
  id,
  label,
  shortcut,
  unavailable: true,
  disabled: true,
});

const separator = (id: string): MenuItem => ({ id, label: '', separator: true });

export function createMenuModel(actions: MenuActions, state: MenuState): MenuDefinition[] {
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { id: 'new-project', label: 'New Project…', shortcut: 'Ctrl+Shift+N', action: actions.newProject },
        { id: 'open-solution', label: 'Open Project/Solution…', shortcut: 'Ctrl+Shift+O', action: actions.openSolution },
        { id: 'open-folder', label: 'Open Folder…', action: actions.openFolder },
        separator('file-separator-1'),
        { id: 'save', label: 'Save', shortcut: 'Ctrl+S', action: actions.save, disabled: !state.hasDocument },
        { id: 'save-all', label: 'Save All', shortcut: 'Ctrl+Shift+S', action: actions.saveAll, disabled: !state.hasDirty },
        { id: 'close-document', label: 'Close Document', shortcut: 'Ctrl+F4', action: actions.closeDocument, disabled: !state.hasDocument },
        separator('file-separator-2'),
        { id: 'exit', label: 'Exit', shortcut: 'Alt+F4', action: actions.exit },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { id: 'undo', label: 'Undo', shortcut: 'Ctrl+Z', action: actions.undo, disabled: !state.hasDocument },
        { id: 'redo', label: 'Redo', shortcut: 'Ctrl+Y', action: actions.redo, disabled: !state.hasDocument },
        separator('edit-separator'),
        { id: 'find', label: 'Find', shortcut: 'Ctrl+F', action: actions.find, disabled: !state.hasDocument },
        { id: 'replace', label: 'Replace', shortcut: 'Ctrl+H', action: actions.replace, disabled: !state.hasDocument },
        { id: 'go-to-line', label: 'Go To Line', shortcut: 'Ctrl+G', action: actions.goToLine, disabled: !state.hasDocument },
        { id: 'format', label: 'Format Document', shortcut: 'Ctrl+K, Ctrl+D', action: actions.format, disabled: !state.hasDocument },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        { id: 'solution-explorer', label: 'Solution Explorer', shortcut: 'Ctrl+Alt+L', action: actions.toggleExplorer, checked: state.explorerVisible },
        { id: 'output', label: 'Output', action: actions.toggleBottom, checked: state.bottomVisible },
        separator('view-separator'),
        { id: 'theme-dark', label: 'Dark Theme', action: () => actions.setTheme('dark'), checked: state.theme === 'dark' },
        { id: 'theme-light', label: 'Light Theme', action: () => actions.setTheme('light'), checked: state.theme === 'light' },
        { id: 'theme-blue', label: 'Blue Theme', action: () => actions.setTheme('blue'), checked: state.theme === 'blue' },
        separator('view-separator-2'),
        unavailable('toolbox', 'Toolbox'),
        { id: 'terminal', label: 'Terminal', shortcut: 'Ctrl+`', action: actions.showTerminal },
      ],
    },
    {
      id: 'git',
      label: 'Git',
      items: [
        unavailable('git-clone', 'Clone Repository…'),
        unavailable('git-commit', 'Commit…'),
        unavailable('git-push', 'Push'),
        unavailable('git-pull', 'Pull'),
        unavailable('git-branches', 'Manage Branches…'),
      ],
    },
    {
      id: 'project',
      label: 'Project',
      items: [
        { id: 'add-new-item', label: 'Add New Item…', shortcut: 'Ctrl+Shift+A', action: actions.newFile, disabled: !state.hasWorkspace },
        unavailable('add-existing-item', 'Add Existing Item…'),
        unavailable('add-project', 'Add Project…'),
        separator('project-separator'),
        { id: 'project-new', label: 'New Project…', action: actions.newProject },
      ],
    },
    {
      id: 'build',
      label: 'Build',
      items: [
        { id: 'build-solution', label: 'Build Solution', shortcut: 'Ctrl+Shift+B', action: () => actions.build('build'), disabled: !state.hasWorkspace || state.building },
        { id: 'rebuild-solution', label: 'Rebuild Solution', action: () => actions.build('rebuild'), disabled: !state.hasWorkspace || state.building },
        { id: 'clean-solution', label: 'Clean Solution', action: () => actions.build('clean'), disabled: !state.hasWorkspace || state.building },
      ],
    },
    {
      id: 'debug',
      label: 'Debug',
      items: [
        { id: 'start-debugging', label: 'Start Debugging', shortcut: 'F5', action: actions.startDebug, disabled: !state.hasWorkspace || state.debugging || state.building },
        { id: 'start-without-debugging', label: 'Start Without Debugging', shortcut: 'Ctrl+F5', action: () => actions.build('run'), disabled: !state.hasWorkspace || state.building || state.debugging },
        { id: 'stop-debugging', label: 'Stop Debugging', shortcut: 'Shift+F5', action: actions.stopDebug, disabled: !state.debugging },
        separator('debug-separator'),
        { id: 'continue', label: 'Continue', shortcut: 'F5', action: () => actions.debugAction('continue'), disabled: !state.debugPaused },
        { id: 'step-over', label: 'Step Over', shortcut: 'F10', action: () => actions.debugAction('next'), disabled: !state.debugPaused },
        { id: 'step-into', label: 'Step Into', shortcut: 'F11', action: () => actions.debugAction('stepIn'), disabled: !state.debugPaused },
        { id: 'step-out', label: 'Step Out', shortcut: 'Shift+F11', action: () => actions.debugAction('stepOut'), disabled: !state.debugPaused },
        { id: 'pause', label: 'Pause', action: () => actions.debugAction('pause'), disabled: !state.debugging || state.debugPaused },
        separator('debug-separator-2'),
        { id: 'toggle-breakpoint', label: 'Toggle Breakpoint', shortcut: 'F9', action: actions.toggleBreakpoint, disabled: !state.hasDocument },
      ],
    },
    {
      id: 'test',
      label: 'Test',
      items: [unavailable('run-tests', 'Run All Tests'), unavailable('test-explorer', 'Test Explorer')],
    },
    {
      id: 'analyze',
      label: 'Analyze',
      items: [unavailable('code-analysis', 'Run Code Analysis')],
    },
    {
      id: 'tools',
      label: 'Tools',
      items: [
        { id: 'settings', label: 'Options…', action: actions.openSettings },
        unavailable('external-tools', 'External Tools…'),
        unavailable('nuget', 'NuGet Package Manager'),
      ],
    },
    {
      id: 'extensions',
      label: 'Extensions',
      items: [unavailable('manage-extensions', 'Manage Extensions…')],
    },
    {
      id: 'window',
      label: 'Window',
      items: [
        { id: 'close-all', label: 'Close All Documents', action: actions.closeAll, disabled: !state.hasDocument },
        { id: 'close-others', label: 'Close Other Documents', action: actions.closeOthers, disabled: !state.hasDocument },
      ],
    },
    {
      id: 'help',
      label: 'Help',
      items: [
        { id: 'about', label: 'About My Visual Studio', action: actions.about },
        unavailable('documentation', 'Documentation'),
      ],
    },
  ];
}

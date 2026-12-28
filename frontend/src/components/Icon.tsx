import type { SVGProps } from 'react';

export type IconName =
  | 'add'
  | 'build'
  | 'chevron-down'
  | 'chevron-right'
  | 'close'
  | 'debug'
  | 'error'
  | 'extensions'
  | 'file'
  | 'folder'
  | 'folder-open'
  | 'git'
  | 'info'
  | 'maximize'
  | 'minimize'
  | 'more'
  | 'new-file'
  | 'open'
  | 'output'
  | 'pause'
  | 'pin'
  | 'redo'
  | 'refresh'
  | 'rename'
  | 'run'
  | 'save'
  | 'save-all'
  | 'search'
  | 'settings'
  | 'solution'
  | 'terminal'
  | 'toolbox'
  | 'trash'
  | 'undo'
  | 'warning';

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 16, ...props }: IconProps) {
  const paths: Record<IconName, React.ReactNode> = {
    add: <><path d="M8 3v10M3 8h10" /></>,
    build: <><path d="m3 13 5-5 5 5M5 3h6v4H5zM8 8v3" /></>,
    'chevron-down': <><path d="m4 6 4 4 4-4" /></>,
    'chevron-right': <><path d="m6 4 4 4-4 4" /></>,
    close: <><path d="m4 4 8 8M12 4l-8 8" /></>,
    debug: <><path d="M6 5h4v6H6zM7 2h2M4 7H2m12 0h-2M4 11l-2 2m10-2 2 2M7 11v3m2-3v3" /></>,
    error: <><circle cx="8" cy="8" r="6" /><path d="m5 5 6 6m0-6-6 6" /></>,
    extensions: <><path d="M6 3h4v3h3v4h-3v3H6v-3H3V6h3z" /></>,
    file: <><path d="M4 2h5l3 3v9H4zM9 2v4h3" /></>,
    folder: <><path d="M2 4h5l1 2h6v7H2z" /></>,
    'folder-open': <><path d="M2 5h5l1 2h6v2H4l-2 4V5Zm2 4h11l-2 4H4z" /></>,
    git: <><circle cx="5" cy="4" r="1.5" /><circle cx="5" cy="12" r="1.5" /><circle cx="11" cy="7" r="1.5" /><path d="M5 5.5v5M6.5 11c3 0 3-2.5 4.5-2.5" /></>,
    info: <><circle cx="8" cy="8" r="6" /><path d="M8 7v4M8 4.5v.5" /></>,
    maximize: <><rect x="3.5" y="3.5" width="9" height="9" /></>,
    minimize: <><path d="M3 12h10" /></>,
    more: <><circle cx="3" cy="8" r=".8" /><circle cx="8" cy="8" r=".8" /><circle cx="13" cy="8" r=".8" /></>,
    'new-file': <><path d="M4 2h5l3 3v9H4zM9 2v4h3M8 7v5M5.5 9.5h5" /></>,
    open: <><path d="M2 4h5l1 2h6v7H2zM5 9h7M9 6l3 3-3 3" /></>,
    output: <><path d="M3 3h10v10H3zM5 6l2 2-2 2m3 0h3" /></>,
    pause: <><path d="M5 3v10M11 3v10" strokeWidth="2.5" /></>,
    pin: <><path d="m5 3 6 0 1 4-2 2v4H6V9L4 7zM8 13v2" /></>,
    redo: <><path d="M6 5h5a3 3 0 0 1 0 6H7M6 5l3-3M6 5l3 3" /></>,
    refresh: <><path d="M13 6a5 5 0 1 0 0 5M13 2v4H9" /></>,
    rename: <><path d="m3 11 1-3L11 1l4 4-7 7-3 1 1-3L4 4M10 3l3 3" /></>,
    run: <><path d="m5 3 8 5-8 5z" /></>,
    save: <><path d="M3 2h8l2 2v10H3zM5 2v4h6V2M5 14V9h6v5" /></>,
    'save-all': <><path d="M2 4h8l2 2v8H2zM5 1h8l2 2v8M4 7h5M4 11h5" /></>,
    search: <><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 4 4" /></>,
    settings: <><circle cx="8" cy="8" r="2" /><path d="M8 1v2m0 10v2M1 8h2m10 0h2M3 3l1.5 1.5m7 7L13 13M3 13l1.5-1.5m7-7L13 3" /></>,
    solution: <><path d="M2 3h12v10H2zM2 6h12M5 3v10M8 9h3" /></>,
    terminal: <><rect x="2" y="3" width="12" height="10" rx="1" /><path d="m5 6 2 2-2 2m4 0h3" /></>,
    toolbox: <><path d="M2 5h12v8H2zM5 5V3h6v2M2 9h12M7 8h2v2H7z" /></>,
    trash: <><path d="M3 4h10M6 4V2h4v2M5 4l1 10h4l1-10M7 7v4m2-4v4" /></>,
    undo: <><path d="M10 5H5a3 3 0 0 0 0 6h4M10 5 7 2m3 3L7 8" /></>,
    warning: <><path d="M8 2 15 14H1zM8 6v4m0 2v.5" /></>,
  };
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      viewBox="0 0 16 16"
      width={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.25"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}

export function MsvIcon({ size = 24 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32">
      <rect x="1" y="1" width="30" height="30" rx="5" fill="#68217a" />
      <path d="M7 23V9h4l5 8 5-8h4v14h-4v-8l-5 8-5-8v8z" fill="white" />
    </svg>
  );
}

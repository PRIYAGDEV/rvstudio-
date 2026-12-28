import type { MouseEvent } from 'react';
import { errorMessage, isDesktop, windowApi } from '../services/desktop';
import { Icon, MsvIcon } from './Icon';

interface TitleBarProps {
  workspaceName?: string;
  onError: (message: string) => void;
}

export function TitleBar({ workspaceName, onError }: TitleBarProps) {
  const run = (action: () => Promise<void>) => {
    action().catch((error) => onError(errorMessage(error)));
  };
  const drag = (event: MouseEvent<HTMLElement>) => {
    if (!isDesktop || event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    run(windowApi.startDragging);
  };
  return (
    <header
      className="title-bar"
      onMouseDown={drag}
      onDoubleClick={() => isDesktop && run(windowApi.toggleMaximize)}
    >
      <div className="title-bar-identity">
        <MsvIcon size={20} />
        <span>My Visual Studio</span>
        {workspaceName && <span className="title-solution">— {workspaceName}</span>}
      </div>
      <div className="title-bar-caption">MSV</div>
      <div className="window-controls">
        <button
          aria-label="Minimize"
          disabled={!isDesktop}
          title={isDesktop ? 'Minimize' : 'Available in the desktop app'}
          onClick={() => run(windowApi.minimize)}
        >
          <Icon name="minimize" />
        </button>
        <button
          aria-label="Maximize or restore"
          disabled={!isDesktop}
          title={isDesktop ? 'Maximize or restore' : 'Available in the desktop app'}
          onClick={() => run(windowApi.toggleMaximize)}
        >
          <Icon name="maximize" />
        </button>
        <button
          aria-label="Close"
          className="window-close"
          disabled={!isDesktop}
          title={isDesktop ? 'Close' : 'Available in the desktop app'}
          onClick={() => run(windowApi.close)}
        >
          <Icon name="close" />
        </button>
      </div>
    </header>
  );
}

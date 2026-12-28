import { Icon, type IconName } from '../components/Icon';
import { isDesktop } from '../services/desktop';

interface ActivityBarProps {
  explorerVisible: boolean;
  bottomVisible: boolean;
  onToggleExplorer: () => void;
  onToggleBottom: () => void;
  onOpenSettings: () => void;
}

function ActivityButton({
  icon,
  label,
  active,
  unavailable,
  onClick,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  unavailable?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      className={active ? 'activity-button active' : 'activity-button'}
      aria-label={label}
      disabled={unavailable || !isDesktop}
      title={unavailable ? `${label} — Not implemented` : !isDesktop ? 'Available in the desktop app' : label}
      onClick={onClick}
    >
      <Icon name={icon} size={20} />
    </button>
  );
}

export function ActivityBar(props: ActivityBarProps) {
  return (
    <aside className="activity-bar" aria-label="Tool windows">
      <div>
        <ActivityButton icon="solution" label="Solution Explorer" active={props.explorerVisible} onClick={props.onToggleExplorer} />
        <ActivityButton icon="toolbox" label="Toolbox" unavailable />
        <ActivityButton icon="git" label="Git Changes" unavailable />
        <ActivityButton icon="extensions" label="Extensions" unavailable />
      </div>
      <div>
        <ActivityButton icon="output" label="Output" active={props.bottomVisible} onClick={props.onToggleBottom} />
        <ActivityButton icon="settings" label="Options" onClick={props.onOpenSettings} />
      </div>
    </aside>
  );
}

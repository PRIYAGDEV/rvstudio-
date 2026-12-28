import type { CursorPosition, EditorDocument } from '../state/types';
import { Icon } from './Icon';

interface StatusBarProps {
  status: string;
  document?: EditorDocument;
  cursor: CursorPosition;
  onShowOutput: () => void;
}

export function StatusBar({ status, document, cursor, onShowOutput }: StatusBarProps) {
  const lineEndings = document?.content.includes('\r\n') ? 'CRLF' : 'LF';
  return (
    <footer className="status-bar">
      <button className="status-ready" onClick={onShowOutput} title="Show Output">
        <Icon name="info" size={13} />
        <span>{status}</span>
      </button>
      <span className="status-spring" />
      {document && (
        <>
          <span>Ln {cursor.line}, Col {cursor.column}</span>
          <span>UTF-8</span>
          <span>{lineEndings}</span>
          <span className="status-language">{document.language}</span>
        </>
      )}
      <span className="status-git" title="Git integration is not implemented yet">Git: Not implemented</span>
      <button className="status-notifications" aria-label="Show notifications" onClick={onShowOutput}>
        <Icon name="info" size={13} />
      </button>
    </footer>
  );
}

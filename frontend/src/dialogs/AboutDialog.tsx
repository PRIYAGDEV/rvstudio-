import { MsvIcon } from '../components/Icon';
import { Modal } from './Modal';

export function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="About My Visual Studio" onClose={onClose} footer={<button className="dialog-button primary" onClick={onClose}>OK</button>}>
      <div className="about-dialog">
        <MsvIcon size={48} />
        <div><h3>My Visual Studio (MSV)</h3><p>Version 0.1.0</p><p>Native desktop IDE foundation built with Rust, Tauri 2, React, TypeScript, and Monaco Editor.</p><p className="start-muted">Build and run are implemented for detected project toolchains. Debugging, terminal, Git, extensions, and LSP integration are not implemented yet.</p></div>
      </div>
    </Modal>
  );
}

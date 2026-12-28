import { useState, type FormEvent } from 'react';
import { errorMessage } from '../services/desktop';
import type { Settings, Theme } from '../state/types';
import { Modal } from './Modal';

interface SettingsDialogProps {
  settings: Settings;
  onSave: (settings: Settings) => Promise<boolean>;
  onClose: () => void;
}

export function SettingsDialog({ settings, onSave, onClose }: SettingsDialogProps) {
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = await onSave(draft);
      if (!saved) setError('Settings could not be saved. See Output for details.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      title="Options"
      onClose={onClose}
      footer={
        <>
          <button className="dialog-button primary" disabled={saving} onClick={() => (document.getElementById('settings-form') as HTMLFormElement | null)?.requestSubmit()}>{saving ? 'Saving…' : 'OK'}</button>
          <button className="dialog-button" disabled={saving} onClick={onClose}>Cancel</button>
        </>
      }
    >
      <form id="settings-form" className="dialog-form settings-form" onSubmit={submit}>
        <label><span>Color theme</span><select value={draft.theme} onChange={(event) => update('theme', event.target.value as Theme)}><option value="dark">Dark</option><option value="light">Light</option><option value="blue">Blue</option></select></label>
        <label><span>Editor font family</span><input value={draft.fontFamily} onChange={(event) => update('fontFamily', event.target.value)} /></label>
        <div className="project-option-row">
          <label><span>Font size</span><input type="number" min={8} max={32} value={draft.fontSize} onChange={(event) => update('fontSize', Number(event.target.value))} /></label>
          <label><span>Tab size</span><input type="number" min={1} max={8} value={draft.tabSize} onChange={(event) => update('tabSize', Number(event.target.value))} /></label>
        </div>
        <label className="checkbox-label"><input type="checkbox" checked={draft.wordWrap} onChange={(event) => update('wordWrap', event.target.checked)} /><span>Word wrap</span></label>
        <label className="checkbox-label"><input type="checkbox" checked={draft.autosave} onChange={(event) => update('autosave', event.target.checked)} /><span>Autosave changed documents</span></label>
        <label className="checkbox-label"><input type="checkbox" checked={draft.restoreWorkspace} onChange={(event) => update('restoreWorkspace', event.target.checked)} /><span>Restore previous workspace on startup</span></label>
        <label><span>Terminal shell <small>(terminal not implemented)</small></span><select value={draft.terminalShell} onChange={(event) => update('terminalShell', event.target.value)}><option>PowerShell</option><option>Command Prompt</option></select></label>
        <label><span>Custom DAP adapter path <small>(optional; auto-detects debugpy, LLDB DAP/CodeLLDB, and JS Debug)</small></span><input value={draft.debugAdapterPath} placeholder="Automatic detection" onChange={(event) => update('debugAdapterPath', event.target.value)} /></label>
        <label><span>Custom adapter arguments <small>(optional)</small></span><input value={draft.debugAdapterArgs} placeholder="For example: -m debugpy.adapter" onChange={(event) => update('debugAdapterArgs', event.target.value)} /></label>
        {error && <div className="dialog-error" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

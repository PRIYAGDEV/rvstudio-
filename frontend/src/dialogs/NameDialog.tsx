import { useState, type FormEvent } from 'react';
import { errorMessage } from '../services/desktop';
import { Modal } from './Modal';

interface NameDialogProps {
  title: string;
  label: string;
  initialValue?: string;
  submitLabel: string;
  onSubmit: (value: string) => Promise<boolean>;
  onClose: () => void;
}

export function NameDialog(props: NameDialogProps) {
  const [value, setValue] = useState(props.initialValue ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim()) {
      setError('A name is required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const submitted = await props.onSubmit(value.trim());
      if (!submitted) setError('The operation could not be completed. See Output for details.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={props.title}
      onClose={props.onClose}
      footer={
        <>
          <button className="dialog-button primary" disabled={submitting} onClick={() => (document.getElementById('name-dialog-form') as HTMLFormElement | null)?.requestSubmit()}>
            {submitting ? 'Working…' : props.submitLabel}
          </button>
          <button className="dialog-button" disabled={submitting} onClick={props.onClose}>Cancel</button>
        </>
      }
    >
      <form id="name-dialog-form" className="dialog-form" onSubmit={submit}>
        <label>
          <span>{props.label}</span>
          <input autoFocus value={value} onChange={(event) => setValue(event.target.value)} />
        </label>
        {error && <div className="dialog-error" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

import { useState } from 'react';
import { errorMessage } from '../services/desktop';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<boolean>;
  onClose: () => void;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const confirmed = await props.onConfirm();
      if (!confirmed) setError('The operation could not be completed. See Output for details.');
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
          <button className="dialog-button danger" disabled={submitting} onClick={confirm}>{submitting ? 'Deleting…' : props.confirmLabel}</button>
          <button className="dialog-button" disabled={submitting} onClick={props.onClose}>Cancel</button>
        </>
      }
    >
      <p className="confirm-message">{props.message}</p>
      {error && <div className="dialog-error" role="alert">{error}</div>}
    </Modal>
  );
}

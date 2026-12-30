import { useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Modal } from './Modal.jsx';
import { cx } from '../lib/format.js';

export function ConfirmModal({ confirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    if (!busy) onClose();
  };

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await confirm.onConfirm();
      onClose();
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Modal
      title={confirm.title}
      onClose={close}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={close} disabled={busy}>
            {confirm.cancelLabel || 'Cancel'}
          </button>
          <button
            type="button"
            className={cx('btn', confirm.danger ? 'btn-danger' : 'btn-primary')}
            onClick={run}
            disabled={busy}
            data-testid="confirm-action"
          >
            {busy ? <Loader2 size={16} className="spin" /> : null}
            {confirm.confirmLabel || 'Confirm'}
          </button>
        </>
      }
    >
      <p className="confirm-message">{confirm.message}</p>
      {error ? (
        <p className="form-error" role="alert">
          <AlertCircle size={14} />
          <span>{error}</span>
        </p>
      ) : null}
    </Modal>
  );
}

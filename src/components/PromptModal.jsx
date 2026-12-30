import { useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Modal } from './Modal.jsx';

/** Single-field prompt used for creating and renaming playlists. */
export function PromptModal({ prompt, onClose }) {
  const [value, setValue] = useState(prompt.initialValue || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const trimmed = value.trim();
  const close = () => {
    if (!busy) onClose();
  };

  const submit = async (event) => {
    if (event) event.preventDefault();
    if (busy) return;
    if (!trimmed) {
      setError(prompt.requiredMessage || 'Please enter a name first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await prompt.onSubmit(trimmed);
      onClose();
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Modal
      title={prompt.title}
      description={prompt.description}
      onClose={close}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || !trimmed}>
            {busy ? <Loader2 size={16} className="spin" /> : null}
            {prompt.submitLabel || 'Save'}
          </button>
        </>
      }
    >
      <form onSubmit={submit} className="prompt-form">
        <label className="field-label" htmlFor="prompt-input">
          {prompt.label || 'Name'}
        </label>
        <input
          id="prompt-input"
          className="text-input"
          type="text"
          autoFocus
          maxLength={prompt.maxLength || 80}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError('');
          }}
          placeholder={prompt.placeholder || ''}
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
        />
        {error ? (
          <p className="form-error" role="alert">
            <AlertCircle size={14} />
            <span>{error}</span>
          </p>
        ) : null}
        {prompt.hint ? <p className="field-hint">{prompt.hint}</p> : null}
      </form>
    </Modal>
  );
}

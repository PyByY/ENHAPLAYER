import { useState } from 'react';
import {
  ArrowDownToLine,
  ChevronRight,
  FileAudio,
  FolderOpen,
  Info,
  Loader2,
  Plus,
} from 'lucide-react';
import { Modal } from './Modal.jsx';
import { api } from '../lib/api.js';

export function ImportModal({ ctx, onClose, runLocalImport }) {
  const [busy, setBusy] = useState(null);

  const chooseFiles = async () => {
    if (busy) return;
    setBusy('files');
    try {
      const paths = await api.library.pickFiles();
      if (paths && paths.length) await runLocalImport(paths);
      onClose();
    } catch (err) {
      ctx.toast(err.message || 'Could not open the file picker.', 'error');
      setBusy(null);
    }
  };

  const chooseFolder = async () => {
    if (busy) return;
    setBusy('folder');
    try {
      const folder = await api.library.pickFolder();
      if (folder) await runLocalImport(Array.isArray(folder) ? folder : [folder]);
      onClose();
    } catch (err) {
      ctx.toast(err.message || 'Could not open the folder picker.', 'error');
      setBusy(null);
    }
  };

  const capabilities = ctx.capabilities || {};

  const close = () => {
    if (!busy) onClose();
  };

  return (
    <Modal
      title="Add music"
      description={
        capabilities.youtube === false
          ? 'Bring your own music files into your library.'
          : 'Bring your own files in, or pull audio straight from YouTube.'
      }
      icon={Plus}
      onClose={close}
    >
      <div className="import-options">
        <button
          type="button"
          className="import-option"
          onClick={chooseFiles}
          disabled={Boolean(busy)}
          data-testid="import-files"
        >
          <span className="import-option-icon">
            <FileAudio size={22} strokeWidth={1.8} />
          </span>
          <span className="import-option-text">
            <strong>Choose music files</strong>
            <span>
              {capabilities.youtube === false
                ? 'Pick one or several songs from your device.'
                : 'Pick one or several songs from your computer.'}
            </span>
          </span>
          {busy === 'files' ? <Loader2 size={18} className="spin" /> : <ChevronRight size={18} />}
        </button>

        {capabilities.folders !== false ? (
          <button
            type="button"
            className="import-option"
            onClick={chooseFolder}
            disabled={Boolean(busy)}
            data-testid="import-folder"
          >
            <span className="import-option-icon">
              <FolderOpen size={22} strokeWidth={1.8} />
            </span>
            <span className="import-option-text">
              <strong>Import a folder</strong>
              <span>ENHAPLAYER scans the folder and adds every song inside it.</span>
            </span>
            {busy === 'folder' ? <Loader2 size={18} className="spin" /> : <ChevronRight size={18} />}
          </button>
        ) : null}

        {capabilities.youtube !== false ? (
          <button
            type="button"
            className="import-option is-accent"
            onClick={() => {
              onClose();
              ctx.openYouTube();
            }}
            disabled={Boolean(busy)}
            data-testid="import-youtube"
          >
            <span className="import-option-icon">
              <ArrowDownToLine size={22} strokeWidth={1.8} />
            </span>
            <span className="import-option-text">
              <strong>Add from YouTube</strong>
              <span>Paste a video or playlist link. Cookies work for private or age-restricted tracks.</span>
            </span>
            <ChevronRight size={18} />
          </button>
        ) : null}
      </div>

      <p className="import-tip">
        <Info size={14} />
        <span>
          {capabilities.youtube === false
            ? 'Songs are copied into ENHAPLAYER’s on-device library so they keep playing offline. Supported formats include MP3, M4A, FLAC, OGG, OPUS and WAV.'
            : 'You can also drag and drop audio files or folders anywhere in this window. Supported formats include MP3, M4A, FLAC, OGG, OPUS and WAV.'}
        </span>
      </p>
    </Modal>
  );
}

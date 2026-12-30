import { Copy, Minus, Square, X } from 'lucide-react';
import iconUrl from '../assets/icon.svg';
import { api } from '../lib/api.js';

export function TitleBar({ maximized }) {
  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <img src={iconUrl} alt="" className="titlebar-icon" draggable={false} />
        <span className="titlebar-name">ENHAPLAYER</span>
        <span className="titlebar-sep" aria-hidden="true" />
        <span className="titlebar-tag">Music</span>
      </div>
      <div className="window-controls">
        <button
          type="button"
          className="window-btn"
          aria-label="Minimize"
          title="Minimize"
          onClick={() => api.win.minimize()}
        >
          <Minus size={16} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          className="window-btn"
          aria-label={maximized ? 'Restore' : 'Maximize'}
          title={maximized ? 'Restore' : 'Maximize'}
          onClick={() => api.win.toggleMaximize()}
        >
          {maximized ? <Copy size={13} strokeWidth={1.8} className="restore-icon" /> : <Square size={13} strokeWidth={1.8} />}
        </button>
        <button
          type="button"
          className="window-btn window-close"
          aria-label="Close"
          title="Close"
          onClick={() => api.win.close()}
        >
          <X size={16} strokeWidth={1.8} />
        </button>
      </div>
    </header>
  );
}

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cx } from '../lib/format.js';

/**
 * Accessible-ish base dialog rendered in a portal. Escape and backdrop clicks
 * call the latest onClose handler; focus returns to the opener on unmount.
 */
export function Modal({ title, description, icon: Icon, onClose, children, footer, size = 'md' }) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement;
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (onCloseRef.current) onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      if (previous && typeof previous.focus === 'function') {
        try {
          previous.focus();
        } catch {
          /* opener may be gone */
        }
      }
    };
  }, []);

  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && onCloseRef.current) onCloseRef.current();
      }}
    >
      <div className={cx('modal', `modal-${size}`)} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div className="modal-head-text">
            {Icon ? (
              <span className="modal-icon">
                <Icon size={18} />
              </span>
            ) : null}
            <div>
              <h2>{title}</h2>
              {description ? <p>{description}</p> : null}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close dialog"
            onClick={() => onCloseRef.current && onCloseRef.current()}
          >
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}

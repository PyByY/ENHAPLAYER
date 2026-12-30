import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { cx } from '../lib/format.js';

/**
 * Small popover menu rendered in a portal so it is never clipped by cards or
 * scroll containers. Items: { label, icon, onClick, danger, disabled } or
 * { separator: true }.
 */
export function Menu({ items, trigger, label = 'More options', className = '', align = 'end' }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const updatePosition = useCallback(() => {
    const el = buttonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = 224;
    const height = itemsRef.current.reduce((sum, item) => sum + (item.separator ? 9 : 36), 14);
    let left = align === 'end' ? rect.right - width : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - height - 6);
    }
    setPosition((prev) =>
      prev.top === top && prev.left === left && prev.width === width ? prev : { top, left, width }
    );
  }, [align]);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (buttonRef.current && buttonRef.current.contains(event.target)) return;
      if (menuRef.current && menuRef.current.contains(event.target)) return;
      setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        if (buttonRef.current) buttonRef.current.focus();
      }
    };
    const onScroll = (event) => {
      if (menuRef.current && menuRef.current.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, updatePosition]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={cx('icon-btn menu-trigger', open && 'is-active', className)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        {trigger || <MoreHorizontal size={18} />}
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              className="menu"
              role="menu"
              style={{ top: position.top, left: position.left, width: position.width }}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
            >
              {items.map((item, index) => {
                if (item.separator) {
                  return <div key={`separator-${index}`} className="menu-separator" role="separator" />;
                }
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    className={cx('menu-item', item.danger && 'is-danger')}
                    disabled={item.disabled}
                    onClick={() => {
                      setOpen(false);
                      if (item.onClick) item.onClick();
                    }}
                  >
                    {Icon ? <Icon size={15} /> : null}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>,
            document.body
          )
        : null}
    </>
  );
}

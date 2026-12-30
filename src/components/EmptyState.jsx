import { cx } from '../lib/format.js';

export function EmptyState({ icon: Icon, title, text, children, compact = false, tone = 'default' }) {
  return (
    <div className={cx('empty-state', compact && 'is-compact', `tone-${tone}`)}>
      {Icon ? (
        <div className="empty-icon">
          <Icon size={compact ? 24 : 30} strokeWidth={1.6} />
        </div>
      ) : null}
      <h3>{title}</h3>
      {text ? <p>{text}</p> : null}
      {children ? <div className="empty-actions">{children}</div> : null}
    </div>
  );
}

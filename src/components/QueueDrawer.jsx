import { Heart, ListMusic, X } from 'lucide-react';
import { Cover } from './Cover.jsx';
import { api } from '../lib/api.js';
import { cx, formatTime } from '../lib/format.js';

function QueueRow({ entry, ctx }) {
  const { track, index } = entry;
  const { player } = ctx;
  const isCurrent = index === player.index;
  const isPlaying = isCurrent && player.isPlaying;

  return (
    <div
      className={cx('queue-row', isCurrent && 'is-current')}
      role="button"
      tabIndex={0}
      data-testid="queue-item"
      onClick={() => player.jumpTo(index)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          player.jumpTo(index);
        }
      }}
    >
      <span className="queue-row-index">
        {isPlaying ? (
          <span className="eq" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        ) : (
          index + 1
        )}
      </span>
      <Cover track={track} className="queue-row-cover" />
      <div className="queue-row-main">
        <span className="queue-row-title">{track.title}</span>
        <span className="queue-row-artist">{track.artist}</span>
      </div>
      <span className="queue-row-time">{formatTime(track.duration)}</span>
      <button
        type="button"
        className="icon-btn icon-btn-sm queue-row-remove"
        aria-label={`Remove ${track.title} from queue`}
        title="Remove from queue"
        onClick={(event) => {
          event.stopPropagation();
          player.removeFromQueue(index);
        }}
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function QueueDrawer({ ctx, open, onClose }) {
  const { player, trackMap } = ctx;
  const entries = player.queue
    .map((id, index) => ({ id, index, track: trackMap.get(id) }))
    .filter((entry) => entry.track);
  const currentEntry = entries.find((entry) => entry.index === player.index) || null;
  const upcoming = entries.filter((entry) => entry.index > player.index);

  const toggleFavorite = async () => {
    if (!currentEntry) return;
    try {
      await api.library.toggleFavorite(currentEntry.track.id);
    } catch (err) {
      ctx.toast(err.message || 'Could not update favorites.', 'error');
    }
  };

  return (
    <aside
      className={cx('queue-drawer', open && 'is-open')}
      aria-label="Play queue"
      aria-hidden={!open}
      data-testid="queue-drawer"
    >
      <div className="queue-head">
        <div>
          <span className="eyebrow">Playback</span>
          <h2>Queue</h2>
        </div>
        <button type="button" className="icon-btn" aria-label="Close queue" title="Close queue" onClick={onClose}>
          <X size={18} />
        </button>
      </div>

      {currentEntry ? (
        <div className="queue-now">
          <Cover track={currentEntry.track} className="queue-now-cover" />
          <div className="queue-now-main">
            <span className="queue-now-label">Now playing</span>
            <span className="queue-now-title">{currentEntry.track.title}</span>
            <span className="queue-now-artist">{currentEntry.track.artist}</span>
          </div>
          <button
            type="button"
            className={cx('icon-btn', currentEntry.track.favorite && 'is-liked')}
            aria-label={currentEntry.track.favorite ? 'Remove from favorites' : 'Add to favorites'}
            title={currentEntry.track.favorite ? 'Remove from favorites' : 'Add to favorites'}
            onClick={toggleFavorite}
          >
            <Heart size={17} fill={currentEntry.track.favorite ? 'currentColor' : 'none'} />
          </button>
        </div>
      ) : null}

      <div className="queue-subhead">
        <span>
          Up next{upcoming.length ? ` · ${upcoming.length}` : ''}
        </span>
        {upcoming.length > 0 ? (
          <button type="button" className="link-btn" onClick={player.clearUpcoming}>
            Clear
          </button>
        ) : null}
      </div>

      <div className="queue-list">
        {upcoming.length > 0 ? (
          upcoming.map((entry) => <QueueRow key={`${entry.id}-${entry.index}`} entry={entry} ctx={ctx} />)
        ) : (
          <div className="queue-empty">
            <div className="queue-empty-icon">
              <ListMusic size={22} strokeWidth={1.6} />
            </div>
            <p className="queue-empty-title">{currentEntry ? 'Nothing up next' : 'Your queue is empty'}</p>
            <p className="queue-empty-text">
              {currentEntry
                ? 'Use “Play next” or “Add to queue” on any song to line it up here.'
                : 'Pick a song, album or playlist and it will start playing right away.'}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}

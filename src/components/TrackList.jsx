import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CircleMinus,
  GripVertical,
  Heart,
  ListEnd,
  ListPlus,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { Cover } from './Cover.jsx';
import { Menu } from './Menu.jsx';
import { api } from '../lib/api.js';
import { cx, formatTime } from '../lib/format.js';

function Equalizer() {
  return (
    <span className="eq" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/**
 * The workhorse song list. Clicking a row plays it; a hover play button and
 * favorite / add-to-playlist / options buttons keep every action one click away.
 */
export function TrackList({
  tracks,
  ctx,
  showAlbum = true,
  numberMode = 'index',
  sortable = false,
  onReorder = null,
  onRemoveFromPlaylist = null,
  showHeader = true,
}) {
  const { player } = ctx;
  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);
  const draggedAtRef = useRef(0);
  const ids = tracks.map((track) => track.id);

  const playTrack = (track) => {
    if (Date.now() - draggedAtRef.current < 250) return;
    if (player.currentId === track.id) {
      player.togglePlay();
      return;
    }
    player.playTracks(ids, track.id);
  };

  const toggleFavorite = async (track) => {
    try {
      await api.library.toggleFavorite(track.id);
    } catch (err) {
      ctx.toast(err.message || 'Could not update favorites.', 'error');
    }
  };

  const endDrag = () => {
    draggedAtRef.current = Date.now();
    setDragIndex(null);
    setOverIndex(null);
  };

  const menuFor = (track, index) => {
    const items = [
      { label: 'Play', icon: Play, onClick: () => playTrack(track) },
      {
        label: 'Play next',
        icon: ListPlus,
        onClick: () => {
          player.playNext(track.id);
          ctx.toast(`“${track.title}” will play next.`, 'info');
        },
      },
      {
        label: 'Add to queue',
        icon: ListEnd,
        onClick: () => {
          player.addToQueue(track.id);
          ctx.toast(`Added “${track.title}” to the queue.`, 'info');
        },
      },
      { label: 'Add to playlist', icon: Plus, onClick: () => ctx.openAddToPlaylist([track.id]) },
    ];
    const extras = [];
    if (onRemoveFromPlaylist) {
      extras.push({
        label: 'Remove from this playlist',
        icon: CircleMinus,
        onClick: () => onRemoveFromPlaylist(track),
      });
    }
    if (sortable && onReorder) {
      extras.push({
        label: 'Move up',
        icon: ArrowUp,
        disabled: index === 0,
        onClick: () => onReorder(index, index - 1),
      });
      extras.push({
        label: 'Move down',
        icon: ArrowDown,
        disabled: index === tracks.length - 1,
        onClick: () => onReorder(index, index + 1),
      });
    }
    if (extras.length) items.push({ separator: true }, ...extras);
    items.push(
      { separator: true },
      {
        label: 'Remove from library',
        icon: Trash2,
        danger: true,
        onClick: () => ctx.openRemoveTrack(track),
      }
    );
    return items;
  };

  return (
    <div className={cx('track-table', sortable && 'is-sortable', !showAlbum && 'no-album')}>
      {showHeader ? (
        <div className="track-head" aria-hidden="true">
          {sortable ? <span /> : null}
          <span />
          <span />
          <span className="track-head-title">Title</span>
          {showAlbum ? <span>Album</span> : null}
          <span />
          <span className="track-head-time">Time</span>
        </div>
      ) : null}
      <div className="track-list" role="list">
        {tracks.map((track, index) => {
        const isCurrent = player.currentId === track.id;
        const isPlaying = isCurrent && player.isPlaying;
        const number = numberMode === 'track' ? track.trackNumber || index + 1 : index + 1;
        const dropClass =
          dragIndex !== null && overIndex === index && dragIndex !== index
            ? dragIndex < index
              ? 'drop-below'
              : 'drop-above'
            : '';

        return (
          <div
            key={`${track.id}-${index}`}
            className={cx(
              'track-row',
              !showAlbum && 'no-album',
              sortable && 'is-sortable',
              isCurrent && 'is-current',
              isPlaying && 'is-playing',
              dragIndex === index && 'is-dragging',
              dropClass
            )}
            role="button"
            tabIndex={0}
            draggable={sortable}
            data-track-id={track.id}
            data-testid="track-row"
            onClick={() => playTrack(track)}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                playTrack(track);
              }
            }}
            onDragStart={(event) => {
              if (!sortable) return;
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', String(index));
              draggedAtRef.current = Date.now();
              setDragIndex(index);
              setOverIndex(index);
            }}
            onDragOver={(event) => {
              if (!sortable || dragIndex === null) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              if (overIndex !== index) setOverIndex(index);
            }}
            onDrop={(event) => {
              if (!sortable || dragIndex === null) return;
              event.preventDefault();
              const target = overIndex === null ? index : overIndex;
              if (target !== dragIndex && onReorder) onReorder(dragIndex, target);
              endDrag();
            }}
            onDragEnd={endDrag}
          >
            {sortable ? (
              <span className="drag-handle" aria-hidden="true" title="Drag to reorder">
                <GripVertical size={16} />
              </span>
            ) : null}

            <div className="track-index">
              {isCurrent && isPlaying ? <Equalizer /> : <span className="track-num">{String(number).padStart(2, '0')}</span>}
              <span className="track-index-play" aria-hidden="true">
                <Play size={15} fill="currentColor" className="play-offset" />
              </span>
            </div>

            <Cover track={track} className="track-cover" />

            <div className="track-main">
              <div className="track-title-line">
                <span className="track-title">{track.title}</span>
                {track.source === 'youtube' ? (
                  <span className="badge-source" title="Downloaded from YouTube">
                    YT
                  </span>
                ) : null}
                {track.missing ? (
                  <span className="badge-missing" title="This file is no longer at its original location">
                    <AlertTriangle size={11} /> Missing
                  </span>
                ) : null}
              </div>
              <span className="track-artist">{track.artist}</span>
            </div>

            {showAlbum ? (
              <div className="track-album" title={track.album}>
                {track.album}
              </div>
            ) : null}

            <div className="track-actions">
              <button
                type="button"
                className={cx('icon-btn icon-btn-sm track-action track-heart', track.favorite && 'is-liked')}
                aria-label={track.favorite ? `Remove ${track.title} from favorites` : `Add ${track.title} to favorites`}
                title={track.favorite ? 'Remove from favorites' : 'Add to favorites'}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleFavorite(track);
                }}
              >
                <Heart size={16} fill={track.favorite ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn-sm track-action track-add"
                aria-label={`Add ${track.title} to a playlist`}
                title="Add to playlist"
                onClick={(event) => {
                  event.stopPropagation();
                  ctx.openAddToPlaylist([track.id]);
                }}
              >
                <Plus size={17} />
              </button>
              <Menu items={menuFor(track, index)} label={`More options for ${track.title}`} />
            </div>

            <div className="track-duration" title={`${formatTime(track.duration)}`}>
              {formatTime(track.duration)}
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}

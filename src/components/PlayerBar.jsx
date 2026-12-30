import {
  Heart,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Cover } from './Cover.jsx';
import { api } from '../lib/api.js';
import { cx, formatTime } from '../lib/format.js';

export function PlayerBar({ ctx }) {
  const { player } = ctx;
  const track = player.currentTrack;
  const hasTrack = Boolean(track);
  const duration = Number(player.duration || (track && track.duration) || 0);
  const current = Math.min(Number(player.currentTime) || 0, duration || 0);
  const progress = duration > 0 ? Math.max(0, Math.min(100, (current / duration) * 100)) : 0;
  const volumeValue = player.muted ? 0 : player.volume;
  const VolumeIcon = player.muted || player.volume === 0 ? VolumeX : player.volume < 0.5 ? Volume1 : Volume2;
  const queueCount = player.queue.length;
  const atEnd = queueCount > 0 && player.index >= queueCount - 1;
  const nextDisabled = !hasTrack || (atEnd && player.repeat !== 'all');
  const upcoming = Math.max(0, queueCount - player.index - 1);

  const toggleFavorite = async () => {
    if (!track) return;
    try {
      await api.library.toggleFavorite(track.id);
    } catch (err) {
      ctx.toast(err.message || 'Could not update favorites.', 'error');
    }
  };

  return (
    <footer className="playerbar" data-testid="playerbar">
      <div className="player-track">
        {track ? (
          <Cover track={track} className="player-cover" />
        ) : (
          <div className="cover player-cover cover-placeholder" aria-hidden="true">
            <div className="cover-fallback">
              <ListMusic size={22} strokeWidth={1.6} />
            </div>
          </div>
        )}
        <div className="player-track-info">
          <div className="player-title-line">
            <span className="player-title" title={track ? track.title : 'Nothing playing'}>
              {track ? track.title : 'Nothing playing'}
            </span>
            {track && track.source === 'youtube' ? <span className="badge-source">YT</span> : null}
          </div>
          <span className="player-artist" title={track ? `${track.artist}${track.album ? ` · ${track.album}` : ''}` : 'Pick a song to get started'}>
            {track ? track.artist : 'Pick a song to get started'}
          </span>
        </div>
        <button
          type="button"
          className={cx('icon-btn player-heart', track && track.favorite && 'is-liked')}
          aria-label={track && track.favorite ? 'Remove from favorites' : 'Add to favorites'}
          title={track && track.favorite ? 'Remove from favorites' : 'Add to favorites'}
          disabled={!hasTrack}
          onClick={toggleFavorite}
          data-testid="player-favorite"
        >
          <Heart size={18} fill={track && track.favorite ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="player-center">
        <div className="player-controls">
          <button
            type="button"
            className={cx('player-toggle', player.shuffle && 'is-active')}
            aria-label="Shuffle"
            aria-pressed={player.shuffle}
            title={player.shuffle ? 'Shuffle on' : 'Shuffle off'}
            disabled={!queueCount}
            onClick={player.toggleShuffle}
          >
            <Shuffle size={17} />
          </button>
          <button
            type="button"
            className="player-skip"
            aria-label="Previous track"
            title="Previous"
            disabled={!hasTrack}
            onClick={player.previous}
            data-testid="player-prev"
          >
            <SkipBack size={21} fill="currentColor" />
          </button>
          <button
            type="button"
            className="player-play"
            aria-label={player.isPlaying ? 'Pause' : 'Play'}
            title={player.isPlaying ? 'Pause' : 'Play'}
            disabled={!hasTrack}
            onClick={player.togglePlay}
            data-testid="player-play"
          >
            {player.isPlaying ? (
              <Pause size={21} fill="currentColor" />
            ) : (
              <Play size={21} fill="currentColor" className="play-offset" />
            )}
          </button>
          <button
            type="button"
            className="player-skip"
            aria-label="Next track"
            title="Next"
            disabled={nextDisabled}
            onClick={player.next}
            data-testid="player-next"
          >
            <SkipForward size={21} fill="currentColor" />
          </button>
          <button
            type="button"
            className={cx('player-toggle', player.repeat !== 'off' && 'is-active')}
            aria-label={`Repeat: ${player.repeat === 'off' ? 'off' : player.repeat === 'all' ? 'all' : 'one'}`}
            title={
              player.repeat === 'off'
                ? 'Repeat off'
                : player.repeat === 'all'
                  ? 'Repeat all'
                  : 'Repeat one'
            }
            disabled={!queueCount}
            onClick={player.cycleRepeat}
          >
            {player.repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
          </button>
        </div>
        <div className="player-seek">
          <span className="time time-current" data-testid="player-time">
            {formatTime(current)}
          </span>
          <input
            type="range"
            className="slider seek-slider"
            min="0"
            max={duration > 0 ? duration : 1}
            step="0.1"
            value={duration > 0 ? current : 0}
            style={{ '--fill': `${progress}%` }}
            onChange={(event) => player.seek(Number(event.target.value))}
            disabled={!hasTrack || duration <= 0}
            aria-label="Seek"
          />
          <span className="time time-total">{formatTime(duration)}</span>
        </div>
      </div>

      <div className="player-right">
        <button
          type="button"
          className={cx('player-toggle queue-toggle', ctx.queueOpen && 'is-active')}
          aria-label="Queue"
          aria-pressed={ctx.queueOpen}
          title="Queue"
          onClick={() => ctx.setQueueOpen((open) => !open)}
          data-testid="queue-toggle"
        >
          <ListMusic size={18} />
          {upcoming > 0 ? <span className="queue-badge">{upcoming}</span> : null}
        </button>
        <div className="player-volume">
          <button
            type="button"
            className="player-toggle"
            aria-label={player.muted ? 'Unmute' : 'Mute'}
            title={player.muted ? 'Unmute' : 'Mute'}
            onClick={player.toggleMute}
          >
            <VolumeIcon size={18} />
          </button>
          <input
            type="range"
            className="slider volume-slider"
            min="0"
            max="1"
            step="0.01"
            value={volumeValue}
            style={{ '--fill': `${Math.round(volumeValue * 100)}%` }}
            onChange={(event) => player.setVolume(Number(event.target.value))}
            aria-label="Volume"
          />
        </div>
      </div>
    </footer>
  );
}

import { useEffect, useState } from 'react';
import { AlertTriangle, Disc3, ListMusic, Music2, UserRound } from 'lucide-react';
import { cx, hueFor } from '../lib/format.js';
import { trackCoverSrc } from '../lib/media.js';

const ICONS = {
  track: Music2,
  album: Disc3,
  artist: UserRound,
  playlist: ListMusic,
};

/**
 * Square artwork. Uses cached cover art (media:// on desktop, blob URLs on
 * mobile/web) when available, otherwise falls back to a seeded gradient.
 */
export function Cover({
  track,
  title,
  seed,
  kind = 'track',
  className = '',
  rounded,
  icon: IconOverride,
  alt = '',
}) {
  const [failed, setFailed] = useState(false);
  const source = trackCoverSrc(track);

  useEffect(() => {
    setFailed(false);
  }, [track && track.id, track && track.hasCover, track && track.coverUrl]);

  const fallbackSeed = seed || title || (track && (track.album || track.title || track.artist)) || 'enhaplayer';
  const hue = hueFor(fallbackSeed);
  const FallbackIcon = IconOverride || ICONS[kind] || Music2;
  const initial = String(title || (track && (track.artist || track.album)) || '?').trim().charAt(0).toUpperCase() || '?';
  const showInitial = kind === 'artist';
  const showImage = Boolean(source && !failed);

  return (
    <div
      className={cx('cover', `cover-${kind}`, rounded === false && 'cover-flat', className)}
      style={{ '--h': hue }}
    >
      {showImage ? (
        <img
          src={source}
          alt={alt}
          draggable={false}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="cover-fallback" aria-hidden="true">
          {showInitial ? (
            <span className="cover-initial">{initial}</span>
          ) : (
            <FallbackIcon className="cover-icon" strokeWidth={1.5} />
          )}
          {track && track.missing ? (
            <span className="cover-missing" title="File not found">
              <AlertTriangle size={12} />
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

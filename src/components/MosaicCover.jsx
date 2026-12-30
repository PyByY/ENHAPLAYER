import { ListMusic, Music2 } from 'lucide-react';
import { cx, hueFor } from '../lib/format.js';
import { Cover } from './Cover.jsx';

/**
 * Playlist artwork: a 2x2 collage of the first four tracks. Gaps are filled
 * with tinted placeholders so 2- and 3-track playlists still look composed.
 */
export function MosaicCover({ tracks = [], seed, className = '' }) {
  const tiles = tracks.slice(0, 4);
  if (!tiles.length) {
    return (
      <div className={cx('mosaic', 'mosaic-empty', className)} style={{ '--h': hueFor(seed || 'playlist') }}>
        <div className="cover-fallback">
          <ListMusic className="cover-icon" strokeWidth={1.5} />
        </div>
      </div>
    );
  }
  const placeholders = tiles.length === 1 ? 0 : 4 - tiles.length;
  return (
    <div className={cx('mosaic', tiles.length === 1 && 'mosaic-single', className)}>
      {tiles.map((track) => (
        <Cover key={track.id} track={track} kind="track" className="mosaic-tile" />
      ))}
      {Array.from({ length: placeholders }).map((_, index) => (
        <div
          key={`placeholder-${index}`}
          className="mosaic-placeholder"
          style={{ '--h': (hueFor(seed || 'playlist') + index * 38) % 360 }}
          aria-hidden="true"
        >
          <Music2 size={18} strokeWidth={1.5} />
        </div>
      ))}
    </div>
  );
}

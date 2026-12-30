import { useEffect, useState } from 'react';
import { Music2 } from 'lucide-react';
import { cx, hueFor } from '../lib/format.js';

/** Remote thumbnail used for YouTube previews and download queue entries. */
export function Thumb({ src, alt = '', className = '', seed = 'youtube' }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div className={cx('thumb', className)} style={{ '--h': hueFor(seed) }}>
      {src && !failed ? (
        <img src={src} alt={alt} draggable={false} loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <div className="thumb-fallback" aria-hidden="true">
          <Music2 size={18} strokeWidth={1.6} />
        </div>
      )}
    </div>
  );
}

import { useMemo } from 'react';
import { Heart, Music2, Search } from 'lucide-react';
import { EmptyState } from '../components/EmptyState.jsx';
import { TrackList } from '../components/TrackList.jsx';
import { ToolbarPlayButtons, sortTracks } from './SongsPage.jsx';
import { formatTotalDuration, pluralize, totalDuration } from '../lib/format.js';
import { searchTracks } from '../lib/library.js';

export function FavoritesPage({ ctx }) {
  const { favorites, search } = ctx;
  const filtered = useMemo(() => {
    const list = searchTracks(favorites, search);
    return sortTracks(list, 'recent');
  }, [favorites, search]);
  const total = totalDuration(filtered);

  return (
    <div className="page favorites-page">
      <section className="detail-hero favorites-hero">
        <div className="fav-art" aria-hidden="true">
          <Heart size={72} fill="currentColor" strokeWidth={1.2} />
        </div>
        <div className="detail-info">
          <span className="eyebrow">Collection</span>
          <h1>Liked Songs</h1>
          <p className="detail-meta">
            {pluralize(favorites.length, 'song')}
            {favorites.length ? ` · ${formatTotalDuration(totalDuration(favorites))}` : ''}
          </p>
          <p className="detail-desc">
            Every song you’ve tapped the heart on, gathered in one quiet corner of your library.
          </p>
          {favorites.length ? (
            <div className="detail-actions">
              <ToolbarPlayButtons tracks={filtered.length ? filtered : favorites} ctx={ctx} />
            </div>
          ) : null}
        </div>
      </section>

      {favorites.length ? (
        <>
          <div className="page-toolbar compact">
            <div className="toolbar-info">
              <span className="toolbar-count">
                {search ? `${filtered.length} of ${pluralize(favorites.length, 'song')}` : pluralize(filtered.length, 'song')}
              </span>
              {filtered.length ? (
                <>
                  <span className="toolbar-dot">·</span>
                  <span>{formatTotalDuration(total)}</span>
                </>
              ) : null}
              {search ? (
                <button type="button" className="toolbar-chip" onClick={ctx.clearSearch} title="Clear search">
                  “{search}”
                </button>
              ) : null}
            </div>
          </div>
          {filtered.length ? (
            <div className="panel track-panel">
              <TrackList tracks={filtered} ctx={ctx} />
            </div>
          ) : (
            <div className="panel empty-panel">
              <EmptyState
                icon={Search}
                title={`No liked songs match “${search}”`}
                text="Try another search, or clear it to see all of your liked songs."
              >
                <button type="button" className="btn btn-secondary" onClick={ctx.clearSearch}>
                  Clear search
                </button>
              </EmptyState>
            </div>
          )}
        </>
      ) : (
        <div className="panel empty-panel">
          <EmptyState
            icon={Heart}
            tone="accent"
            title="No liked songs yet"
            text="Tap the heart on any song — in your library or while it’s playing — and it will appear here."
          >
            <button type="button" className="btn btn-primary" onClick={() => ctx.navigateRoot({ view: 'songs' })}>
              <Music2 size={16} />
              Browse songs
            </button>
          </EmptyState>
        </div>
      )}
    </div>
  );
}

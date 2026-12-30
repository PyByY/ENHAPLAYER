import { useMemo, useState } from 'react';
import { ArrowDownToLine, FolderOpen, Music2, Play, Search, Shuffle } from 'lucide-react';
import { EmptyState } from '../components/EmptyState.jsx';
import { TrackList } from '../components/TrackList.jsx';
import { formatTotalDuration, pluralize, totalDuration } from '../lib/format.js';
import { searchTracks } from '../lib/library.js';

const SORTS = [
  { id: 'recent', label: 'Recently added' },
  { id: 'title', label: 'Title A–Z' },
  { id: 'artist', label: 'Artist A–Z' },
  { id: 'album', label: 'Album A–Z' },
  { id: 'duration', label: 'Duration' },
  { id: 'plays', label: 'Most played' },
];

export function sortTracks(list, sort) {
  const copy = [...list];
  if (sort === 'title') copy.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === 'artist') {
    copy.sort(
      (a, b) =>
        a.artist.localeCompare(b.artist) ||
        a.album.localeCompare(b.album) ||
        (a.trackNumber || 999) - (b.trackNumber || 999)
    );
  } else if (sort === 'album') {
    copy.sort(
      (a, b) =>
        a.album.localeCompare(b.album) ||
        (a.trackNumber || 999) - (b.trackNumber || 999) ||
        a.title.localeCompare(b.title)
    );
  } else if (sort === 'duration') {
    copy.sort((a, b) => a.duration - b.duration || a.title.localeCompare(b.title));
  } else if (sort === 'plays') {
    copy.sort((a, b) => (b.playCount || 0) - (a.playCount || 0) || a.title.localeCompare(b.title));
  } else {
    copy.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0) || a.title.localeCompare(b.title));
  }
  return copy;
}

export function ToolbarPlayButtons({ tracks, ctx }) {
  const playAll = () => {
    if (!tracks.length) return;
    ctx.player.playTracks(
      tracks.map((track) => track.id),
      tracks[0].id
    );
  };
  const shuffleAll = () => {
    if (!tracks.length) return;
    const pick = tracks[Math.floor(Math.random() * tracks.length)];
    ctx.player.playTracks(
      tracks.map((track) => track.id),
      pick.id,
      { shuffle: true }
    );
  };
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={playAll} disabled={!tracks.length}>
        <Play size={14} fill="currentColor" className="play-offset" />
        Play all
      </button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={shuffleAll} disabled={!tracks.length}>
        <Shuffle size={14} />
        Shuffle
      </button>
    </>
  );
}

export function SongsPage({ ctx }) {
  const [sort, setSort] = useState('recent');
  const { library, search } = ctx;
  const sorted = useMemo(() => {
    const filtered = searchTracks(library.tracks, search);
    return sortTracks(filtered, sort);
  }, [library.tracks, search, sort]);

  const hasAny = library.tracks.length > 0;
  const total = totalDuration(sorted);

  return (
    <div className="page songs-page">
      {hasAny ? (
        <>
          <div className="page-toolbar">
            <div className="toolbar-info">
              <span className="toolbar-count">
                {search ? `${sorted.length} of ${pluralize(library.tracks.length, 'song')}` : pluralize(sorted.length, 'song')}
              </span>
              {sorted.length ? (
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
            <div className="toolbar-actions">
              <label className="select-wrap">
                <span className="sr-only">Sort songs</span>
                <select
                  className="select"
                  value={sort}
                  onChange={(event) => setSort(event.target.value)}
                  aria-label="Sort songs"
                >
                  {SORTS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <ToolbarPlayButtons tracks={sorted} ctx={ctx} />
            </div>
          </div>

          {sorted.length ? (
            <div className="panel track-panel">
              <TrackList tracks={sorted} ctx={ctx} />
            </div>
          ) : (
            <div className="panel empty-panel">
              <EmptyState
                icon={Search}
                title={`No songs match “${search}”`}
                text="Try a different title, artist or album — or clear the search to see everything again."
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
            icon={Music2}
            title="Your library is waiting"
            text="Import songs from your computer or download a video or playlist from YouTube. ENHAPLAYER keeps everything in one tidy, easy-to-browse place."
          >
            <button type="button" className="btn btn-primary" onClick={ctx.openImport}>
              <FolderOpen size={16} />
              Import music
            </button>
            <button type="button" className="btn btn-secondary" onClick={ctx.openYouTube}>
              <ArrowDownToLine size={16} />
              Add from YouTube
            </button>
          </EmptyState>
        </div>
      )}
    </div>
  );
}

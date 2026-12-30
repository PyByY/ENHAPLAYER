import { ListMusic, Music2, Pencil, Trash2 } from 'lucide-react';
import { BackButton, MissingDetail, PlayShuffle } from '../components/DetailBits.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { MosaicCover } from '../components/MosaicCover.jsx';
import { TrackList } from '../components/TrackList.jsx';
import { api } from '../lib/api.js';
import { formatDate, formatTotalDuration, pluralize, totalDuration } from '../lib/format.js';
import { getPlaylistMosaic, getPlaylistTracks } from '../lib/library.js';

export function PlaylistDetailPage({ ctx, route }) {
  const playlist = ctx.library.playlists.find((item) => item.id === route.id);

  if (!playlist) {
    return (
      <MissingDetail
        ctx={ctx}
        kind="playlist"
        icon={ListMusic}
        onBack={() => ctx.navigateRoot({ view: 'playlists' })}
      />
    );
  }

  const tracks = getPlaylistTracks(playlist, ctx.trackMap);
  const mosaic = getPlaylistMosaic(playlist, ctx.trackMap, 4);
  const duration = totalDuration(tracks);

  const reorder = (from, to) => {
    api.playlists.reorder(playlist.id, from, to).catch((err) => {
      ctx.toast(err.message || 'Could not reorder this playlist.', 'error');
    });
  };

  const removeFromPlaylist = (track) => {
    api.playlists.removeTrack(playlist.id, track.id).catch((err) => {
      ctx.toast(err.message || 'Could not remove that song from the playlist.', 'error');
    });
  };

  return (
    <div className="page detail-page playlist-detail-page">
      <BackButton ctx={ctx} />

      <section className="detail-hero playlist-hero">
        <MosaicCover tracks={mosaic} seed={playlist.name} className="detail-cover mosaic-detail" />
        <div className="detail-info">
          <span className="eyebrow">Playlist</span>
          <h1>{playlist.name}</h1>
          <p className="detail-meta">
            <span>{pluralize(tracks.length, 'song')}</span>
            {tracks.length ? (
              <>
                <span className="meta-dot">·</span>
                <span>{formatTotalDuration(duration)}</span>
              </>
            ) : null}
            <span className="meta-dot">·</span>
            <span>Created {formatDate(playlist.createdAt)}</span>
          </p>
          <div className="detail-actions">
            <PlayShuffle tracks={tracks} ctx={ctx} />
            <button
              type="button"
              className="btn btn-secondary btn-lg detail-extra-btn"
              onClick={() => ctx.openRenamePlaylist(playlist)}
              data-testid="playlist-rename"
            >
              <Pencil size={15} />
              Rename
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-lg detail-extra-btn danger-text"
              onClick={() =>
                ctx.openDeletePlaylist(playlist, () => ctx.navigateRoot({ view: 'playlists' }))
              }
              data-testid="playlist-delete"
            >
              <Trash2 size={15} />
              Delete
            </button>
          </div>
        </div>
      </section>

      {tracks.length ? (
        <>
          <div className="playlist-hint">
            <span className="drag-hint-icon" aria-hidden="true">
              <ListMusic size={14} />
            </span>
            Drag the handle beside a song to reorder it. Use the ••• menu for more options.
          </div>
          <div className="panel track-panel">
            <TrackList
              tracks={tracks}
              ctx={ctx}
              sortable
              onReorder={reorder}
              onRemoveFromPlaylist={removeFromPlaylist}
            />
          </div>
        </>
      ) : (
        <div className="panel empty-panel">
          <EmptyState
            icon={ListMusic}
            title="This playlist is empty"
            text="Head to your songs and use the + button or the ••• menu on any track to add it to this playlist."
          >
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => ctx.navigateRoot({ view: 'songs' })}
            >
              <Music2 size={16} />
              Browse songs
            </button>
          </EmptyState>
        </div>
      )}
    </div>
  );
}

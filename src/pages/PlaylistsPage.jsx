import { ListMusic, Plus } from 'lucide-react';
import { PlaylistCard } from '../components/Cards.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { pluralize } from '../lib/format.js';

export function PlaylistsPage({ ctx }) {
  const playlists = ctx.playlists;
  const totalTracks = playlists.reduce((sum, playlist) => sum + playlist.trackIds.length, 0);

  return (
    <div className="page playlists-page">
      <div className="page-toolbar">
        <div className="toolbar-info">
          <span className="toolbar-count">{pluralize(playlists.length, 'playlist')}</span>
          {playlists.length ? (
            <>
              <span className="toolbar-dot">·</span>
              <span>{pluralize(totalTracks, 'song')} across your playlists</span>
            </>
          ) : null}
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => ctx.openCreatePlaylist((playlist) => ctx.openPlaylist(playlist.id))}
            data-testid="new-playlist"
          >
            <Plus size={15} />
            New playlist
          </button>
        </div>
      </div>

      {playlists.length ? (
        <div className="card-grid playlist-grid">
          {playlists.map((playlist) => (
            <PlaylistCard key={playlist.id} playlist={playlist} ctx={ctx} />
          ))}
        </div>
      ) : (
        <div className="panel empty-panel">
          <EmptyState
            icon={ListMusic}
            title="No playlists yet"
            text="Playlists are a lovely way to group songs — a slow Sunday morning, a workout, or that one road-trip mix. Make your first one and add songs from anywhere in your library."
          >
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => ctx.openCreatePlaylist((playlist) => ctx.openPlaylist(playlist.id))}
            >
              <Plus size={16} />
              Create a playlist
            </button>
          </EmptyState>
        </div>
      )}
    </div>
  );
}

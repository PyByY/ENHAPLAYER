import { useState } from 'react';
import { Check, ChevronRight, ListMusic, Loader2, Plus } from 'lucide-react';
import { Modal } from './Modal.jsx';
import { MosaicCover } from './MosaicCover.jsx';
import { api } from '../lib/api.js';
import { cx, pluralize } from '../lib/format.js';
import { getPlaylistMosaic, getPlaylistTracks } from '../lib/library.js';

export function PlaylistPickerModal({ picker, ctx, onClose }) {
  const [busyId, setBusyId] = useState(null);
  const tracks = picker.trackIds.map((id) => ctx.trackMap.get(id)).filter(Boolean);
  const trackIds = tracks.map((track) => track.id);
  const playlists = ctx.library.playlists;

  if (!tracks.length) return null;

  const addTo = async (playlist) => {
    if (busyId) return;
    const allPresent = trackIds.every((id) => playlist.trackIds.includes(id));
    if (allPresent) {
      ctx.toast(`Already in “${playlist.name}”.`, 'info');
      onClose();
      return;
    }
    setBusyId(playlist.id);
    try {
      const result = await api.playlists.addTracks(playlist.id, trackIds);
      ctx.toast(
        `Added ${pluralize(result.added, 'song')} to “${playlist.name}”.`,
        'success'
      );
      onClose();
    } catch (err) {
      ctx.toast(err.message || 'Could not add to that playlist.', 'error');
      setBusyId(null);
    }
  };

  const createNew = () => {
    onClose();
    ctx.openCreatePlaylist(async (playlist) => {
      try {
        const result = await api.playlists.addTracks(playlist.id, trackIds);
        ctx.toast(
          `Added ${pluralize(result.added, 'song')} to “${playlist.name}”.`,
          'success'
        );
      } catch (err) {
        ctx.toast(err.message || 'The playlist was created, but the songs could not be added.', 'error');
      }
    });
  };

  const description =
    tracks.length === 1
      ? `Choose a playlist for “${tracks[0].title}”.`
      : `Choose a playlist for these ${tracks.length} songs.`;

  return (
    <Modal title="Add to playlist" description={description} icon={ListMusic} onClose={onClose} size="sm">
      <div className="picker-list">
        <button type="button" className="picker-row picker-new" onClick={createNew} data-testid="picker-new">
          <span className="picker-new-icon">
            <Plus size={19} />
          </span>
          <span className="picker-row-main">
            <span className="picker-row-title">New playlist…</span>
            <span className="picker-row-sub">Create a playlist and add {tracks.length === 1 ? 'this song' : 'these songs'}</span>
          </span>
          <ChevronRight size={17} />
        </button>

        {playlists.map((playlist) => {
          const allPresent = trackIds.every((id) => playlist.trackIds.includes(id));
          const mosaic = getPlaylistMosaic(playlist, ctx.trackMap, 4);
          const count = getPlaylistTracks(playlist, ctx.trackMap).length;
          return (
            <button
              key={playlist.id}
              type="button"
              className={cx('picker-row', allPresent && 'is-in')}
              onClick={() => addTo(playlist)}
              disabled={Boolean(busyId)}
              data-testid="picker-playlist"
              data-playlist-id={playlist.id}
            >
              <MosaicCover tracks={mosaic} seed={playlist.name} className="picker-mosaic" />
              <span className="picker-row-main">
                <span className="picker-row-title">{playlist.name}</span>
                <span className="picker-row-sub">{pluralize(count, 'song')}</span>
              </span>
              {busyId === playlist.id ? (
                <Loader2 size={17} className="spin" />
              ) : allPresent ? (
                <Check size={17} className="picker-check" />
              ) : (
                <Plus size={17} />
              )}
            </button>
          );
        })}
      </div>
      {!playlists.length ? (
        <p className="picker-hint">You don’t have any playlists yet — create your first one above.</p>
      ) : null}
    </Modal>
  );
}

import { Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { Cover } from './Cover.jsx';
import { MosaicCover } from './MosaicCover.jsx';
import { Menu } from './Menu.jsx';
import { cx, formatTotalDuration, pluralize, totalDuration } from '../lib/format.js';
import { getPlaylistMosaic, getPlaylistTracks } from '../lib/library.js';

function handleCardKey(event, action) {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
}

/* -------------------------------------------------------------------------- */
/* Track card                                                                 */
/* -------------------------------------------------------------------------- */

export function TrackCard({ track, list, ctx, subtitle }) {
  const { player } = ctx;
  const isCurrent = player.currentId === track.id;
  const isPlaying = isCurrent && player.isPlaying;
  const queueList = Array.isArray(list) && list.length ? list : [track];

  const activate = () => {
    if (isCurrent) {
      player.togglePlay();
      return;
    }
    player.playTracks(
      queueList.map((item) => item.id),
      track.id
    );
  };

  return (
    <div
      className={cx('track-card card', isCurrent && 'is-current')}
      role="button"
      tabIndex={0}
      onClick={activate}
      onKeyDown={(event) => handleCardKey(event, activate)}
      title={`${track.title} — ${track.artist}`}
      data-testid="track-card"
    >
      <div className="card-art">
        <Cover track={track} />
        <button
          type="button"
          className={cx('card-play', isCurrent && 'is-visible')}
          aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          onClick={(event) => {
            event.stopPropagation();
            activate();
          }}
        >
          {isPlaying ? (
            <Pause size={18} fill="currentColor" />
          ) : (
            <Play size={18} fill="currentColor" className="play-offset" />
          )}
        </button>
      </div>
      <div className="card-meta">
        <span className="card-title">{track.title}</span>
        <span className="card-sub">{subtitle || track.artist}</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Album card                                                                 */
/* -------------------------------------------------------------------------- */

export function AlbumCard({ album, ctx }) {
  const { player } = ctx;
  const inAlbum = album.tracks.some((track) => track.id === player.currentId);
  const isPlaying = inAlbum && player.isPlaying;

  const open = () => ctx.openAlbum(album.key);
  const play = (event) => {
    event.stopPropagation();
    if (inAlbum) {
      player.togglePlay();
      return;
    }
    if (album.tracks.length) player.playTracks(album.tracks.map((track) => track.id), album.tracks[0].id);
  };

  return (
    <div
      className={cx('album-card card', inAlbum && 'is-current')}
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(event) => handleCardKey(event, open)}
      title={`${album.album} — ${album.artist}`}
      data-testid="album-card"
    >
      <div className="card-art">
        <Cover
          track={album.coverTrack}
          kind="album"
          title={album.album}
          seed={`${album.album}${album.artist}`}
        />
        <button
          type="button"
          className={cx('card-play', inAlbum && 'is-visible')}
          aria-label={isPlaying ? `Pause ${album.album}` : `Play ${album.album}`}
          onClick={play}
        >
          {isPlaying ? (
            <Pause size={18} fill="currentColor" />
          ) : (
            <Play size={18} fill="currentColor" className="play-offset" />
          )}
        </button>
      </div>
      <div className="card-meta">
        <span className="card-title">{album.album}</span>
        <span className="card-sub">
          {album.artist}
          {album.year ? ` · ${album.year}` : ''}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Artist card                                                                */
/* -------------------------------------------------------------------------- */

export function ArtistCard({ artist, ctx }) {
  const open = () => ctx.openArtist(artist.key);
  return (
    <div
      className="artist-card card"
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(event) => handleCardKey(event, open)}
      title={artist.name}
      data-testid="artist-card"
    >
      <div className="artist-art">
        <Cover
          track={artist.coverTrack}
          kind="artist"
          title={artist.name}
          seed={artist.name}
          className="artist-cover"
        />
      </div>
      <div className="card-meta is-centered">
        <span className="card-title">{artist.name}</span>
        <span className="card-sub">
          {pluralize(artist.albumKeys.size, 'album')} · {pluralize(artist.tracks.length, 'song')}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Playlist card                                                              */
/* -------------------------------------------------------------------------- */

export function PlaylistCard({ playlist, ctx }) {
  const { player, trackMap } = ctx;
  const mosaic = getPlaylistMosaic(playlist, trackMap, 4);
  const tracks = getPlaylistTracks(playlist, trackMap);
  const duration = totalDuration(tracks);
  const inPlaylist = tracks.some((track) => track.id === player.currentId);
  const isPlaying = inPlaylist && player.isPlaying;

  const open = () => ctx.openPlaylist(playlist.id);
  const play = (event) => {
    event.stopPropagation();
    if (!tracks.length) {
      ctx.toast('This playlist is empty. Add a few songs first.', 'info');
      return;
    }
    if (inPlaylist) {
      player.togglePlay();
      return;
    }
    player.playTracks(
      tracks.map((track) => track.id),
      tracks[0].id
    );
  };

  const menuItems = [
    { label: 'Rename playlist', icon: Pencil, onClick: () => ctx.openRenamePlaylist(playlist) },
    { label: 'Delete playlist', icon: Trash2, danger: true, onClick: () => ctx.openDeletePlaylist(playlist) },
  ];

  return (
    <div
      className={cx('playlist-card card', inPlaylist && 'is-current')}
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(event) => handleCardKey(event, open)}
      title={playlist.name}
      data-testid="playlist-card"
      data-playlist-id={playlist.id}
    >
      <div className="card-art playlist-art">
        <MosaicCover tracks={mosaic} seed={playlist.name} />
        <button
          type="button"
          className={cx('card-play', inPlaylist && 'is-visible')}
          aria-label={isPlaying ? `Pause ${playlist.name}` : `Play ${playlist.name}`}
          onClick={play}
        >
          {isPlaying ? (
            <Pause size={18} fill="currentColor" />
          ) : (
            <Play size={18} fill="currentColor" className="play-offset" />
          )}
        </button>
      </div>
      <div className="playlist-card-foot">
        <div className="card-meta">
          <span className="card-title">{playlist.name}</span>
          <span className="card-sub">
            {pluralize(tracks.length, 'song')}
            {tracks.length ? ` · ${formatTotalDuration(duration)}` : ''}
          </span>
        </div>
        <Menu items={menuItems} label={`Options for ${playlist.name}`} />
      </div>
    </div>
  );
}

import {
  ArrowDownToLine,
  ChevronRight,
  FolderOpen,
  ListMusic,
  Music2,
  Plus,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { Cover } from '../components/Cover.jsx';
import { AlbumCard, PlaylistCard, TrackCard } from '../components/Cards.jsx';
import {
  cx,
  formatTotalDuration,
  greetingForNow,
  pluralize,
  totalDuration,
} from '../lib/format.js';

const FEATURES = [
  {
    key: 'local',
    icon: FolderOpen,
    title: 'Your local library',
    text: 'Import individual songs or whole folders. ENHAPLAYER reads tags, durations and album art automatically, and leaves your files exactly where they are.',
    action: 'Import music',
  },
  {
    key: 'youtube',
    icon: ArrowDownToLine,
    title: 'YouTube, on your terms',
    text: 'Paste a video or playlist link to save audio as MP3, M4A, FLAC or Opus. Add cookies.txt for private, age-restricted or members-only tracks.',
    action: 'Open YouTube importer',
  },
  {
    key: 'playlists',
    icon: ListMusic,
    title: 'Playlists that feel like yours',
    text: 'Build playlists, drag to reorder, favorite what you love, and keep a queue that remembers what’s playing next.',
    action: 'Create a playlist',
  },
];

export function HomePage({ ctx }) {
  const { library, albums, playlists, player, recent, recentlyPlayed } = ctx;
  const tracks = library.tracks;
  const hasTracks = tracks.length > 0;
  const total = totalDuration(tracks);
  const recentList = recent.slice(0, 6);
  const playedList = recentlyPlayed.slice(0, 6);
  const heroTrack = recent.find((track) => track.hasCover) || recent[0] || null;
  const topAlbums = albums.slice(0, 6);

  const shuffleAll = () => {
    if (!tracks.length) return;
    const pick = tracks[Math.floor(Math.random() * tracks.length)];
    player.playTracks(
      tracks.map((track) => track.id),
      pick.id,
      { shuffle: true }
    );
  };

  const capabilities = ctx.capabilities || {};
  const canYouTube = capabilities.youtube !== false;
  const features = FEATURES.filter((feature) => feature.key !== 'youtube' || canYouTube).map((feature) =>
    feature.key === 'local' && capabilities.folders === false
      ? { ...feature, text: 'Import songs from your device. ENHAPLAYER reads tags, durations and album art automatically and keeps them in your on-device library.' }
      : feature
  );

  const featureAction = (key) => {
    if (key === 'local') ctx.openImport();
    else if (key === 'youtube') ctx.openYouTube();
    else if (key === 'playlists') ctx.openCreatePlaylist((playlist) => ctx.openPlaylist(playlist.id));
  };

  return (
    <div className="page home-page">
      <section className="hero">
        <div className="hero-glow hero-glow-one" aria-hidden="true" />
        <div className="hero-glow hero-glow-two" aria-hidden="true" />
        <div className="hero-content">
          <span className="eyebrow hero-eyebrow">
            <Sparkles size={13} />
            Your music, in one place
          </span>
          <h2>{greetingForNow()}.</h2>
          <p className="hero-copy">
            {hasTracks
              ? `${pluralize(tracks.length, 'song')} · ${pluralize(albums.length, 'album')} · ${formatTotalDuration(total)} of music, ready when you are.`
              : canYouTube
                ? 'Bring your local collection and YouTube together in one calm, clean library built for Ubuntu.'
                : 'Bring your local collection into one calm, clean library that goes wherever you do.'}
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={ctx.openImport}>
              <Plus size={17} />
              Import music
            </button>
            {canYouTube ? (
              <button type="button" className="btn btn-hero-ghost btn-lg" onClick={ctx.openYouTube}>
                <ArrowDownToLine size={17} />
                Add from YouTube
              </button>
            ) : null}
            {hasTracks ? (
              <button type="button" className="btn btn-hero-ghost btn-lg" onClick={shuffleAll}>
                <Shuffle size={16} />
                Shuffle all
              </button>
            ) : null}
          </div>
        </div>

        <div className="hero-art" aria-hidden="true">
          <div className={cx('vinyl', player.isPlaying && 'is-spinning')}>
            <div className="vinyl-sheen" />
            <div className="vinyl-label">
              <Cover
                track={heroTrack}
                kind="album"
                title={heroTrack ? heroTrack.album : 'ENHAPLAYER'}
                seed={heroTrack ? `${heroTrack.album}${heroTrack.artist}` : 'ENHAPLAYER'}
                className="vinyl-cover"
              />
            </div>
            <div className="vinyl-hole" />
          </div>
          <div className="hero-chip hero-chip-top">
            <span className="hero-chip-icon">
              <Music2 size={15} />
            </span>
            <div>
              <strong>{hasTracks ? pluralize(tracks.length, 'song') : 'Your library'}</strong>
              <small>{hasTracks ? `${formatTotalDuration(total)} of music` : 'ready when you are'}</small>
            </div>
          </div>
          <div className="hero-chip hero-chip-bottom">
            <span className="hero-chip-icon is-alt">
              <ListMusic size={15} />
            </span>
            <div>
              <strong>{playlists.length ? pluralize(playlists.length, 'playlist') : 'Playlists'}</strong>
              <small>{playlists.length ? 'curated by you' : 'for every mood'}</small>
            </div>
          </div>
        </div>
      </section>

      {hasTracks ? (
        <>
          <section className="home-section">
            <div className="section-head">
              <div>
                <h2>Recently added</h2>
                <p>Fresh in your library</p>
              </div>
              <button type="button" className="link-btn" onClick={() => ctx.navigateRoot({ view: 'songs' })}>
                View all <ChevronRight size={15} />
              </button>
            </div>
            <div className="card-row">
              {recentList.map((track) => (
                <TrackCard key={track.id} track={track} list={recentList} ctx={ctx} />
              ))}
            </div>
          </section>

          {playedList.length ? (
            <section className="home-section">
              <div className="section-head">
                <div>
                  <h2>Recently played</h2>
                  <p>Pick up where you left off</p>
                </div>
              </div>
              <div className="card-row">
                {playedList.map((track) => (
                  <TrackCard key={track.id} track={track} list={playedList} ctx={ctx} />
                ))}
              </div>
            </section>
          ) : null}

          <section className="home-section">
            <div className="section-head">
              <div>
                <h2>Your playlists</h2>
                <p>Collections made by you</p>
              </div>
              {playlists.length ? (
                <button type="button" className="link-btn" onClick={() => ctx.navigateRoot({ view: 'playlists' })}>
                  View all <ChevronRight size={15} />
                </button>
              ) : null}
            </div>
            {playlists.length ? (
              <div className="card-row playlist-row">
                {playlists.slice(0, 5).map((playlist) => (
                  <PlaylistCard key={playlist.id} playlist={playlist} ctx={ctx} />
                ))}
              </div>
            ) : (
              <button
                type="button"
                className="create-playlist-card"
                onClick={() => ctx.openCreatePlaylist((playlist) => ctx.openPlaylist(playlist.id))}
              >
                <span className="create-playlist-icon">
                  <Plus size={22} />
                </span>
                <span className="create-playlist-text">
                  <strong>Create your first playlist</strong>
                  <span>Group songs for a mood, a moment or a long drive.</span>
                </span>
              </button>
            )}
          </section>

          {topAlbums.length ? (
            <section className="home-section">
              <div className="section-head">
                <div>
                  <h2>Albums in your library</h2>
                  <p>Full records, nicely grouped</p>
                </div>
                <button type="button" className="link-btn" onClick={() => ctx.navigateRoot({ view: 'albums' })}>
                  View all <ChevronRight size={15} />
                </button>
              </div>
              <div className="card-row">
                {topAlbums.map((album) => (
                  <AlbumCard key={album.key} album={album} ctx={ctx} />
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <section className="home-section">
          <div className="section-head">
            <div>
              <h2>Everything in one place</h2>
              <p>A few things ENHAPLAYER does right out of the box</p>
            </div>
          </div>
          <div className="feature-grid">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <article key={feature.key} className="feature-card">
                  <div className="feature-icon">
                    <Icon size={22} strokeWidth={1.8} />
                  </div>
                  <h3>{feature.title}</h3>
                  <p>{feature.text}</p>
                  <button type="button" className="link-btn feature-link" onClick={() => featureAction(feature.key)}>
                    {feature.action} <ChevronRight size={15} />
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

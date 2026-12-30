import { UsersRound } from 'lucide-react';
import { AlbumCard } from '../components/Cards.jsx';
import { Cover } from '../components/Cover.jsx';
import { BackButton, MissingDetail, PlayShuffle } from '../components/DetailBits.jsx';
import { TrackList } from '../components/TrackList.jsx';
import { formatTotalDuration, pluralize } from '../lib/format.js';

export function ArtistDetailPage({ ctx, route }) {
  const artist = ctx.allArtists.find((item) => item.key === route.id);

  if (!artist) {
    return (
      <MissingDetail
        ctx={ctx}
        kind="artist"
        icon={UsersRound}
        onBack={() => ctx.navigateRoot({ view: 'artists' })}
      />
    );
  }

  const artistAlbums = ctx.allAlbums.filter((album) =>
    album.tracks.some((track) => track.artist === artist.name)
  );

  return (
    <div className="page detail-page artist-detail-page">
      <BackButton ctx={ctx} />

      <section className="detail-hero artist-hero">
        <Cover
          track={artist.coverTrack}
          kind="artist"
          title={artist.name}
          seed={artist.name}
          className="detail-cover is-round"
        />
        <div className="detail-info">
          <span className="eyebrow">Artist</span>
          <h1>{artist.name}</h1>
          <p className="detail-meta">
            <span>{pluralize(artistAlbums.length, 'album')}</span>
            <span className="meta-dot">·</span>
            <span>{pluralize(artist.tracks.length, 'song')}</span>
            <span className="meta-dot">·</span>
            <span>{formatTotalDuration(artist.duration)}</span>
          </p>
          <PlayShuffle tracks={artist.tracks} ctx={ctx} />
        </div>
      </section>

      {artistAlbums.length ? (
        <section className="home-section">
          <div className="section-head">
            <div>
              <h2>Albums</h2>
              <p>Records featuring {artist.name}</p>
            </div>
          </div>
          <div className="card-row">
            {artistAlbums.map((album) => (
              <AlbumCard key={album.key} album={album} ctx={ctx} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="home-section">
        <div className="section-head">
          <div>
            <h2>Songs</h2>
            <p>{pluralize(artist.tracks.length, 'song')} by {artist.name}</p>
          </div>
        </div>
        <div className="panel track-panel">
          <TrackList tracks={artist.tracks} ctx={ctx} />
        </div>
      </section>
    </div>
  );
}

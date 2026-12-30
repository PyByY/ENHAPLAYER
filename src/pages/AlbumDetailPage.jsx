import { Disc3 } from 'lucide-react';
import { Cover } from '../components/Cover.jsx';
import { BackButton, MissingDetail, PlayShuffle } from '../components/DetailBits.jsx';
import { TrackList } from '../components/TrackList.jsx';
import { formatTotalDuration, pluralize } from '../lib/format.js';

export function AlbumDetailPage({ ctx, route }) {
  const album = ctx.allAlbums.find((item) => item.key === route.id);

  if (!album) {
    return (
      <MissingDetail
        ctx={ctx}
        kind="album"
        icon={Disc3}
        onBack={() => ctx.navigateRoot({ view: 'albums' })}
      />
    );
  }

  const artistExists = ctx.allArtists.some((artist) => artist.key === album.artist);

  return (
    <div className="page detail-page album-detail-page">
      <BackButton ctx={ctx} />

      <section className="detail-hero">
        <Cover
          track={album.coverTrack}
          kind="album"
          title={album.album}
          seed={`${album.album}${album.artist}`}
          className="detail-cover"
        />
        <div className="detail-info">
          <span className="eyebrow">Album</span>
          <h1>{album.album}</h1>
          <p className="detail-meta">
            {artistExists ? (
              <button type="button" className="link-btn" onClick={() => ctx.openArtist(album.artist)}>
                {album.artist}
              </button>
            ) : (
              <span>{album.artist}</span>
            )}
            {album.year ? (
              <>
                <span className="meta-dot">·</span>
                <span>{album.year}</span>
              </>
            ) : null}
            <span className="meta-dot">·</span>
            <span>{pluralize(album.tracks.length, 'song')}</span>
            <span className="meta-dot">·</span>
            <span>{formatTotalDuration(album.duration)}</span>
          </p>
          <PlayShuffle tracks={album.tracks} ctx={ctx} />
        </div>
      </section>

      <div className="panel track-panel">
        <TrackList tracks={album.tracks} ctx={ctx} showAlbum={false} numberMode="track" />
      </div>
    </div>
  );
}

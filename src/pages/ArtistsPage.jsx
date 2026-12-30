import { ArrowDownToLine, FolderOpen, UsersRound } from 'lucide-react';
import { ArtistCard } from '../components/Cards.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { pluralize } from '../lib/format.js';

export function ArtistsPage({ ctx }) {
  const artists = ctx.artists;

  return (
    <div className="page artists-page">
      {artists.length ? (
        <>
          <div className="page-toolbar">
            <div className="toolbar-info">
              <span className="toolbar-count">{pluralize(artists.length, 'artist')}</span>
              <span className="toolbar-dot">·</span>
              <span>{pluralize(ctx.library.tracks.length, 'song')}</span>
            </div>
          </div>
          <div className="card-grid artist-grid">
            {artists.map((artist) => (
              <ArtistCard key={artist.key} artist={artist} ctx={ctx} />
            ))}
          </div>
        </>
      ) : (
        <div className="panel empty-panel">
          <EmptyState
            icon={UsersRound}
            title="No artists yet"
            text={
              ctx.capabilities.youtube !== false
                ? 'ENHAPLAYER groups your songs by artist automatically. Import a folder of music or download from YouTube to fill this page.'
                : 'ENHAPLAYER groups your songs by artist automatically. Import some music to fill this page.'
            }
          >
            <button type="button" className="btn btn-primary" onClick={ctx.openImport}>
              <FolderOpen size={16} />
              Import music
            </button>
            {ctx.capabilities.youtube !== false ? (
              <button type="button" className="btn btn-secondary" onClick={ctx.openYouTube}>
                <ArrowDownToLine size={16} />
                Add from YouTube
              </button>
            ) : null}
          </EmptyState>
        </div>
      )}
    </div>
  );
}

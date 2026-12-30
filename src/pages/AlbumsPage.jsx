import { ArrowDownToLine, Disc3, FolderOpen } from 'lucide-react';
import { AlbumCard } from '../components/Cards.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { pluralize } from '../lib/format.js';

export function AlbumsPage({ ctx }) {
  const albums = ctx.albums;

  return (
    <div className="page albums-page">
      {albums.length ? (
        <>
          <div className="page-toolbar">
            <div className="toolbar-info">
              <span className="toolbar-count">{pluralize(albums.length, 'album')}</span>
              <span className="toolbar-dot">·</span>
              <span>{pluralize(ctx.library.tracks.length, 'song')}</span>
            </div>
          </div>
          <div className="card-grid">
            {albums.map((album) => (
              <AlbumCard key={album.key} album={album} ctx={ctx} />
            ))}
          </div>
        </>
      ) : (
        <div className="panel empty-panel">
          <EmptyState
            icon={Disc3}
            title="No albums yet"
            text={
              ctx.capabilities.youtube !== false
                ? 'Albums are built automatically from the tags on your songs. Import a folder of music or download a YouTube playlist to get started.'
                : 'Albums are built automatically from the tags on your songs. Import some music to get started.'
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

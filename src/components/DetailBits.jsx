import { ChevronLeft, Disc3, Play, Shuffle } from 'lucide-react';
import { EmptyState } from './EmptyState.jsx';

export function BackButton({ ctx, label = 'Back' }) {
  return (
    <button type="button" className="back-btn" onClick={ctx.goBack}>
      <ChevronLeft size={17} />
      <span>{label}</span>
    </button>
  );
}

export function PlayShuffle({ tracks, ctx, labels }) {
  const play = () => {
    if (!tracks.length) return;
    ctx.player.playTracks(
      tracks.map((track) => track.id),
      tracks[0].id
    );
  };
  const shuffle = () => {
    if (!tracks.length) return;
    const pick = tracks[Math.floor(Math.random() * tracks.length)];
    ctx.player.playTracks(
      tracks.map((track) => track.id),
      pick.id,
      { shuffle: true }
    );
  };
  return (
    <div className="detail-actions">
      <button type="button" className="btn btn-primary btn-lg" onClick={play} disabled={!tracks.length}>
        <Play size={17} fill="currentColor" className="play-offset" />
        {labels && labels.play ? labels.play : 'Play'}
      </button>
      <button type="button" className="btn btn-secondary btn-lg" onClick={shuffle} disabled={!tracks.length}>
        <Shuffle size={16} />
        {labels && labels.shuffle ? labels.shuffle : 'Shuffle'}
      </button>
    </div>
  );
}

export function MissingDetail({ ctx, kind, onBack, icon: Icon = Disc3 }) {
  return (
    <div className="page detail-page">
      <BackButton ctx={ctx} />
      <div className="panel empty-panel">
        <EmptyState
          icon={Icon}
          title={`This ${kind} isn’t here anymore`}
          text="It may have been removed, renamed, or cleared from your library."
        >
          <button type="button" className="btn btn-primary" onClick={onBack}>
            <ChevronLeft size={16} />
            Back to {kind === 'artist' ? 'artists' : kind === 'playlist' ? 'playlists' : 'albums'}
          </button>
        </EmptyState>
      </div>
    </div>
  );
}

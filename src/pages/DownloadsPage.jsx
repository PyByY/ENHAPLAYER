import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  Clock,
  Cookie,
  Info,
  Link2,
  ListMusic,
  Loader2,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Thumb } from '../components/Thumb.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { api } from '../lib/api.js';
import {
  cx,
  formatEta,
  formatSpeed,
  formatTime,
  formatTotalDuration,
  pluralize,
  totalDuration,
} from '../lib/format.js';

const ACTIVE_STATUSES = new Set(['queued', 'downloading', 'processing']);

function JobRow({ job, ctx, onCancel }) {
  const active = ACTIVE_STATUSES.has(job.status);
  const percent = Math.max(0, Math.min(100, Math.floor(job.progress || 0)));
  const downloadMeta =
    job.status === 'downloading'
      ? [job.phase || 'Downloading', job.speed ? formatSpeed(job.speed) : null, job.eta ? `${formatEta(job.eta)} left` : null]
          .filter(Boolean)
          .join(' · ')
      : '';

  const canPlay = job.status === 'done' && job.trackId && ctx.trackMap.has(job.trackId);

  return (
    <div className={cx('job-row', `job-${job.status}`)} data-testid="job-row" data-status={job.status}>
      <Thumb src={job.thumbnail} seed={job.title} className="job-thumb" />

      <div className="job-main">
        <div className="job-title-line">
          <span className="job-title" title={job.title}>
            {job.title}
          </span>
          {job.playlistTitle ? (
            <span className="job-playlist-chip" title={`Playlist: ${job.playlistTitle}`}>
              <ListMusic size={11} />
              {job.playlistTitle}
            </span>
          ) : null}
        </div>
        <span className="job-uploader">{job.uploader}</span>

        {job.status === 'queued' ? (
          <div className="job-status-line is-queued">
            <Clock size={14} />
            <span>Waiting to start…</span>
          </div>
        ) : null}

        {job.status === 'downloading' || job.status === 'processing' ? (
          <div className="job-progress">
            <div className="progress-track">
              <div
                className={cx(
                  'progress-fill',
                  job.status === 'processing' && 'is-shimmer',
                  job.status === 'downloading' && job.progress <= 0 && 'is-indeterminate'
                )}
                style={{ width: job.status === 'processing' ? '100%' : `${Math.max(2, percent)}%` }}
              />
            </div>
            <div className="job-progress-meta">
              {job.status === 'processing' ? (
                <span className="job-phase">
                  {job.phase || 'Processing…'}
                </span>
              ) : (
                <span className="job-phase">{downloadMeta}</span>
              )}
              {job.status === 'downloading' ? <span className="job-percent">{percent}%</span> : <Loader2 size={13} className="spin job-spin" />}
            </div>
          </div>
        ) : null}

        {job.status === 'done' ? (
          <div className="job-status-line is-done">
            <CheckCircle2 size={14} />
            <span>
              Added to your library
              {job.playlistTitle ? ` · saved to “${job.playlistTitle}”` : ''}
            </span>
          </div>
        ) : null}

        {job.status === 'error' ? (
          <div className="job-status-line is-error" title={job.error || ''}>
            <AlertCircle size={14} />
            <span>{job.error || 'The download failed.'}</span>
          </div>
        ) : null}

        {job.status === 'canceled' ? <div className="job-status-line is-canceled">Download canceled.</div> : null}
      </div>

      <div className="job-side">
        {canPlay ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => ctx.player.playTracks([job.trackId], job.trackId)}
          >
            <Play size={13} fill="currentColor" className="play-offset" />
            Play
          </button>
        ) : null}
        {active ? (
          <button
            type="button"
            className="icon-btn"
            aria-label={`Cancel download of ${job.title}`}
            title="Cancel download"
            onClick={() => onCancel(job.id)}
          >
            <X size={16} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function DownloadsPage({ ctx, focusToken = 0 }) {
  const inputRef = useRef(null);
  const queueRef = useRef(null);
  const [url, setUrl] = useState('');
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [starting, setStarting] = useState(false);

  const appState = ctx.appState || {};
  const cookies = appState.cookies || { exists: false, count: 0 };
  const cookiesActive = Boolean(cookies.exists && cookies.count > 0);
  const tools = appState.tools || {};
  const missingTools = [];
  if (tools && tools.ytdlp && !tools.ytdlp.available) missingTools.push('yt-dlp');
  if (tools && tools.ffmpeg && !tools.ffmpeg.available) missingTools.push('ffmpeg');

  useEffect(() => {
    const timer = setTimeout(() => {
      if (inputRef.current) inputRef.current.focus();
    }, 80);
    return () => clearTimeout(timer);
  }, [focusToken]);

  const jobs = useMemo(() => {
    const list = [...ctx.downloads];
    list.sort((a, b) => {
      const aActive = ACTIVE_STATUSES.has(a.status);
      const bActive = ACTIVE_STATUSES.has(b.status);
      if (aActive !== bActive) return aActive ? -1 : 1;
      return aActive ? a.createdAt - b.createdAt : b.createdAt - a.createdAt;
    });
    return list;
  }, [ctx.downloads]);

  const activeCount = jobs.filter((job) => ACTIVE_STATUSES.has(job.status)).length;
  const finishedCount = jobs.length - activeCount;

  const chosen = preview ? preview.items.filter((_, index) => selected.has(index)) : [];
  const chosenDuration = totalDuration(chosen);
  const allSelected = Boolean(preview && selected.size === preview.items.length);

  const fetchPreview = async (event) => {
    if (event) event.preventDefault();
    const value = url.trim();
    if (!value) {
      setError('Paste a YouTube link first.');
      if (inputRef.current) inputRef.current.focus();
      return;
    }
    if (fetching) return;
    setFetching(true);
    setError('');
    setPreview(null);
    setSelected(new Set());
    try {
      const result = await api.youtube.preview(value);
      setPreview(result);
      setSelected(new Set(result.items.map((_, index) => index)));
      if (result.kind === 'video') {
        const input = inputRef.current;
        if (input && input.scrollIntoView) input.scrollIntoView({ block: 'nearest' });
      }
    } catch (err) {
      setPreview(null);
      setError(err.message || 'Couldn’t fetch that link. Check the URL and try again.');
    } finally {
      setFetching(false);
    }
  };

  const toggleIndex = (index) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const toggleAll = () => {
    if (!preview) return;
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(preview.items.map((_, index) => index)));
  };

  const startDownload = async () => {
    if (!preview || starting) return;
    const items = preview.items.filter((_, index) => selected.has(index));
    if (!items.length) {
      setError('Select at least one track to download.');
      return;
    }
    setStarting(true);
    setError('');
    try {
      await api.youtube.start({
        items,
        playlistTitle: preview.kind === 'playlist' ? preview.title : null,
      });
      ctx.toast(
        items.length === 1 ? `Downloading “${items[0].title}”…` : `Downloading ${items.length} tracks…`,
        'info'
      );
      setPreview(null);
      setSelected(new Set());
      setUrl('');
      setTimeout(() => {
        if (queueRef.current) queueRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (err) {
      setError(err.message || 'Could not start the download.');
    } finally {
      setStarting(false);
    }
  };

  const cancelJob = async (jobId) => {
    try {
      await api.youtube.cancel(jobId);
    } catch (err) {
      ctx.toast(err.message || 'Could not cancel that download.', 'error');
    }
  };

  const cancelAll = async () => {
    try {
      await api.youtube.cancelAll();
    } catch (err) {
      ctx.toast(err.message || 'Could not cancel downloads.', 'error');
    }
  };

  const clearFinished = async () => {
    try {
      await api.youtube.clearFinished();
    } catch (err) {
      ctx.toast(err.message || 'Could not clear finished downloads.', 'error');
    }
  };

  const clearInput = () => {
    setUrl('');
    setError('');
    setPreview(null);
    setSelected(new Set());
    if (inputRef.current) inputRef.current.focus();
  };

  if (ctx.capabilities && ctx.capabilities.youtube === false) {
    return (
      <div className="page downloads-page">
        <div className="panel empty-panel">
          <EmptyState
            icon={ArrowDownToLine}
            title="YouTube downloads are desktop-only"
            text="Fetching audio from YouTube needs yt-dlp and ffmpeg, which run in the desktop version of ENHAPLAYER. On this device you can import your own music files."
          >
            <button type="button" className="btn btn-primary" onClick={ctx.openImport}>
              Import music
            </button>
          </EmptyState>
        </div>
      </div>
    );
  }

  return (
    <div className="page downloads-page">
      <section className="card import-card">
        <div className="import-card-head">
          <div>
            <h2>Download from YouTube</h2>
            <p>Paste a video, playlist, channel or YouTube Music link. Audio is converted and added to your library automatically.</p>
          </div>
          <button
            type="button"
            className={cx('cookie-chip', cookiesActive ? 'is-on' : 'is-off')}
            onClick={() => ctx.navigateRoot({ view: 'settings' })}
            title="Manage YouTube cookies in Settings"
            data-testid="cookie-chip"
          >
            <Cookie size={14} />
            <span>{cookiesActive ? `Cookies active · ${cookies.count}` : 'No cookies · Add'}</span>
          </button>
        </div>

        <form className="url-form" onSubmit={fetchPreview}>
          <div className={cx('url-field', error && !preview && 'has-error')}>
            <Link2 size={18} className="url-field-icon" aria-hidden="true" />
            <input
              ref={inputRef}
              id="yt-url"
              type="text"
              inputMode="url"
              placeholder="https://www.youtube.com/watch?v=…   or a playlist link"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                if (error) setError('');
              }}
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              aria-label="YouTube link"
              data-testid="youtube-url"
            />
            {url ? (
              <button type="button" className="input-clear" aria-label="Clear link" title="Clear" onClick={clearInput}>
                <X size={15} />
              </button>
            ) : null}
          </div>
          <button
            type="submit"
            className="btn btn-primary btn-lg fetch-btn"
            disabled={fetching || !url.trim()}
            data-testid="youtube-fetch"
          >
            {fetching ? <Loader2 size={17} className="spin" /> : <Search size={17} />}
            {fetching ? 'Fetching…' : 'Fetch'}
          </button>
        </form>

        {error ? (
          <div className="inline-error" role="alert" data-testid="youtube-error">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        ) : null}

        {missingTools.length ? (
          <div className="inline-warning">
            <AlertCircle size={16} />
            <div className="inline-warning-text">
              <strong>Missing {missingTools.join(' and ')}</strong>
              <span>YouTube downloads need both yt-dlp and ffmpeg. Install them, then recheck.</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => ctx.refreshAppState(true)}
              data-testid="recheck-tools"
            >
              <RefreshCw size={14} />
              Recheck
            </button>
          </div>
        ) : null}

        {!cookiesActive ? (
          <p className="hint-line">
            <Info size={14} />
            <span>
              Public videos work without cookies. For private, age-restricted or members-only tracks,{' '}
              <button type="button" className="link-btn" onClick={() => ctx.navigateRoot({ view: 'settings' })}>
                import cookies.txt in Settings
              </button>
              .
            </span>
          </p>
        ) : null}
      </section>

      {preview ? (
        <section className="card preview-card" data-testid="youtube-preview">
          <div className="preview-head">
            <div className="preview-thumb">
              <Thumb src={preview.thumbnail} seed={preview.title} alt="" />
            </div>
            <div className="preview-info">
              <span className="eyebrow">
                {preview.kind === 'playlist' ? `Playlist · ${pluralize(preview.count, 'track')}` : 'Video'}
              </span>
              <h2 title={preview.title}>{preview.title}</h2>
              <p className="preview-uploader">{preview.uploader}</p>
              {preview.kind === 'playlist' ? (
                <p className="preview-stats">
                  <span>{chosen.length} selected</span>
                  {chosen.length ? (
                    <>
                      <span className="meta-dot">·</span>
                      <span>{formatTotalDuration(chosenDuration)}</span>
                    </>
                  ) : null}
                </p>
              ) : (
                <p className="preview-stats">
                  <span>{formatTime(preview.duration)}</span>
                </p>
              )}
            </div>
            <div className="preview-actions">
              {preview.kind === 'playlist' ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={toggleAll}>
                  {allSelected ? 'Deselect all' : 'Select all'}
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary"
                onClick={startDownload}
                disabled={starting || chosen.length === 0}
                data-testid="youtube-download"
              >
                {starting ? <Loader2 size={16} className="spin" /> : <ArrowDownToLine size={16} />}
                {preview.kind === 'playlist'
                  ? chosen.length
                    ? `Download ${chosen.length} track${chosen.length === 1 ? '' : 's'}`
                    : 'Select tracks'
                  : 'Download'}
              </button>
            </div>
          </div>

          {preview.truncated ? (
            <p className="hint-line preview-note">
              <Info size={14} />
              <span>
                Showing the first {preview.items.length} of {preview.totalCount} entries from this playlist. Only the
                entries listed here can be selected.
              </span>
            </p>
          ) : null}

          {preview.kind === 'playlist' ? (
            <div className="preview-list" data-testid="preview-list">
              {preview.items.map((item, index) => {
                const checked = selected.has(index);
                return (
                  <label
                    key={`${item.id}-${index}`}
                    className={cx('preview-item', checked && 'is-selected')}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleIndex(index)}
                      aria-label={`Select ${item.title}`}
                    />
                    <Thumb src={item.thumbnail} seed={item.title} className="preview-item-thumb" />
                    <span className="preview-item-main">
                      <span className="preview-item-title" title={item.title}>
                        {item.title}
                      </span>
                      <span className="preview-item-sub">{item.uploader}</span>
                    </span>
                    <span className="preview-item-duration">{formatTime(item.duration)}</span>
                  </label>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="queue-section" ref={queueRef}>
        <div className="section-head queue-head-row">
          <div>
            <h2>Download queue</h2>
            <p>
              {activeCount
                ? `${pluralize(activeCount, 'download')} in progress`
                : jobs.length
                  ? 'Nothing in progress right now'
                  : 'Downloads will appear here'}
            </p>
          </div>
          <div className="queue-head-actions">
            {activeCount > 1 ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={cancelAll}>
                Cancel all
              </button>
            ) : null}
            {finishedCount > 0 ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearFinished} data-testid="clear-finished">
                Clear finished
              </button>
            ) : null}
          </div>
        </div>

        {jobs.length ? (
          <div className="panel job-list" data-testid="job-list">
            {jobs.map((job) => (
              <JobRow key={job.id} job={job} ctx={ctx} onCancel={cancelJob} />
            ))}
          </div>
        ) : (
          <div className="queue-empty-card">
            <div className="queue-empty-icon">
              <ArrowDownToLine size={22} strokeWidth={1.6} />
            </div>
            <div>
              <strong>No downloads yet</strong>
              <span>Fetch a YouTube link above and your downloads will show up here.</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

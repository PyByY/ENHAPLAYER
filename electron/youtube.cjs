'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');

const { buildTrackFromFile, isAudioFile, uniqueDestination } = require('./library.cjs');
const { getTools, stripAnsi } = require('./tools.cjs');

const MAX_PREVIEW_ITEMS = 200;
const YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

class CanceledError extends Error {
  constructor() {
    super('Download canceled');
    this.name = 'CanceledError';
  }
}

function isYouTubeHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return YT_HOSTS.has(host) || host.endsWith('.youtube.com');
}

function normalizeYouTubeUrl(input) {
  let text = String(input == null ? '' : input).trim();
  if (!text) throw new Error('Paste a YouTube link to get started.');
  // People often paste just a video id or a URL without the protocol.
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) text = `https://www.youtube.com/watch?v=${text}`;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error('That doesn’t look like a valid link.');
  }
  if (!/^https?:$/i.test(url.protocol) || !isYouTubeHost(url.hostname)) {
    throw new Error('Please paste a YouTube link — a video, playlist, channel or YouTube Music URL.');
  }
  if (url.hostname.toLowerCase().replace(/^www\./, '') === 'youtu.be' && url.pathname.length < 2) {
    throw new Error('That YouTube link is missing a video id.');
  }
  return url.toString();
}

function isListingUrl(urlString) {
  const url = new URL(urlString);
  const host = url.hostname.toLowerCase();
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/playlist') return true;
  if (pathname === '/watch' || pathname === '/shorts' || pathname === '/live' || pathname === '/embed') return false;
  if (/^\/@[^/]+/.test(pathname)) return true;
  if (/^\/(channel|c|user)\//.test(pathname)) return true;
  if (host === 'music.youtube.com' && /^\/(playlist|channel|browse)\//.test(pathname)) return true;
  // youtu.be/VIDEO?list=... should behave like a video link.
  return false;
}

function pickThumbnail(obj) {
  if (!obj) return null;
  if (Array.isArray(obj.thumbnails) && obj.thumbnails.length) {
    const valid = obj.thumbnails.filter((t) => t && typeof t.url === 'string' && t.url);
    if (valid.length) {
      const sorted = [...valid].sort((a, b) => (Number(a.width) || 0) - (Number(b.width) || 0));
      const preferred =
        sorted.filter((t) => (Number(t.width) || 0) <= 720).pop() || sorted[sorted.length - 1];
      return preferred ? preferred.url : null;
    }
  }
  if (typeof obj.thumbnail === 'string' && obj.thumbnail) return obj.thumbnail;
  return null;
}

function fallbackThumb(videoId) {
  return videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg` : null;
}

function normalizeDuration(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function cleanText(value, max = 300) {
  const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function buildItem(entry, fallbackUploader) {
  const id = String(entry.id || entry.videoId || '').trim();
  if (!id && !entry.url) return null;
  const uploader =
    cleanText(entry.uploader) ||
    cleanText(entry.channel) ||
    cleanText(entry.creator) ||
    cleanText(fallbackUploader) ||
    'YouTube';
  return {
    id,
    title: cleanText(entry.title) || 'Untitled',
    uploader,
    duration: normalizeDuration(entry.duration),
    thumbnail: pickThumbnail(entry) || fallbackThumb(id),
    url: id ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` : String(entry.url),
  };
}

function buildVideoPreview(info, targetUrl) {
  const id = String(info.id || '').trim();
  const uploader =
    cleanText(info.artist) ||
    cleanText(info.creator) ||
    cleanText(info.channel) ||
    cleanText(info.uploader) ||
    'Unknown artist';
  const item = {
    id,
    title: cleanText(info.title) || 'Untitled',
    uploader,
    duration: normalizeDuration(info.duration),
    thumbnail: pickThumbnail(info) || fallbackThumb(id),
    url: id ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` : targetUrl,
  };
  return {
    kind: 'video',
    id,
    title: item.title,
    uploader,
    thumbnail: item.thumbnail,
    duration: item.duration,
    count: 1,
    totalCount: 1,
    truncated: false,
    items: [item],
    url: targetUrl,
  };
}

function buildPlaylistPreview(info, targetUrl) {
  const rawEntries = Array.isArray(info.entries) ? info.entries : [];
  const playlistUploader =
    cleanText(info.uploader) || cleanText(info.channel) || cleanText(info.title) || 'YouTube';
  const items = rawEntries
    .slice(0, MAX_PREVIEW_ITEMS)
    .map((entry) => (entry ? buildItem(entry, playlistUploader) : null))
    .filter((item) => item && (item.id || item.url));
  if (!items.length) {
    throw new Error('No playable videos were found at that link. It may be empty, private or region-locked.');
  }
  const totalCount = Math.max(Number(info.playlist_count) || rawEntries.length, items.length);
  const title = cleanText(info.title) || 'YouTube playlist';
  const uploader = cleanText(info.uploader) || cleanText(info.channel) || playlistUploader;
  return {
    kind: 'playlist',
    id: String(info.id || ''),
    title,
    uploader,
    thumbnail: pickThumbnail(info) || items[0].thumbnail,
    duration: 0,
    count: items.length,
    totalCount,
    truncated: totalCount > items.length,
    items,
    url: targetUrl,
  };
}

function friendlyError(err, { hasCookies = false, context = 'preview' } = {}) {
  if (!err) return 'Something went wrong.';
  const raw = stripAnsi(
    [err.stderr, err.message, err.code ? `code=${err.code}` : ''].filter(Boolean).join('\n')
  );
  const lower = raw.toLowerCase();
  const cookieHint = hasCookies
    ? 'Your saved YouTube cookies may have expired. Export a fresh cookies.txt and import it in Settings.'
    : 'This usually means YouTube wants a signed-in session. Import a cookies.txt file in Settings and try again.';
  const prefix = context === 'download' ? 'Download failed: ' : '';

  if (err.code === 'ENOENT') {
    return 'yt-dlp isn’t installed (or couldn’t be found). Install it with “pip install -U yt-dlp” and try again.';
  }
  if (err.name === 'CanceledError') return 'Download canceled.';
  if (err.killed || err.signal === 'SIGTERM' && /timed out/i.test(lower) || /timed? ?out/i.test(lower) || /ETIMEDOUT/.test(raw)) {
    return 'YouTube took too long to respond. Check your connection and try again.';
  }
  if (/private video|this video is private/.test(lower)) {
    return 'This video is private. Use cookies from an account that has access to it.';
  }
  if (/members-only|join this channel|channel members/.test(lower)) {
    return 'This video is for channel members only. Import cookies from a signed-in member account.';
  }
  if (/age-restricted|inappropriate for some users|confirm your age/.test(lower)) {
    return `${prefix}This video is age-restricted and needs cookies from a signed-in account.`;
  }
  if (
    /sign in to confirm|not a bot|confirm you.re not a bot|please sign in|login required|requires authentication/.test(lower)
  ) {
    return `${prefix}YouTube asked for a signed-in session. ${cookieHint}`;
  }
  if (/cookies.*(expired|invalid|no longer)|cookie file|failed to decrypt|unable to open cookies|does not look like a netscape/.test(lower)) {
    return cookieHint;
  }
  if (
    /video unavailable|this video is unavailable|has been removed|no longer available|account associated with this video has been terminated|removed by the uploader/.test(lower)
  ) {
    return 'That video isn’t available anymore.';
  }
  if (/unsupported url|is not a valid url/.test(lower)) {
    return 'That link isn’t supported. Paste a YouTube video, playlist, channel or YouTube Music link.';
  }
  if (
    /unable to download webpage|getaddrinfo|enotfound|econnrefused|econnreset|network is unreachable|temporary failure in name resolution|connection reset|failed to resolve|urlopen error|http error 5\d\d/.test(lower)
  ) {
    return 'Couldn’t reach YouTube. Check your internet connection and try again.';
  }
  if (/no space left on device/.test(lower)) {
    return 'There isn’t enough free disk space to finish this download.';
  }
  if (/permission denied|eacces|erofs/.test(lower)) {
    return 'ENHAPLAYER couldn’t write to the download folder. Choose a different folder in Settings.';
  }
  if (/ffmpeg|ffprobe|postprocessing|audio conversion/.test(lower)) {
    return `${prefix}Audio conversion failed. Make sure ffmpeg is installed and working.`;
  }

  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line &&
        !line.startsWith('WARNING') &&
        !line.startsWith('Usage:') &&
        !line.startsWith('Options:') &&
        !line.startsWith('code=')
    );
  const errorLine = [...lines].reverse().find((line) => /^ERROR:/i.test(line)) || lines[lines.length - 1];
  const message = (errorLine || 'Something went wrong while talking to YouTube.')
    .replace(/^ERROR:\s*/i, '')
    .replace(/\s+/g, ' ')
    .slice(0, 260);
  return `${prefix}${message}`;
}

function runYtDlpJson(ytdlpPath, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    execFile(
      ytdlpPath,
      args,
      { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          reject(error);
          return;
        }
        resolve({ stdout, stderr });
      }
    );
  });
}

function numeric(value) {
  if (value == null) return null;
  const n = Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
}

function phaseForLine(line) {
  if (/^\[ExtractAudio\]/.test(line)) return 'Extracting audio…';
  if (/^\[EmbedThumbnail\]/.test(line)) return 'Embedding artwork…';
  if (/^\[Metadata\]/.test(line)) return 'Writing tags…';
  if (/^\[ThumbnailsConvertor\]/.test(line)) return 'Preparing artwork…';
  if (/^\[(MoveFiles|FixupM4a|FixupStretched|FixupTimestamp)\]/.test(line)) return 'Finishing up…';
  return null;
}

class YouTubeService {
  constructor({ store, emitQueue, emitBatchDone, emitLibrary, isWindowFocused, notify }) {
    this.store = store;
    this._emitQueue = emitQueue;
    this._emitBatchDone = emitBatchDone;
    this._emitLibrary = emitLibrary;
    this._isWindowFocused = isWindowFocused || (() => true);
    this._notify = notify || (() => {});

    this.jobs = new Map();
    this.queue = [];
    this.active = new Map();
    this.batches = new Map();
    this._emitTimer = null;
    this._pendingEmit = false;
    this._lastEmit = 0;
    this._shuttingDown = false;
  }

  /* ------------------------------------------------------------------ */
  /* Preview                                                             */
  /* ------------------------------------------------------------------ */

  async preview(rawUrl) {
    const target = normalizeYouTubeUrl(rawUrl);
    const tools = getTools();
    if (!tools.ytdlp.available) {
      throw new Error(
        'yt-dlp isn’t installed (or couldn’t be found). Install it with “pip install -U yt-dlp” and reopen ENHAPLAYER.'
      );
    }
    const listing = isListingUrl(target);
    const cookies = this.store.getCookiesPath();
    const args = ['--ignore-config', '--no-warnings', '--socket-timeout', '20'];
    if (listing) {
      args.push('--flat-playlist', '--playlist-end', String(MAX_PREVIEW_ITEMS));
    } else {
      args.push('--no-playlist');
    }
    args.push('--dump-single-json', '--skip-download');
    if (cookies) args.push('--cookies', cookies);
    args.push(target);

    let stdout;
    try {
      ({ stdout } = await runYtDlpJson(tools.ytdlp.path, args, 120000));
    } catch (err) {
      throw new Error(friendlyError(err, { hasCookies: Boolean(cookies), context: 'preview' }));
    }

    let info;
    try {
      info = JSON.parse(String(stdout || '').trim());
    } catch {
      throw new Error('YouTube returned an unexpected response. Please try that link again.');
    }

    const looksLikePlaylist =
      listing || Array.isArray(info.entries) || info._type === 'playlist' || info._type === 'multi_video';
    if (looksLikePlaylist) {
      try {
        return buildPlaylistPreview(info, target);
      } catch (err) {
        throw new Error(friendlyError(err, { hasCookies: Boolean(cookies), context: 'preview' }));
      }
    }
    if (!info || !info.id) {
      throw new Error('No playable video was found at that link.');
    }
    return buildVideoPreview(info, target);
  }

  /* ------------------------------------------------------------------ */
  /* Downloads                                                           */
  /* ------------------------------------------------------------------ */

  startDownloads(payload) {
    const tools = getTools();
    if (!tools.ytdlp.available) {
      throw new Error('yt-dlp isn’t installed (or couldn’t be found). Install it with “pip install -U yt-dlp”.');
    }
    if (!tools.ffmpeg.available) {
      throw new Error('ffmpeg isn’t installed (or couldn’t be found). Install it with “sudo apt install ffmpeg”.');
    }
    const rawItems = Array.isArray(payload && payload.items) ? payload.items : [];
    if (!rawItems.length) throw new Error('Select at least one track to download.');
    if (rawItems.length > 300) throw new Error('That’s a lot of tracks! Please download 300 or fewer at a time.');

    const playlistTitle = payload && payload.playlistTitle ? cleanText(payload.playlistTitle, 80) : null;
    const batchId = crypto.randomUUID();
    const batch = {
      id: batchId,
      playlistTitle,
      total: rawItems.length,
      finished: 0,
      successes: [],
      failures: 0,
      canceled: 0,
      createdAt: Date.now(),
    };
    this.batches.set(batchId, batch);

    const now = Date.now();
    const ids = [];
    rawItems.forEach((item, index) => {
      const videoId = cleanText(item && (item.id || item.videoId), 64);
      // Only trust a constructed YouTube watch URL; everything is passed as an
      // argument (never a shell), so this stays safe either way.
      const url = /^[A-Za-z0-9_-]{6,20}$/.test(videoId)
        ? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
        : normalizeYouTubeUrl(item && item.url);
      const job = {
        id: crypto.randomUUID(),
        batchId,
        order: index,
        videoId,
        url,
        title: cleanText(item && item.title) || 'Untitled',
        uploader: cleanText(item && item.uploader) || 'Unknown artist',
        thumbnail: (item && typeof item.thumbnail === 'string' && item.thumbnail) || null,
        duration: normalizeDuration(item && item.duration),
        playlistTitle,
        status: 'queued',
        progress: 0,
        phase: 'Queued',
        speed: null,
        eta: null,
        error: null,
        trackId: null,
        createdAt: now + index,
      };
      this.jobs.set(job.id, job);
      this.queue.push(job.id);
      ids.push(job.id);
    });

    this._pushQueue(true);
    this._pump();
    return ids;
  }

  list() {
    return [...this.jobs.values()].map((job) => this._publicJob(job));
  }

  cancel(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) return false;
    if (job.status === 'queued') {
      this.queue = this.queue.filter((id) => id !== jobId);
      job.status = 'canceled';
      job.phase = 'Canceled';
      this._finishBatchItem(job, 'canceled', null);
      this._pushQueue(true);
      return true;
    }
    const state = this.active.get(jobId);
    if (state && (job.status === 'downloading' || job.status === 'processing')) {
      state.cancelRequested = true;
      this._kill(state);
      return true;
    }
    return false;
  }

  cancelAll() {
    let count = 0;
    for (const job of this.jobs.values()) {
      if (['queued', 'downloading', 'processing'].includes(job.status)) {
        if (this.cancel(job.id)) count += 1;
      }
    }
    return count;
  }

  clearFinished() {
    let removed = 0;
    for (const [id, job] of [...this.jobs.entries()]) {
      if (['done', 'error', 'canceled'].includes(job.status)) {
        this.jobs.delete(id);
        removed += 1;
      }
    }
    if (removed) this._pushQueue(true);
    return removed;
  }

  cleanupStaleTemps() {
    try {
      const tmpRoot = path.join(this.store.getDownloadDir(), '.enhaplayer-tmp');
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }

  shutdown() {
    this._shuttingDown = true;
    for (const [, state] of this.active.entries()) {
      state.cancelRequested = true;
      this._kill(state, true);
    }
    this.queue = [];
    try {
      for (const job of this.jobs.values()) {
        if (['downloading', 'processing'].includes(job.status)) job.status = 'canceled';
      }
    } catch {
      /* ignore */
    }
  }

  _publicJob(job) {
    return {
      id: job.id,
      title: job.title,
      uploader: job.uploader,
      thumbnail: job.thumbnail,
      duration: job.duration,
      videoId: job.videoId,
      playlistTitle: job.playlistTitle,
      status: job.status,
      progress: Math.round((Number(job.progress) || 0) * 10) / 10,
      phase: job.phase,
      speed: job.speed,
      eta: job.eta,
      error: job.error,
      trackId: job.trackId,
      createdAt: job.createdAt,
    };
  }

  _pushQueue(force = false) {
    this._pendingEmit = true;
    const send = () => {
      this._pendingEmit = false;
      this._lastEmit = Date.now();
      try {
        this._emitQueue(this.list());
      } catch (err) {
        console.error('[youtube] queue emit failed:', err.message);
      }
    };
    if (force) {
      if (this._emitTimer) {
        clearTimeout(this._emitTimer);
        this._emitTimer = null;
      }
      send();
      return;
    }
    if (this._emitTimer) return;
    const wait = Math.max(0, 200 - (Date.now() - this._lastEmit));
    this._emitTimer = setTimeout(() => {
      this._emitTimer = null;
      if (this._pendingEmit) send();
    }, wait);
  }

  _pump() {
    if (this._shuttingDown) return;
    const max = Math.min(3, Math.max(1, Number(this.store.getSettings().concurrency) || 2));
    while (this.active.size < max) {
      let nextId = null;
      while (this.queue.length) {
        const candidate = this.queue.shift();
        const job = this.jobs.get(candidate);
        if (job && job.status === 'queued') {
          nextId = candidate;
          break;
        }
      }
      if (!nextId) break;
      const job = this.jobs.get(nextId);
      this._runJob(job);
    }
  }

  async _runJob(job) {
    const state = { child: null, cancelRequested: false, tmpDir: null, closed: false };
    this.active.set(job.id, state);
    job.status = 'downloading';
    job.phase = 'Starting…';
    job.progress = 0;
    job.error = null;
    this._pushQueue(true);

    try {
      const track = await this._download(job, state);
      if (state.cancelRequested) {
        this._cleanupTmp(state.tmpDir);
        this._finishCanceled(job);
      } else {
        this.store.addTracks([track]);
        this._emitLibrary();
        job.trackId = track.id;
        job.status = 'done';
        job.progress = 100;
        job.phase = 'Added to library';
        job.error = null;
        job.speed = null;
        job.eta = null;
        this._finishBatchItem(job, 'done', track.id);
      }
    } catch (err) {
      this._cleanupTmp(state.tmpDir);
      if (state.cancelRequested || err instanceof CanceledError) {
        this._finishCanceled(job);
      } else {
        job.status = 'error';
        job.phase = 'Failed';
        job.speed = null;
        job.eta = null;
        job.error = friendlyError(err, {
          hasCookies: Boolean(this.store.getCookiesPath()),
          context: 'download',
        });
        this._finishBatchItem(job, 'error', null);
      }
    } finally {
      this.active.delete(job.id);
      this._pushQueue(true);
      this._pump();
    }
  }

  _finishCanceled(job) {
    job.status = 'canceled';
    job.phase = 'Canceled';
    job.error = null;
    job.speed = null;
    job.eta = null;
    this._finishBatchItem(job, 'canceled', null);
  }

  _kill(state, immediate = false) {
    const child = state && state.child;
    if (!child || state.closed) return;
    const pid = child.pid;
    const signal = immediate ? 'SIGKILL' : 'SIGTERM';
    const send = (sig) => {
      try {
        if (process.platform !== 'win32' && pid) process.kill(-pid, sig);
        else child.kill(sig);
      } catch {
        try {
          child.kill(sig);
        } catch {
          /* already gone */
        }
      }
    };
    send(signal);
    if (!immediate) {
      const timer = setTimeout(() => {
        if (!state.closed) send('SIGKILL');
      }, 1800);
      if (timer.unref) timer.unref();
    }
  }

  _cleanupTmp(tmpDir) {
    if (!tmpDir) return;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      const parent = path.dirname(tmpDir);
      if (path.basename(parent) === '.enhaplayer-tmp') {
        try {
          fs.rmdirSync(parent);
        } catch {
          /* not empty — other jobs still running */
        }
      }
    } catch {
      /* ignore */
    }
  }

  _finishBatchItem(job, outcome, trackId) {
    const batch = this.batches.get(job.batchId);
    if (!batch || batch.finished >= batch.total) return;
    batch.finished += 1;
    if (outcome === 'done' && trackId) batch.successes.push({ order: job.order, trackId });
    else if (outcome === 'error') batch.failures += 1;
    else if (outcome === 'canceled') batch.canceled += 1;

    if (batch.finished < batch.total) return;
    this.batches.delete(batch.id);

    let playlist = null;
    if (batch.playlistTitle && batch.successes.length) {
      const orderedIds = batch.successes
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((entry) => entry.trackId);
      try {
        playlist = this.store.addTracksToPlaylistByName(batch.playlistTitle, orderedIds);
        this._emitLibrary();
      } catch (err) {
        console.error('[youtube] Could not update playlist:', err.message);
      }
    }

    const summary = {
      batchId: batch.id,
      playlistTitle: batch.playlistTitle,
      playlistId: playlist ? playlist.id : null,
      total: batch.total,
      added: batch.successes.length,
      failed: batch.failures,
      canceled: batch.canceled,
      titles: [...this.jobs.values()]
        .filter((j) => j.batchId === batch.id && j.trackId)
        .sort((a, b) => a.order - b.order)
        .map((j) => j.title)
        .slice(0, 3),
    };
    try {
      this._emitBatchDone(summary);
    } catch (err) {
      console.error('[youtube] batch done emit failed:', err.message);
    }
    try {
      this._notify(summary);
    } catch {
      /* notifications are best-effort */
    }
  }

  _download(job, state) {
    const tools = getTools();
    const settings = this.store.getSettings();
    const format = ['mp3', 'm4a', 'flac', 'opus'].includes(settings.audioFormat)
      ? settings.audioFormat
      : 'mp3';
    const downloadsDir = this.store.getDownloadDir();
    const tmpDir = path.join(downloadsDir, '.enhaplayer-tmp', job.id);
    fs.mkdirSync(tmpDir, { recursive: true });
    state.tmpDir = tmpDir;

    const cookies = this.store.getCookiesPath();
    const args = [
      '--ignore-config',
      '--no-warnings',
      '--newline',
      '--no-playlist',
      '--socket-timeout',
      '30',
      '--retries',
      '5',
      '--fragment-retries',
      '5',
      '-x',
      '--audio-format',
      format,
      '--audio-quality',
      '0',
      '--embed-thumbnail',
      '--add-metadata',
      '--write-thumbnail',
      '--convert-thumbnails',
      'jpg',
      '--ffmpeg-location',
      tools.ffmpeg.path,
      '--progress-template',
      'download:ENHAPLAYER_PROGRESS|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s',
      '-o',
      path.join(tmpDir, '%(id)s.%(ext)s'),
    ];
    if (cookies) args.push('--cookies', cookies);
    args.push(job.url);

    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawn(tools.ytdlp.path, args, {
          stdio: ['ignore', 'pipe', 'pipe'],
          detached: process.platform !== 'win32',
        });
      } catch (err) {
        reject(err);
        return;
      }
      state.child = child;

      let stdoutBuffer = '';
      let stderrBuffer = '';
      let stdoutTail = '';
      let stderrTail = '';

      const handleLine = (line) => {
        const text = stripAnsi(line).trim();
        if (!text) return;
        if (text.startsWith('ENHAPLAYER_PROGRESS|')) {
          const parts = text.split('|');
          const downloaded = numeric(parts[1]);
          const total = numeric(parts[2]) || numeric(parts[3]);
          const speed = numeric(parts[4]);
          const eta = numeric(parts[5]);
          if (downloaded != null) {
            if (total && total > 0) {
              job.progress = Math.max(job.progress || 0, Math.min(99.4, (downloaded / total) * 100));
            }
            job.phase = 'Downloading';
          }
          if (speed != null && speed >= 0) job.speed = speed;
          if (eta != null && eta >= 0) job.eta = eta;
          if (job.status !== 'processing') job.status = 'downloading';
          this._pushQueue(false);
          return;
        }
        const phase = phaseForLine(text);
        if (phase) {
          job.status = 'processing';
          job.progress = Math.max(job.progress || 0, 99);
          job.phase = phase;
          job.speed = null;
          job.eta = null;
          this._pushQueue(true);
          return;
        }
        if (/^\[download\] Destination:/.test(text)) {
          job.phase = 'Downloading';
          this._pushQueue(false);
        }
      };

      const consume = (which, chunk) => {
        const text = chunk.toString('utf8');
        if (which === 'stdout') {
          stdoutTail = (stdoutTail + text).slice(-8000);
          stdoutBuffer += text;
          const lines = stdoutBuffer.split(/\r\n|\n|\r/);
          stdoutBuffer = lines.pop() || '';
          for (const line of lines) handleLine(line);
        } else {
          stderrTail = (stderrTail + text).slice(-8000);
          stderrBuffer += text;
          const lines = stderrBuffer.split(/\r\n|\n|\r/);
          stderrBuffer = lines.pop() || '';
          for (const line of lines) handleLine(line);
        }
      };

      child.stdout.on('data', (chunk) => consume('stdout', chunk));
      child.stderr.on('data', (chunk) => consume('stderr', chunk));

      child.on('error', (err) => {
        state.closed = true;
        reject(err);
      });

      child.on('close', async (code, signal) => {
        state.closed = true;
        if (stdoutBuffer) handleLine(stdoutBuffer);
        if (stderrBuffer) handleLine(stderrBuffer);

        if (state.cancelRequested) {
          reject(new CanceledError());
          return;
        }
        if (code !== 0) {
          const error = new Error(`yt-dlp exited with code ${code}${signal ? ` (${signal})` : ''}`);
          error.stderr = `${stderrTail}\n${stdoutTail}`.trim();
          error.code = code;
          reject(error);
          return;
        }

        try {
          const files = await fsp.readdir(tmpDir, { withFileTypes: true });
          const audioCandidates = files
            .filter((entry) => entry.isFile() && isAudioFile(entry.name))
            .map((entry) => path.join(tmpDir, entry.name));
          if (!audioCandidates.length) {
            throw new Error('yt-dlp finished but no audio file was created.');
          }
          const audioPath =
            audioCandidates.find((file) => path.basename(file).startsWith(`${job.videoId}.`)) ||
            audioCandidates.sort(
              (a, b) => fs.statSync(b).size - fs.statSync(a).size
            )[0];
          const imageCandidates = files
            .filter((entry) => entry.isFile() && /\.(jpe?g|png|webp)$/i.test(entry.name))
            .map((entry) => path.join(tmpDir, entry.name));
          const thumbPath =
            imageCandidates.find((file) => path.basename(file).startsWith(`${job.videoId}.`)) ||
            imageCandidates[0] ||
            null;

          job.status = 'processing';
          job.progress = 99.5;
          job.phase = 'Adding to library…';
          job.speed = null;
          job.eta = null;
          this._pushQueue(true);

          const trackId = crypto.randomUUID();
          const ext = path.extname(audioPath).toLowerCase();
          const parsed = await buildTrackFromFile(audioPath, {
            store: this.store,
            id: trackId,
            source: 'youtube',
            preferFallbackImage: Boolean(thumbPath),
            fallbackImage: thumbPath,
            defaults: {
              title: job.title,
              uploader: job.uploader,
              artist: job.uploader,
              duration: job.duration,
              album: job.playlistTitle || 'YouTube',
              youtubeId: job.videoId,
              url: job.url,
              addedAt: Date.now(),
            },
          });

          const baseName =
            parsed.artist && !/^unknown artist$/i.test(parsed.artist)
              ? `${parsed.artist} - ${parsed.title}`
              : parsed.title;
          const destination = uniqueDestination(downloadsDir, baseName, ext);
          try {
            await fsp.rename(audioPath, destination);
          } catch (err) {
            if (err && err.code === 'EXDEV') {
              await fsp.copyFile(audioPath, destination);
              await fsp.unlink(audioPath);
            } else {
              throw err;
            }
          }
          parsed.filePath = destination;
          parsed.youtubeId = job.videoId;
          parsed.url = job.url;
          if (!parsed.album || parsed.album === 'Unknown Album') {
            parsed.album = job.playlistTitle || 'YouTube';
          }
          if (parsed.source !== 'youtube') parsed.source = 'youtube';
          resolve(parsed);
        } catch (err) {
          reject(err);
        } finally {
          this._cleanupTmp(tmpDir);
        }
      });
    });
  }
}

module.exports = {
  YouTubeService,
  normalizeYouTubeUrl,
  isListingUrl,
  friendlyError,
  MAX_PREVIEW_ITEMS,
};

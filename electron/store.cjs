'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const AUDIO_FORMATS = ['mp3', 'm4a', 'flac', 'opus'];
const THEME_IDS = ['red', 'yaru', 'midnight', 'emerald', 'rose', 'amoled', 'light'];
const MAX_PLAYLIST_NAME = 80;

function atomicWrite(file, text) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

function parseCookies(text) {
  const domains = new Set();
  let count = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#HttpOnly_')) line = line.slice('#HttpOnly_'.length);
    if (line.startsWith('#')) continue;
    const parts = line.split('\t');
    // Netscape layout: domain, includeSubdomains, path, secure, expires, name, value
    if (parts.length >= 7 && parts[0] && (parts[3] === 'TRUE' || parts[3] === 'FALSE')) {
      count += 1;
      domains.add(parts[0].replace(/^\./, ''));
    }
  }
  return { count, domains: [...domains] };
}

class Store {
  constructor({ dataDir, defaultDownloadDir }) {
    this.dataDir = dataDir;
    this.defaultDownloadDir = defaultDownloadDir;
    this.libraryFile = path.join(dataDir, 'library.json');
    this.settingsFile = path.join(dataDir, 'settings.json');
    this.cookiesFile = path.join(dataDir, 'cookies.txt');
    this.coversDir = path.join(dataDir, 'covers');

    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(this.coversDir, { recursive: true });
    try {
      fs.mkdirSync(defaultDownloadDir, { recursive: true });
    } catch {
      /* created lazily when needed */
    }

    this.library = { version: 1, tracks: [], playlists: [] };
    this.settings = {
      downloadDir: defaultDownloadDir,
      audioFormat: 'mp3',
      concurrency: 2,
      theme: 'red',
    };

    this._loadLibrary();
    this._loadSettings();
  }

  /* ------------------------------------------------------------------ */
  /* Persistence                                                         */
  /* ------------------------------------------------------------------ */

  _loadLibrary() {
    try {
      if (!fs.existsSync(this.libraryFile)) return;
      const parsed = JSON.parse(fs.readFileSync(this.libraryFile, 'utf8'));
      const tracks = Array.isArray(parsed.tracks) ? parsed.tracks : [];
      const playlists = Array.isArray(parsed.playlists) ? parsed.playlists : [];
      this.library = {
        version: 1,
        tracks: tracks.filter((t) => t && typeof t.id === 'string' && typeof t.filePath === 'string'),
        playlists: playlists
          .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
          .map((p) => ({
            id: p.id,
            name: p.name,
            trackIds: Array.isArray(p.trackIds) ? p.trackIds.filter((id) => typeof id === 'string') : [],
            createdAt: p.createdAt || Date.now(),
            updatedAt: p.updatedAt || p.createdAt || Date.now(),
          })),
      };
    } catch (err) {
      // Keep the broken file around instead of silently destroying it.
      try {
        fs.copyFileSync(this.libraryFile, `${this.libraryFile}.corrupt-${Date.now()}`);
      } catch {
        /* ignore */
      }
      console.error('[store] Could not read library.json:', err.message);
    }
  }

  _loadSettings() {
    try {
      if (fs.existsSync(this.settingsFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.settingsFile, 'utf8'));
        this.settings = this._coerceSettings(parsed);
      }
    } catch (err) {
      console.error('[store] Could not read settings.json:', err.message);
    }
    if (!this.settings.downloadDir) this.settings.downloadDir = this.defaultDownloadDir;
    if (!path.isAbsolute(this.settings.downloadDir)) this.settings.downloadDir = this.defaultDownloadDir;
  }

  _coerceSettings(patch = {}) {
    const next = { ...this.settings };
    if (patch && typeof patch === 'object') {
      if (typeof patch.audioFormat === 'string' && AUDIO_FORMATS.includes(patch.audioFormat)) {
        next.audioFormat = patch.audioFormat;
      }
      if (patch.concurrency !== undefined) {
        const n = Math.round(Number(patch.concurrency));
        if (Number.isFinite(n)) next.concurrency = Math.min(3, Math.max(1, n));
      }
      if (typeof patch.downloadDir === 'string' && path.isAbsolute(patch.downloadDir)) {
        next.downloadDir = path.normalize(patch.downloadDir);
      }
      if (typeof patch.theme === 'string' && THEME_IDS.includes(patch.theme)) {
        next.theme = patch.theme;
      }
    }
    if (!THEME_IDS.includes(next.theme)) next.theme = 'red';
    return next;
  }

  saveLibrary() {
    atomicWrite(this.libraryFile, JSON.stringify(this.library, null, 2));
  }

  saveSettings() {
    atomicWrite(this.settingsFile, JSON.stringify(this.settings, null, 2));
  }

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */

  getSettings() {
    return { ...this.settings };
  }

  getDownloadDir() {
    const dir = this.settings.downloadDir || this.defaultDownloadDir;
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  updateSettings(patch) {
    this.settings = this._coerceSettings(patch);
    fs.mkdirSync(this.getDownloadDir(), { recursive: true });
    this.saveSettings();
    return this.getSettings();
  }

  setDownloadDir(dir) {
    if (typeof dir !== 'string' || !path.isAbsolute(dir)) {
      throw new Error('Please choose a valid folder.');
    }
    const resolved = path.normalize(dir);
    fs.mkdirSync(resolved, { recursive: true });
    // Make sure the folder is actually writable before saving it.
    const probe = path.join(resolved, `.enhaplayer-write-test-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    this.settings.downloadDir = resolved;
    this.saveSettings();
    return this.getSettings();
  }

  /* ------------------------------------------------------------------ */
  /* Library                                                             */
  /* ------------------------------------------------------------------ */

  publicTrack(track) {
    return {
      id: track.id,
      title: track.title || 'Untitled',
      artist: track.artist || 'Unknown Artist',
      album: track.album || 'Unknown Album',
      albumArtist: track.albumArtist || track.artist || 'Unknown Artist',
      genre: track.genre || '',
      year: track.year || null,
      trackNumber: track.trackNumber || null,
      duration: Number(track.duration) || 0,
      source: track.source || 'local',
      youtubeId: track.youtubeId || null,
      url: track.url || null,
      addedAt: track.addedAt || 0,
      lastPlayedAt: track.lastPlayedAt || 0,
      playCount: track.playCount || 0,
      favorite: Boolean(track.favorite),
      hasCover: Boolean(track.coverFile) && fs.existsSync(path.join(this.coversDir, track.coverFile)),
      missing: !fs.existsSync(track.filePath),
    };
  }

  getPublicLibrary() {
    const tracks = this.library.tracks.map((t) => this.publicTrack(t));
    const validIds = new Set(tracks.map((t) => t.id));
    const playlists = this.library.playlists.map((p) => ({
      id: p.id,
      name: p.name,
      trackIds: p.trackIds.filter((id) => validIds.has(id)),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));
    return { tracks, playlists };
  }

  getRawTrack(id) {
    return this.library.tracks.find((t) => t.id === id) || null;
  }

  getRawPlaylist(id) {
    return this.library.playlists.find((p) => p.id === id) || null;
  }

  addTracks(tracks) {
    if (!Array.isArray(tracks) || !tracks.length) return 0;
    this.library.tracks.push(...tracks);
    this.saveLibrary();
    return tracks.length;
  }

  toggleFavorite(id) {
    const track = this.getRawTrack(id);
    if (!track) throw new Error('That song is no longer in your library.');
    track.favorite = !track.favorite;
    this.saveLibrary();
    return track.favorite;
  }

  recordPlay(id) {
    const track = this.getRawTrack(id);
    if (!track) return;
    track.lastPlayedAt = Date.now();
    track.playCount = (track.playCount || 0) + 1;
    this.saveLibrary();
  }

  removeTracks(ids) {
    const remove = new Set(ids);
    const removed = this.library.tracks.filter((t) => remove.has(t.id));
    if (!removed.length) return 0;
    this.library.tracks = this.library.tracks.filter((t) => !remove.has(t.id));
    const now = Date.now();
    for (const playlist of this.library.playlists) {
      const before = playlist.trackIds.length;
      playlist.trackIds = playlist.trackIds.filter((id) => !remove.has(id));
      if (playlist.trackIds.length !== before) playlist.updatedAt = now;
    }
    for (const track of removed) {
      if (!track.coverFile) continue;
      // Cover files are owned by a single track, so they are safe to remove.
      try {
        fs.unlinkSync(path.join(this.coversDir, track.coverFile));
      } catch {
        /* ignore */
      }
    }
    this.saveLibrary();
    return removed.length;
  }

  clearLibrary() {
    for (const track of this.library.tracks) {
      if (!track.coverFile) continue;
      try {
        fs.unlinkSync(path.join(this.coversDir, track.coverFile));
      } catch {
        /* ignore */
      }
    }
    const removed = this.library.tracks.length;
    this.library = { version: 1, tracks: [], playlists: [] };
    this.saveLibrary();
    return removed;
  }

  /* ------------------------------------------------------------------ */
  /* Playlists                                                           */
  /* ------------------------------------------------------------------ */

  _cleanPlaylistName(name) {
    const cleaned = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
    if (!cleaned) throw new Error('Give your playlist a name.');
    if (cleaned.length > MAX_PLAYLIST_NAME) {
      throw new Error(`Playlist names can be up to ${MAX_PLAYLIST_NAME} characters.`);
    }
    return cleaned;
  }

  _assertUniquePlaylistName(name, exceptId = null) {
    const lower = name.toLowerCase();
    const clash = this.library.playlists.find(
      (p) => p.id !== exceptId && p.name.toLowerCase() === lower
    );
    if (clash) throw new Error(`You already have a playlist called “${clash.name}”.`);
  }

  createPlaylist(name) {
    const cleaned = this._cleanPlaylistName(name);
    this._assertUniquePlaylistName(cleaned);
    const now = Date.now();
    const playlist = {
      id: crypto.randomUUID(),
      name: cleaned,
      trackIds: [],
      createdAt: now,
      updatedAt: now,
    };
    this.library.playlists.push(playlist);
    this.saveLibrary();
    return playlist;
  }

  renamePlaylist(id, name) {
    const playlist = this.getRawPlaylist(id);
    if (!playlist) throw new Error('That playlist no longer exists.');
    const cleaned = this._cleanPlaylistName(name);
    this._assertUniquePlaylistName(cleaned, id);
    playlist.name = cleaned;
    playlist.updatedAt = Date.now();
    this.saveLibrary();
    return playlist;
  }

  deletePlaylist(id) {
    const before = this.library.playlists.length;
    this.library.playlists = this.library.playlists.filter((p) => p.id !== id);
    if (this.library.playlists.length === before) return false;
    this.saveLibrary();
    return true;
  }

  addTracksToPlaylist(id, trackIds) {
    const playlist = this.getRawPlaylist(id);
    if (!playlist) throw new Error('That playlist no longer exists.');
    const valid = new Set(this.library.tracks.map((t) => t.id));
    const existing = new Set(playlist.trackIds);
    let added = 0;
    for (const trackId of trackIds) {
      if (!valid.has(trackId) || existing.has(trackId)) continue;
      playlist.trackIds.push(trackId);
      existing.add(trackId);
      added += 1;
    }
    if (added) {
      playlist.updatedAt = Date.now();
      this.saveLibrary();
    }
    return added;
  }

  removeTrackFromPlaylist(id, trackId) {
    const playlist = this.getRawPlaylist(id);
    if (!playlist) throw new Error('That playlist no longer exists.');
    const before = playlist.trackIds.length;
    playlist.trackIds = playlist.trackIds.filter((t) => t !== trackId);
    if (playlist.trackIds.length !== before) {
      playlist.updatedAt = Date.now();
      this.saveLibrary();
      return true;
    }
    return false;
  }

  reorderPlaylist(id, from, to) {
    const playlist = this.getRawPlaylist(id);
    if (!playlist) throw new Error('That playlist no longer exists.');
    const len = playlist.trackIds.length;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      to < 0 ||
      from >= len ||
      to >= len ||
      from === to
    ) {
      return false;
    }
    const [moved] = playlist.trackIds.splice(from, 1);
    playlist.trackIds.splice(to, 0, moved);
    playlist.updatedAt = Date.now();
    this.saveLibrary();
    return true;
  }

  getOrCreatePlaylistByName(rawName) {
    let name = String(rawName || 'YouTube playlist').replace(/\s+/g, ' ').trim();
    if (!name) name = 'YouTube playlist';
    if (name.length > MAX_PLAYLIST_NAME) name = `${name.slice(0, MAX_PLAYLIST_NAME - 1).trimEnd()}…`;
    const existing = this.library.playlists.find(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (existing) return existing;
    const now = Date.now();
    const playlist = {
      id: crypto.randomUUID(),
      name,
      trackIds: [],
      createdAt: now,
      updatedAt: now,
    };
    this.library.playlists.push(playlist);
    this.saveLibrary();
    return playlist;
  }

  addTracksToPlaylistByName(name, trackIds) {
    const playlist = this.getOrCreatePlaylistByName(name);
    this.addTracksToPlaylist(playlist.id, trackIds);
    return playlist;
  }

  /* ------------------------------------------------------------------ */
  /* Cookies                                                             */
  /* ------------------------------------------------------------------ */

  getCookiesPath() {
    return fs.existsSync(this.cookiesFile) ? this.cookiesFile : null;
  }

  getCookiesInfo() {
    try {
      if (!fs.existsSync(this.cookiesFile)) {
        return { exists: false, count: 0, domains: [], updatedAt: null, size: 0 };
      }
      const stat = fs.statSync(this.cookiesFile);
      const text = fs.readFileSync(this.cookiesFile, 'utf8');
      const { count, domains } = parseCookies(text);
      return { exists: true, count, domains, updatedAt: stat.mtimeMs, size: stat.size };
    } catch {
      return { exists: false, count: 0, domains: [], updatedAt: null, size: 0 };
    }
  }

  importCookies(sourcePath) {
    if (typeof sourcePath !== 'string' || !sourcePath) {
      throw new Error('No cookies file was selected.');
    }
    let stat;
    try {
      stat = fs.statSync(sourcePath);
    } catch {
      throw new Error('That cookies file could not be found.');
    }
    if (!stat.isFile()) throw new Error('Please choose a cookies.txt file.');
    if (stat.size > 8 * 1024 * 1024) throw new Error('That cookies file is unexpectedly large.');
    const text = fs.readFileSync(sourcePath, 'utf8');
    const { count } = parseCookies(text);
    if (count === 0) {
      throw new Error(
        'That file has no usable cookies. Export a Netscape-format cookies.txt file (for example with the “Get cookies.txt LOCALLY” extension) and try again.'
      );
    }
    const tmp = `${this.cookiesFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, this.cookiesFile);
    return this.getCookiesInfo();
  }

  removeCookies() {
    try {
      fs.unlinkSync(this.cookiesFile);
    } catch {
      /* already gone */
    }
    return this.getCookiesInfo();
  }
}

module.exports = { Store, AUDIO_FORMATS, THEME_IDS, parseCookies };

// Browser / Capacitor backend for ENHAPLAYER.
//
// The desktop app talks to Electron over window.enhaplayer. On Android (and in a
// plain browser) that bridge does not exist, so this module implements the same
// API surface with IndexedDB + HTMLAudioElement-friendly blob URLs. Local music
// imports, playback, playlists, favourites and themes all work on-device.
// YouTube downloads remain a desktop feature because they need yt-dlp + ffmpeg.

import { Capacitor } from '@capacitor/core';
import pkg from '../../package.json';
import { applyTheme, getStoredTheme, normalizeTheme } from './theme.js';

const DB_NAME = 'enhaplayer';
const DB_VERSION = 1;
const MAX_PLAYLIST_NAME = 80;
const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'wav', 'webm']);
const MIME_BY_EXT = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  webm: 'audio/webm',
};

function makeId() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    /* fall through */
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function extensionOf(name) {
  const match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  return match ? match[1].toLowerCase() : '';
}

function baseName(name) {
  return String(name || 'Untitled').replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim() || 'Untitled';
}

function nativePlatform() {
  try {
    if (Capacitor.isNativePlatform()) return Capacitor.getPlatform();
  } catch {
    /* not running inside Capacitor */
  }
  return 'web';
}

/* -------------------------------------------------------------------------- */
/* IndexedDB helpers                                                          */
/* -------------------------------------------------------------------------- */

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('On-device storage is not available in this browser.'));
      return;
    }
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('playlists')) db.createObjectStore('playlists', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open on-device storage.'));
    request.onblocked = () => reject(new Error('On-device storage is busy. Close other ENHAPLAYER windows and try again.'));
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Storage request failed.'));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Storage transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('Storage transaction was aborted.'));
  });
}

async function dbGetAll(storeName) {
  const db = await openDb();
  return requestResult(db.transaction(storeName, 'readonly').objectStore(storeName).getAll());
}

async function dbPut(storeName, value) {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  await transactionDone(tx);
}

async function dbDelete(storeName, key) {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await transactionDone(tx);
}

async function dbClear(storeName) {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).clear();
  await transactionDone(tx);
}

/* -------------------------------------------------------------------------- */
/* State                                                                      */
/* -------------------------------------------------------------------------- */

const state = {
  tracks: new Map(), // id -> record (metadata + blobs + runtime object URLs)
  playlists: [],
  ready: false,
  readyPromise: null,
};

const libraryListeners = new Set();

function stripRuntime(record) {
  const copy = { ...record };
  delete copy.streamUrl;
  delete copy.coverUrl;
  return copy;
}

function attachRuntime(record) {
  const next = { ...record };
  if (record.fileBlob) {
    next.streamUrl = URL.createObjectURL(record.fileBlob);
  }
  if (record.coverBlob) {
    next.coverUrl = URL.createObjectURL(record.coverBlob);
  }
  return next;
}

function revokeRuntime(record) {
  if (!record) return;
  if (record.streamUrl) {
    try {
      URL.revokeObjectURL(record.streamUrl);
    } catch {
      /* ignore */
    }
  }
  if (record.coverUrl) {
    try {
      URL.revokeObjectURL(record.coverUrl);
    } catch {
      /* ignore */
    }
  }
}

function publicTrack(record) {
  return {
    id: record.id,
    title: record.title || 'Untitled',
    artist: record.artist || 'Unknown Artist',
    album: record.album || 'Unknown Album',
    albumArtist: record.albumArtist || record.artist || 'Unknown Artist',
    genre: record.genre || '',
    year: record.year || null,
    trackNumber: record.trackNumber || null,
    duration: Number(record.duration) || 0,
    source: record.source || 'local',
    youtubeId: record.youtubeId || null,
    url: record.url || null,
    addedAt: record.addedAt || 0,
    lastPlayedAt: record.lastPlayedAt || 0,
    playCount: record.playCount || 0,
    favorite: Boolean(record.favorite),
    hasCover: Boolean(record.coverBlob),
    missing: !record.fileBlob,
    streamUrl: record.streamUrl || null,
    coverUrl: record.coverUrl || null,
  };
}

function publicLibrary() {
  const tracks = [...state.tracks.values()].map(publicTrack);
  const validIds = new Set(tracks.map((track) => track.id));
  const playlists = state.playlists.map((playlist) => ({
    id: playlist.id,
    name: playlist.name,
    trackIds: playlist.trackIds.filter((id) => validIds.has(id)),
    createdAt: playlist.createdAt,
    updatedAt: playlist.updatedAt,
  }));
  return { tracks, playlists };
}

function emitLibrary() {
  const library = publicLibrary();
  for (const listener of [...libraryListeners]) {
    try {
      listener(library);
    } catch (err) {
      console.error('[web-api] library listener failed:', err);
    }
  }
}

async function ensureReady() {
  if (state.ready) return;
  if (!state.readyPromise) {
    state.readyPromise = (async () => {
      const [records, playlists] = await Promise.all([dbGetAll('tracks'), dbGetAll('playlists')]);
      for (const record of records) {
        if (!record || typeof record.id !== 'string' || !record.fileBlob) continue;
        state.tracks.set(record.id, attachRuntime(record));
      }
      state.playlists = playlists
        .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
        .map((p) => ({
          id: p.id,
          name: p.name,
          trackIds: Array.isArray(p.trackIds) ? p.trackIds.filter((id) => typeof id === 'string') : [],
          createdAt: p.createdAt || Date.now(),
          updatedAt: p.updatedAt || p.createdAt || Date.now(),
        }));
      state.ready = true;
    })().catch((err) => {
      state.readyPromise = null;
      throw err;
    });
  }
  await state.readyPromise;
}

async function saveTrack(record) {
  await dbPut('tracks', stripRuntime(record));
}

async function savePlaylist(playlist) {
  await dbPut('playlists', { ...playlist, trackIds: [...playlist.trackIds] });
}

/* -------------------------------------------------------------------------- */
/* Platform capabilities                                                      */
/* -------------------------------------------------------------------------- */

function getCapabilities() {
  const platform = nativePlatform();
  const native = platform !== 'web';
  return {
    localFiles: true,
    folders: !native,
    youtube: false,
    cookies: false,
    downloads: false,
    windowControls: false,
    openDataFolder: !native,
    platform: native ? 'mobile' : 'web',
    nativePlatform: platform,
  };
}

function getAppInfo() {
  return {
    version: pkg.version,
    dataDir: 'On-device library (IndexedDB)',
    downloadsDir: '',
    coversDir: '',
    packaged: false,
    platform: nativePlatform() === 'web' ? 'web' : 'mobile',
    nativePlatform: nativePlatform(),
    capabilities: getCapabilities(),
  };
}

function buildState() {
  return {
    settings: {
      downloadDir: 'On-device storage',
      audioFormat: 'mp3',
      concurrency: 2,
      theme: getStoredTheme(),
    },
    tools: {
      ytdlp: { available: false, path: null, version: null },
      ffmpeg: { available: false, path: null, version: null },
    },
    cookies: { exists: false, count: 0, domains: [], updatedAt: null, size: 0 },
    app: getAppInfo(),
  };
}

/* -------------------------------------------------------------------------- */
/* File picking + importing                                                   */
/* -------------------------------------------------------------------------- */

function pickFilesFromInput({ multiple = true, directory = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (directory) {
      input.webkitdirectory = true;
      input.setAttribute('webkitdirectory', '');
    } else {
      input.accept = 'audio/*,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.wav,.webm';
      if (multiple) input.multiple = true;
    }
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.opacity = '0';
    input.style.pointerEvents = 'none';
    document.body.appendChild(input);
    let settled = false;
    let focusTimer = null;
    const cleanup = (files) => {
      if (settled) return;
      settled = true;
      clearTimeout(focusTimer);
      window.removeEventListener('focus', onFocus);
      input.remove();
      resolve(files);
    };
    const onFocus = () => {
      // Some older WebViews never fire "cancel"; if the window regains focus
      // without a selection, treat it as cancelled.
      focusTimer = setTimeout(() => {
        if (!input.files || !input.files.length) cleanup([]);
      }, 900);
    };
    input.addEventListener('change', () => cleanup(Array.from(input.files || [])));
    input.addEventListener('cancel', () => cleanup([]));
    window.addEventListener('focus', onFocus);
    input.click();
  });
}

function probeDuration(blob) {
  return new Promise((resolve) => {
    let url;
    try {
      url = URL.createObjectURL(blob);
    } catch {
      resolve(0);
      return;
    }
    const audio = new Audio();
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
      resolve(value);
    };
    const timer = setTimeout(() => finish(0), 4000);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) finish(audio.duration);
      else finish(0);
    });
    audio.addEventListener('error', () => finish(0));
    audio.src = url;
  });
}

async function importFiles(files) {
  await ensureReady();
  const list = Array.from(files || []).filter((file) => file && typeof file.name === 'string');
  const result = { added: 0, skipped: 0, failed: 0, errors: [], scanned: 0 };
  if (!list.length) return result;

  const existingSignatures = new Set([...state.tracks.values()].map((track) => track.signature).filter(Boolean));
  let parseBlob = null;
  try {
    const mod = await import('music-metadata');
    parseBlob = mod.parseBlob || (mod.default && mod.default.parseBlob) || null;
  } catch (err) {
    console.warn('[web-api] metadata parser unavailable:', err && err.message);
  }

  for (const file of list) {
    const ext = extensionOf(file.name);
    const looksAudio = AUDIO_EXTENSIONS.has(ext) || String(file.type || '').startsWith('audio/');
    if (!looksAudio) continue;
    result.scanned += 1;

    const signature = `${file.name}|${file.size}|${file.lastModified}`;
    if (existingSignatures.has(signature)) {
      result.skipped += 1;
      continue;
    }

    try {
      let meta = null;
      if (parseBlob) {
        try {
          meta = await parseBlob(file, { duration: true, skipCovers: false });
        } catch (err) {
          console.warn('[web-api] could not read tags for', file.name, err && err.message);
        }
      }
      const common = (meta && meta.common) || {};
      const format = (meta && meta.format) || {};
      const picture = Array.isArray(common.picture) && common.picture.length ? common.picture[0] : null;
      let coverBlob = null;
      if (picture && picture.data && picture.data.byteLength) {
        const coverType = picture.format || 'image/jpeg';
        coverBlob = new Blob([picture.data], { type: coverType });
      }
      let duration = Number(format.duration);
      if (!Number.isFinite(duration) || duration <= 0) duration = await probeDuration(file);
      const now = Date.now();
      const record = {
        id: makeId(),
        title: String(common.title || '').trim() || baseName(file.name),
        artist: String(common.artist || common.albumartist || '').trim() || 'Unknown Artist',
        album: String(common.album || '').trim() || 'Unknown Album',
        albumArtist: String(common.albumartist || common.artist || '').trim() || 'Unknown Artist',
        genre: Array.isArray(common.genre) ? common.genre.join(', ') : String(common.genre || ''),
        year: Number.isFinite(Number(common.year)) && Number(common.year) > 0 ? Number(common.year) : null,
        trackNumber: common.track && Number.isFinite(Number(common.track.no)) ? Number(common.track.no) : null,
        duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
        source: 'local',
        youtubeId: null,
        url: null,
        addedAt: now,
        lastPlayedAt: 0,
        playCount: 0,
        favorite: false,
        fileName: file.name,
        mime: file.type || MIME_BY_EXT[ext] || 'application/octet-stream',
        size: file.size || 0,
        lastModified: file.lastModified || 0,
        signature,
        fileBlob: file,
        coverBlob,
        coverMime: coverBlob ? coverBlob.type : null,
      };
      const recordWithUrls = attachRuntime(record);
      await saveTrack(recordWithUrls);
      state.tracks.set(recordWithUrls.id, recordWithUrls);
      existingSignatures.add(signature);
      result.added += 1;
    } catch (err) {
      result.failed += 1;
      const message = (err && err.message) || 'Could not read this file.';
      result.errors.push(`${file.name}: ${message}`);
    }
  }

  if (result.added > 0) emitLibrary();
  return result;
}

/* -------------------------------------------------------------------------- */
/* Playlist helpers (same rules as electron/store.cjs)                        */
/* -------------------------------------------------------------------------- */

function cleanPlaylistName(name) {
  const cleaned = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
  if (!cleaned) throw new Error('Give your playlist a name.');
  if (cleaned.length > MAX_PLAYLIST_NAME) {
    throw new Error(`Playlist names can be up to ${MAX_PLAYLIST_NAME} characters.`);
  }
  return cleaned;
}

function assertUniquePlaylistName(name, exceptId = null) {
  const lower = name.toLowerCase();
  const clash = state.playlists.find((p) => p.id !== exceptId && p.name.toLowerCase() === lower);
  if (clash) throw new Error(`You already have a playlist called “${clash.name}”.`);
}

function getPlaylist(id) {
  const playlist = state.playlists.find((p) => p.id === id);
  if (!playlist) throw new Error('That playlist no longer exists.');
  return playlist;
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

export function createWebApi() {
  const noop = () => {};
  const unsub = () => noop;

  const api = {
    app: {
      openDataFolder: async () => {
        throw new Error('On mobile, your library is stored inside ENHAPLAYER’s app storage.');
      },
      openExternal: async (rawUrl) => {
        let url;
        try {
          url = new URL(String(rawUrl));
        } catch {
          throw new Error('Invalid link.');
        }
        if (!/^https?:$/.test(url.protocol)) throw new Error('Only web links can be opened.');
        window.open(url.toString(), '_blank', 'noopener,noreferrer');
        return true;
      },
    },
    win: {
      minimize: noop,
      toggleMaximize: noop,
      close: noop,
      onMaximized: unsub,
    },
    library: {
      get: async () => {
        await ensureReady();
        return publicLibrary();
      },
      pickFiles: async () => pickFilesFromInput({ multiple: true }),
      pickFolder: async () => {
        // Android WebView has no folder picker; fall back to multi-file selection.
        if (nativePlatform() !== 'web') return pickFilesFromInput({ multiple: true });
        return pickFilesFromInput({ multiple: true, directory: true });
      },
      importPaths: async (items) => {
        const files = (Array.isArray(items) ? items : []).filter((item) => item instanceof Blob || (item && typeof item.name === 'string'));
        if (!files.length) {
          return { added: 0, skipped: 0, failed: 0, errors: [], scanned: 0 };
        }
        return importFiles(files);
      },
      toggleFavorite: async (id) => {
        await ensureReady();
        const track = state.tracks.get(String(id || ''));
        if (!track) throw new Error('That song is no longer in your library.');
        track.favorite = !track.favorite;
        await saveTrack(track);
        emitLibrary();
        return { favorite: track.favorite };
      },
      recordPlay: async (id) => {
        await ensureReady();
        const track = state.tracks.get(String(id || ''));
        if (!track) return true;
        track.lastPlayedAt = Date.now();
        track.playCount = (track.playCount || 0) + 1;
        await saveTrack(track).catch(() => {});
        emitLibrary();
        return true;
      },
      removeTracks: async (ids) => {
        await ensureReady();
        const remove = new Set((Array.isArray(ids) ? ids : []).map(String));
        const removed = [...remove].filter((id) => state.tracks.has(id));
        if (!removed.length) return { removed: 0 };
        const now = Date.now();
        for (const id of removed) {
          revokeRuntime(state.tracks.get(id));
          state.tracks.delete(id);
          await dbDelete('tracks', id).catch(() => {});
        }
        let playlistsChanged = false;
        for (const playlist of state.playlists) {
          const before = playlist.trackIds.length;
          playlist.trackIds = playlist.trackIds.filter((id) => !remove.has(id));
          if (playlist.trackIds.length !== before) {
            playlist.updatedAt = now;
            playlistsChanged = true;
            await savePlaylist(playlist).catch(() => {});
          }
        }
        if (playlistsChanged) {
          /* playlists were persisted above */
        }
        emitLibrary();
        return { removed: removed.length };
      },
      clear: async () => {
        await ensureReady();
        const removed = state.tracks.size;
        for (const track of state.tracks.values()) revokeRuntime(track);
        state.tracks.clear();
        state.playlists = [];
        await Promise.all([dbClear('tracks'), dbClear('playlists')]);
        emitLibrary();
        return { removed };
      },
      onUpdated: (callback) => {
        libraryListeners.add(callback);
        return () => libraryListeners.delete(callback);
      },
    },
    playlists: {
      create: async (name) => {
        await ensureReady();
        const cleaned = cleanPlaylistName(name);
        assertUniquePlaylistName(cleaned);
        const now = Date.now();
        const playlist = { id: makeId(), name: cleaned, trackIds: [], createdAt: now, updatedAt: now };
        state.playlists.push(playlist);
        await savePlaylist(playlist);
        emitLibrary();
        return { ...playlist, trackIds: [...playlist.trackIds] };
      },
      rename: async (id, name) => {
        await ensureReady();
        const playlist = getPlaylist(String(id || ''));
        const cleaned = cleanPlaylistName(name);
        assertUniquePlaylistName(cleaned, playlist.id);
        playlist.name = cleaned;
        playlist.updatedAt = Date.now();
        await savePlaylist(playlist);
        emitLibrary();
        return { ...playlist, trackIds: [...playlist.trackIds] };
      },
      remove: async (id) => {
        await ensureReady();
        const playlistId = String(id || '');
        const before = state.playlists.length;
        state.playlists = state.playlists.filter((p) => p.id !== playlistId);
        if (state.playlists.length === before) return { removed: false };
        await dbDelete('playlists', playlistId);
        emitLibrary();
        return { removed: true };
      },
      addTracks: async (id, trackIds) => {
        await ensureReady();
        if (!Array.isArray(trackIds) || !trackIds.length) throw new Error('No songs were selected.');
        const playlist = getPlaylist(String(id || ''));
        const valid = new Set(state.tracks.keys());
        const existing = new Set(playlist.trackIds);
        let added = 0;
        for (const trackId of trackIds.map(String)) {
          if (!valid.has(trackId) || existing.has(trackId)) continue;
          playlist.trackIds.push(trackId);
          existing.add(trackId);
          added += 1;
        }
        if (added) {
          playlist.updatedAt = Date.now();
          await savePlaylist(playlist);
          emitLibrary();
        }
        return { added };
      },
      removeTrack: async (id, trackId) => {
        await ensureReady();
        const playlist = getPlaylist(String(id || ''));
        const before = playlist.trackIds.length;
        playlist.trackIds = playlist.trackIds.filter((t) => t !== String(trackId || ''));
        if (playlist.trackIds.length !== before) {
          playlist.updatedAt = Date.now();
          await savePlaylist(playlist);
          emitLibrary();
          return { removed: true };
        }
        return { removed: false };
      },
      reorder: async (id, from, to) => {
        await ensureReady();
        const playlist = getPlaylist(String(id || ''));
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
          return { changed: false };
        }
        const [moved] = playlist.trackIds.splice(from, 1);
        playlist.trackIds.splice(to, 0, moved);
        playlist.updatedAt = Date.now();
        await savePlaylist(playlist);
        emitLibrary();
        return { changed: true };
      },
    },
    settings: {
      getState: async () => {
        await ensureReady();
        return buildState();
      },
      update: async (patch) => {
        await ensureReady();
        if (patch && typeof patch.theme === 'string') {
          const theme = normalizeTheme(patch.theme);
          applyTheme(theme);
        }
        return buildState();
      },
      chooseDownloadDir: async () => ({ cancelled: true, state: await api.settings.getState() }),
      refreshTools: async () => api.settings.getState(),
    },
    cookies: {
      importFile: async () => {
        throw new Error('Cookies are only used for YouTube downloads in the desktop app.');
      },
      remove: async () => api.settings.getState(),
    },
    youtube: {
      preview: async () => {
        throw new Error('YouTube downloads need the desktop version of ENHAPLAYER (yt-dlp + ffmpeg).');
      },
      start: async () => {
        throw new Error('YouTube downloads need the desktop version of ENHAPLAYER (yt-dlp + ffmpeg).');
      },
      list: async () => [],
      cancel: async () => ({ canceled: false }),
      cancelAll: async () => ({ canceled: 0 }),
      clearFinished: async () => ({ cleared: 0 }),
      onUpdated: unsub,
      onBatchDone: unsub,
    },
    files: {
      getPathForFile: (file) => (file instanceof Blob || (file && typeof file.name === 'string') ? file : ''),
    },
  };

  return api;
}

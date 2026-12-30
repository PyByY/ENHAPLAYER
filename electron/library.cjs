'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const AUDIO_EXTENSIONS = [
  '.mp3',
  '.m4a',
  '.aac',
  '.flac',
  '.ogg',
  '.oga',
  '.opus',
  '.wav',
  '.webm',
];

const FOLDER_COVER_NAMES = ['cover.jpg', 'cover.jpeg', 'cover.png', 'cover.webp', 'folder.jpg', 'folder.jpeg', 'folder.png', 'front.jpg', 'front.jpeg', 'front.png'];

let metadataModule = null;
async function getMetadataModule() {
  if (!metadataModule) metadataModule = await import('music-metadata');
  return metadataModule;
}

function isAudioFile(filePath) {
  return AUDIO_EXTENSIONS.includes(path.extname(filePath).toLowerCase());
}

function stripExt(filePath) {
  return path.basename(filePath, path.extname(filePath));
}

function imageExtension(format, fallbackExt = '') {
  const value = String(format || '').toLowerCase();
  if (value.includes('png')) return 'png';
  if (value.includes('webp')) return 'webp';
  if (value.includes('gif')) return 'jpg';
  const ext = String(fallbackExt).toLowerCase().replace('.', '');
  if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return ext === 'jpeg' ? 'jpg' : ext;
  return 'jpg';
}

function writeCoverFile(coverDir, id, data, ext) {
  const coverFile = `${id}.${ext}`;
  fs.mkdirSync(coverDir, { recursive: true });
  fs.writeFileSync(path.join(coverDir, coverFile), data);
  return coverFile;
}

function findFolderCover(dir) {
  try {
    const entries = fs.readdirSync(dir);
    const lower = new Map(entries.map((name) => [name.toLowerCase(), name]));
    for (const candidate of FOLDER_COVER_NAMES) {
      if (lower.has(candidate)) return path.join(dir, lower.get(candidate));
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Reads tags from an audio file and writes cached cover art into the store's
 * cover directory. Missing or broken tags never stop a track from being added.
 */
async function buildTrackFromFile(filePath, options) {
  const { store, id, source = 'local', defaults = {} } = options;
  const { parseFile } = await getMetadataModule();

  let common = {};
  let format = {};
  try {
    const meta = await parseFile(filePath, { duration: true, skipCovers: false });
    common = meta.common || {};
    format = meta.format || {};
  } catch (err) {
    // A file with broken tags can still be played; keep going with defaults.
    if (source !== 'local') console.warn('[library] Tag read warning:', err.message);
  }

  const title = cleanText(common.title) || cleanText(defaults.title) || stripExt(filePath);
  const artist =
    cleanText(common.artist) ||
    cleanText(common.albumartist) ||
    cleanText(Array.isArray(common.performers) ? common.performers.join(', ') : '') ||
    cleanText(defaults.uploader) ||
    cleanText(defaults.artist) ||
    'Unknown Artist';
  const albumArtist = cleanText(common.albumartist) || artist;
  const album = cleanText(common.album) || cleanText(defaults.album) || 'Unknown Album';
  const durationRaw = Number(format.duration);
  const duration = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : Number(defaults.duration) || 0;

  // Cover art: explicit fallback image (YouTube thumbnail) wins when requested,
  // then embedded art, then a cover image sitting next to the audio file.
  let coverFile = null;
  const tryFallback = async () => {
    if (!options.fallbackImage) return null;
    try {
      const ext = imageExtension('', path.extname(options.fallbackImage));
      const data = await fsp.readFile(options.fallbackImage);
      if (!data.length) return null;
      return writeCoverFile(store.coversDir, id, data, ext);
    } catch {
      return null;
    }
  };
  const tryEmbedded = () => {
    const pic = Array.isArray(common.picture) ? common.picture[0] : null;
    if (!pic || !pic.data) return null;
    try {
      const data = Buffer.from(pic.data);
      if (!data.length) return null;
      return writeCoverFile(store.coversDir, id, data, imageExtension(pic.format));
    } catch {
      return null;
    }
  };
  const tryFolder = async () => {
    const folderImage = findFolderCover(path.dirname(filePath));
    if (!folderImage) return null;
    try {
      const data = await fsp.readFile(folderImage);
      if (!data.length) return null;
      return writeCoverFile(store.coversDir, id, data, imageExtension('', path.extname(folderImage)));
    } catch {
      return null;
    }
  };

  if (options.preferFallbackImage) {
    coverFile = (await tryFallback()) || tryEmbedded() || (await tryFolder());
  } else {
    coverFile = tryEmbedded() || (await tryFallback()) || (await tryFolder());
  }

  return {
    id,
    title: truncate(title, 200),
    artist: truncate(artist, 160),
    album: truncate(album, 160),
    albumArtist: truncate(albumArtist, 160),
    genre:
      cleanText(
        Array.isArray(common.genres) ? common.genres[0] : Array.isArray(common.genre) ? common.genre[0] : common.genre
      ) || '',
    year: Number.isFinite(common.year) ? common.year : null,
    trackNumber: resolveTrackNumber(common),
    duration: Math.round(duration * 1000) / 1000,
    filePath: path.resolve(filePath),
    coverFile,
    source,
    youtubeId: defaults.youtubeId || null,
    url: defaults.url || null,
    addedAt: defaults.addedAt || Date.now(),
    lastPlayedAt: 0,
    playCount: 0,
    favorite: false,
  };
}

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim();
}

// music-metadata has used both `trackNumber` (v11+) and `track.no` over time.
function resolveTrackNumber(common) {
  if (!common) return null;
  if (Number.isFinite(common.trackNumber)) return common.trackNumber;
  if (common.track && Number.isFinite(common.track.no)) return common.track.no;
  return null;
}

function truncate(value, max) {
  const text = String(value || '');
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function sanitizeFilename(name, maxLength = 110) {
  let cleaned = String(name || '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if (!cleaned) cleaned = 'Untitled';
  if (cleaned.length > maxLength) cleaned = cleaned.slice(0, maxLength).trim();
  return cleaned || 'Untitled';
}

/** Returns a non-colliding destination path inside dir for baseName + ext. */
function uniqueDestination(dir, baseName, ext) {
  const cleanBase = sanitizeFilename(baseName);
  const extension = ext.startsWith('.') ? ext : `.${ext}`;
  let candidate = path.join(dir, `${cleanBase}${extension}`);
  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${cleanBase} (${counter})${extension}`);
    counter += 1;
  }
  return candidate;
}

async function collectAudioFiles(inputPaths) {
  const out = [];
  const seenFiles = new Set();
  const seenDirs = new Set();

  async function walk(target) {
    let stat;
    try {
      stat = await fsp.stat(target); // follows symlinks
    } catch {
      return;
    }
    if (stat.isFile()) {
      if (!isAudioFile(target)) return;
      const resolved = path.resolve(target);
      if (!seenFiles.has(resolved)) {
        seenFiles.add(resolved);
        out.push(resolved);
      }
      return;
    }
    if (!stat.isDirectory()) return;
    let realDir;
    try {
      realDir = await fsp.realpath(target);
    } catch {
      realDir = path.resolve(target);
    }
    if (seenDirs.has(realDir)) return;
    seenDirs.add(realDir);
    let entries;
    try {
      entries = await fsp.readdir(target, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = path.join(target, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile() || entry.isSymbolicLink()) await walk(full);
    }
  }

  for (const target of inputPaths) await walk(target);
  return out;
}

async function importLocalPaths(inputPaths, store, { onProgress } = {}) {
  const paths = Array.isArray(inputPaths) ? inputPaths.filter((p) => typeof p === 'string' && p) : [];
  const errors = [];
  if (!paths.length) {
    return { added: 0, skipped: 0, failed: 0, errors: [] };
  }

  for (const p of paths) {
    if (!fs.existsSync(p)) errors.push({ file: p, message: 'Path does not exist' });
  }

  const files = await collectAudioFiles(paths);
  const existing = new Set(store.library.tracks.map((t) => path.resolve(t.filePath)));
  const toProcess = [];
  let skipped = 0;
  for (const file of files) {
    if (existing.has(file)) skipped += 1;
    else {
      toProcess.push(file);
      existing.add(file);
    }
  }

  const addedTracks = [];
  const batchSize = 6;
  for (let offset = 0; offset < toProcess.length; offset += batchSize) {
    const chunk = toProcess.slice(offset, offset + batchSize);
    const results = await Promise.all(
      chunk.map(async (file) => {
        try {
          return await buildTrackFromFile(file, {
            store,
            id: require('node:crypto').randomUUID(),
            source: 'local',
          });
        } catch (err) {
          return { __error: err, file };
        }
      })
    );
    for (const result of results) {
      if (result && result.__error) {
        errors.push({ file: result.file, message: result.__error.message || 'Could not read file' });
      } else if (result) {
        addedTracks.push(result);
      }
    }
    if (typeof onProgress === 'function') {
      onProgress(Math.min(offset + batchSize, toProcess.length), toProcess.length);
    }
  }

  if (addedTracks.length) store.addTracks(addedTracks);

  return {
    added: addedTracks.length,
    skipped,
    failed: errors.length,
    errors: errors.slice(0, 5).map((e) => `${path.basename(e.file)}: ${e.message}`),
    scanned: files.length,
  };
}

module.exports = {
  AUDIO_EXTENSIONS,
  isAudioFile,
  buildTrackFromFile,
  collectAudioFiles,
  importLocalPaths,
  sanitizeFilename,
  uniqueDestination,
  findFolderCover,
};

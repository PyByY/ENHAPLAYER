'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const home = os.homedir();
const EXTRA_DIRS = [
  path.join(home, '.local', 'bin'),
  path.join(home, 'bin'),
  '/usr/local/bin',
  '/usr/bin',
  '/bin',
  '/snap/bin',
];

function candidatePaths(name) {
  const dirs = [];
  for (const entry of String(process.env.PATH || '').split(path.delimiter)) {
    if (entry) dirs.push(entry);
  }
  for (const dir of EXTRA_DIRS) dirs.push(dir);
  const seen = new Set();
  const out = [];
  for (const dir of dirs) {
    const full = path.join(dir, name);
    if (!seen.has(full)) {
      seen.add(full);
      out.push(full);
    }
  }
  return out;
}

function findExecutable(name) {
  for (const full of candidatePaths(name)) {
    try {
      const stat = fs.statSync(full);
      if (!stat.isFile()) continue;
      fs.accessSync(full, fs.constants.X_OK);
      return full;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

function readVersion(bin, args, pattern) {
  try {
    const out = execFileSync(bin, args, {
      encoding: 'utf8',
      timeout: 8000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const first = String(out).split(/\r?\n/).find((line) => line.trim()) || '';
    if (pattern) {
      const match = first.match(pattern);
      if (match) return match[1];
    }
    return first.trim().slice(0, 80);
  } catch {
    return null;
  }
}

let cached = null;

function detectTools() {
  const ytdlpPath = findExecutable('yt-dlp');
  const ffmpegPath = findExecutable('ffmpeg');
  const ytdlpVersion = ytdlpPath ? readVersion(ytdlpPath, ['--version']) : null;
  const ffmpegVersion = ffmpegPath
    ? readVersion(ffmpegPath, ['-version'], /ffmpeg version\s+(\S+)/i)
    : null;
  return {
    ytdlp: {
      available: Boolean(ytdlpPath && ytdlpVersion),
      path: ytdlpPath,
      version: ytdlpVersion,
    },
    ffmpeg: {
      available: Boolean(ffmpegPath && ffmpegVersion),
      path: ffmpegPath,
      version: ffmpegVersion,
    },
  };
}

function getTools(force = false) {
  if (!cached || force) cached = detectTools();
  return cached;
}

function stripAnsi(text) {
  // eslint-disable-next-line no-control-regex
  return String(text || '').replace(/\u001b\[[0-9;]*m/g, '');
}

module.exports = { getTools, stripAnsi };

'use strict';

const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Notification,
  protocol,
  shell,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

const { Store } = require('./store.cjs');
const { getTools } = require('./tools.cjs');
const { AUDIO_EXTENSIONS, importLocalPaths } = require('./library.cjs');
const { YouTubeService } = require('./youtube.cjs');

const APP_NAME = 'ENHAPLAYER';
const isDev = !app.isPackaged && Boolean(process.env.VITE_DEV_SERVER_URL);

app.setName(APP_NAME);
if (process.platform === 'linux') {
  try {
    app.setDesktopName('io.enhaplayer.Music.desktop');
  } catch {
    /* optional on some desktops */
  }
}

const portableExecutableDir = process.env.PORTABLE_EXECUTABLE_DIR
  ? path.resolve(process.env.PORTABLE_EXECUTABLE_DIR)
  : null;
const portableDataDir = portableExecutableDir
  ? path.join(portableExecutableDir, 'ENHAPLAYER-data')
  : null;

function writablePortableDataDir() {
  if (!portableDataDir) return null;
  try {
    fs.mkdirSync(portableDataDir, { recursive: true });
    fs.accessSync(portableDataDir, fs.constants.W_OK);
    return portableDataDir;
  } catch {
    // Portable builds can be launched from read-only locations. In that case,
    // keep the app usable by falling back to the normal per-user data folder.
    return null;
  }
}

const dataDirOverride = process.env.ENHAPLAYER_USER_DATA_DIR
  ? path.resolve(process.env.ENHAPLAYER_USER_DATA_DIR)
  : writablePortableDataDir() || path.join(app.getPath('appData'), 'enhaplayer');
app.setPath('userData', dataDirOverride);

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

/** @type {Store | null} */
let store = null;
/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {YouTubeService | null} */
let youtube = null;

const MIME_TYPES = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function mimeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function iconPath() {
  const devIcon = path.join(__dirname, '..', 'build', 'icon.png');
  const packagedIcon = path.join(process.resourcesPath || '', 'icon.png');
  if (app.isPackaged && fs.existsSync(packagedIcon)) return packagedIcon;
  return fs.existsSync(devIcon) ? devIcon : undefined;
}

/* -------------------------------------------------------------------------- */
/* Media protocol (supports HTTP Range so audio seeking works)                */
/* -------------------------------------------------------------------------- */

function parseRange(rangeHeader, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === '' && rawEnd === '') return null;
  let start;
  let end;
  if (rawStart === '') {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return { invalid: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? size - 1 : Math.min(Number(rawEnd), size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size || start < 0) {
    return { invalid: true };
  }
  return { start, end };
}

function registerMediaProtocol() {
  protocol.handle('media', async (request) => {
    try {
      if (!store) return new Response('Not ready', { status: 503 });
      const url = new URL(request.url);
      const kind = url.hostname;
      const id = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      if (!id || id.includes('/') || id.includes('\\') || id.includes('..')) {
        return new Response('Not found', { status: 404 });
      }

      let filePath = null;
      if (kind === 'track') {
        const track = store.getRawTrack(id);
        if (!track) return new Response('Not found', { status: 404 });
        filePath = track.filePath;
      } else if (kind === 'cover') {
        const track = store.getRawTrack(id);
        if (!track || !track.coverFile) return new Response('Not found', { status: 404 });
        filePath = path.join(store.coversDir, track.coverFile);
      } else {
        return new Response('Not found', { status: 404 });
      }

      let stat;
      try {
        stat = fs.statSync(filePath);
      } catch {
        return new Response('Not found', { status: 404 });
      }
      if (!stat.isFile()) return new Response('Not found', { status: 404 });

      const baseHeaders = {
        'Content-Type': mimeFor(filePath),
        'Accept-Ranges': 'bytes',
        'Cache-Control': kind === 'cover' ? 'private, max-age=86400' : 'no-store',
      };

      if (request.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { ...baseHeaders, 'Content-Length': String(stat.size) },
        });
      }

      const rangeHeader = request.headers.get('range');
      if (rangeHeader) {
        const range = parseRange(rangeHeader, stat.size);
        if (range && range.invalid) {
          return new Response(null, {
            status: 416,
            headers: { ...baseHeaders, 'Content-Range': `bytes */${stat.size}` },
          });
        }
        if (range) {
          const { start, end } = range;
          const stream = fs.createReadStream(filePath, { start, end });
          return new Response(Readable.toWeb(stream), {
            status: 206,
            headers: {
              ...baseHeaders,
              'Content-Range': `bytes ${start}-${end}/${stat.size}`,
              'Content-Length': String(end - start + 1),
            },
          });
        }
      }

      const stream = fs.createReadStream(filePath);
      return new Response(Readable.toWeb(stream), {
        status: 200,
        headers: { ...baseHeaders, 'Content-Length': String(stat.size) },
      });
    } catch (err) {
      console.error('[media] protocol error:', err.message);
      return new Response('Media error', { status: 500 });
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Broadcast helpers                                                          */
/* -------------------------------------------------------------------------- */

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      try {
        win.webContents.send(channel, payload);
      } catch {
        /* window is going away */
      }
    }
  }
}

function emitLibrary() {
  if (!store) return;
  broadcast('library:updated', store.getPublicLibrary());
}

function getAppState() {
  if (!store) throw new Error('ENHAPLAYER is still starting up.');
  const settings = store.getSettings();
  try {
    fs.mkdirSync(settings.downloadDir, { recursive: true });
  } catch {
    /* surfaced when a download starts */
  }
  return {
    settings: { ...settings },
    tools: getTools(false),
    cookies: store.getCookiesInfo(),
    app: {
      version: app.getVersion(),
      dataDir: store.dataDir,
      downloadsDir: settings.downloadDir,
      coversDir: store.coversDir,
      packaged: app.isPackaged,
      platform: 'desktop',
      nativePlatform: process.platform,
      capabilities: {
        localFiles: true,
        folders: true,
        youtube: true,
        cookies: true,
        downloads: true,
        windowControls: true,
        openDataFolder: true,
      },
    },
  };
}

function showBatchNotification(summary) {
  if (!summary || !summary.added) return;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()) return;
  if (!Notification.isSupported()) return;
  try {
    const body =
      summary.added === 1
        ? `“${summary.titles[0] || '1 track'}” was added to your library.`
        : `${summary.added} tracks were added to your library${
            summary.playlistTitle ? ` and saved to “${summary.playlistTitle}”.` : '.'
          }`;
    new Notification({ title: APP_NAME, body, icon: iconPath() }).show();
  } catch {
    /* notifications are optional */
  }
}

/* -------------------------------------------------------------------------- */
/* IPC                                                                        */
/* -------------------------------------------------------------------------- */

function registerIpc() {
  const handle = (channel, handler) => {
    ipcMain.handle(channel, async (event, ...args) => handler(event, ...args));
  };

  /* App ------------------------------------------------------------------ */
  handle('app:openDataFolder', async () => {
    const error = await shell.openPath(store.dataDir);
    if (error) throw new Error(error);
    return true;
  });

  handle('app:openExternal', async (_event, rawUrl) => {
    let url;
    try {
      url = new URL(String(rawUrl));
    } catch {
      throw new Error('Invalid link.');
    }
    if (!/^https?:$/.test(url.protocol)) throw new Error('Only web links can be opened.');
    await shell.openExternal(url.toString());
    return true;
  });

  /* Window controls ------------------------------------------------------- */
  ipcMain.on('win:minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.minimize();
  });
  ipcMain.on('win:toggleMaximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  ipcMain.on('win:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.close();
  });

  /* Library --------------------------------------------------------------- */
  handle('library:get', async () => store.getPublicLibrary());

  handle('library:pickFiles', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || undefined;
    const result = await dialog.showOpenDialog(win, {
      title: 'Import music files',
      buttonLabel: 'Import',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Audio files',
          extensions: AUDIO_EXTENSIONS.map((ext) => ext.replace('.', '')),
        },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    return result.canceled ? [] : result.filePaths;
  });

  handle('library:pickFolder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || undefined;
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose a music folder',
      buttonLabel: 'Import folder',
      properties: ['openDirectory'],
    });
    return result.canceled || !result.filePaths.length ? null : result.filePaths[0];
  });

  handle('library:importPaths', async (_event, paths) => {
    if (!Array.isArray(paths) || !paths.length) {
      return { added: 0, skipped: 0, failed: 0, errors: [], scanned: 0 };
    }
    const cleanPaths = paths.filter((p) => typeof p === 'string' && p.trim()).slice(0, 200);
    const result = await importLocalPaths(cleanPaths, store);
    if (result.added > 0) emitLibrary();
    return result;
  });

  handle('library:toggleFavorite', async (_event, id) => {
    const favorite = store.toggleFavorite(String(id || ''));
    emitLibrary();
    return { favorite };
  });

  handle('library:recordPlay', async (_event, id) => {
    store.recordPlay(String(id || ''));
    emitLibrary();
    return true;
  });

  handle('library:removeTracks', async (_event, ids) => {
    if (!Array.isArray(ids) || !ids.length) return { removed: 0 };
    const removed = store.removeTracks(ids.map(String));
    if (removed) emitLibrary();
    return { removed };
  });

  handle('library:clear', async () => {
    const removed = store.clearLibrary();
    emitLibrary();
    return { removed };
  });

  /* Playlists ------------------------------------------------------------- */
  handle('playlists:create', async (_event, name) => {
    const playlist = store.createPlaylist(name);
    emitLibrary();
    return playlist;
  });

  handle('playlists:rename', async (_event, id, name) => {
    const playlist = store.renamePlaylist(String(id || ''), name);
    emitLibrary();
    return playlist;
  });

  handle('playlists:remove', async (_event, id) => {
    const removed = store.deletePlaylist(String(id || ''));
    if (removed) emitLibrary();
    return { removed };
  });

  handle('playlists:addTracks', async (_event, id, trackIds) => {
    if (!Array.isArray(trackIds) || !trackIds.length) throw new Error('No songs were selected.');
    const added = store.addTracksToPlaylist(String(id || ''), trackIds.map(String));
    if (added) emitLibrary();
    return { added };
  });

  handle('playlists:removeTrack', async (_event, id, trackId) => {
    const removed = store.removeTrackFromPlaylist(String(id || ''), String(trackId || ''));
    if (removed) emitLibrary();
    return { removed };
  });

  handle('playlists:reorder', async (_event, id, from, to) => {
    const changed = store.reorderPlaylist(String(id || ''), from, to);
    if (changed) emitLibrary();
    return { changed };
  });

  /* Settings & cookies ---------------------------------------------------- */
  handle('settings:getState', async () => getAppState());

  handle('settings:update', async (_event, patch) => {
    store.updateSettings(patch || {});
    return getAppState();
  });

  handle('settings:chooseDownloadDir', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || undefined;
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose a download folder',
      buttonLabel: 'Use this folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths.length) {
      return { cancelled: true, state: getAppState() };
    }
    store.setDownloadDir(result.filePaths[0]);
    return { cancelled: false, state: getAppState() };
  });

  handle('settings:refreshTools', async () => {
    getTools(true);
    return getAppState();
  });

  handle('cookies:importFile', async (event, providedPath) => {
    let source = typeof providedPath === 'string' && providedPath ? providedPath : null;
    if (!source) {
      const win = BrowserWindow.fromWebContents(event.sender) || undefined;
      const result = await dialog.showOpenDialog(win, {
        title: 'Import YouTube cookies',
        buttonLabel: 'Import cookies',
        properties: ['openFile'],
        filters: [
          { name: 'Cookies text file', extensions: ['txt', 'cookies'] },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      if (result.canceled || !result.filePaths.length) {
        return { cancelled: true, state: getAppState() };
      }
      source = result.filePaths[0];
    }
    store.importCookies(source);
    return { cancelled: false, state: getAppState() };
  });

  handle('cookies:remove', async () => {
    store.removeCookies();
    return getAppState();
  });

  /* YouTube --------------------------------------------------------------- */
  handle('youtube:preview', async (_event, url) => youtube.preview(url));
  handle('youtube:start', async (_event, payload) => youtube.startDownloads(payload));
  handle('youtube:list', async () => youtube.list());
  handle('youtube:cancel', async (_event, jobId) => youtube.cancel(String(jobId || '')));
  handle('youtube:cancelAll', async () => youtube.cancelAll());
  handle('youtube:clearFinished', async () => youtube.clearFinished());
}

/* -------------------------------------------------------------------------- */
/* Window                                                                     */
/* -------------------------------------------------------------------------- */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1040,
    minHeight: 690,
    show: false,
    frame: false,
    backgroundColor: '#151218',
    title: APP_NAME,
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) mainWindow.show();
  });

  mainWindow.on('maximize', () => {
    if (mainWindow) mainWindow.webContents.send('win:maximized', true);
  });
  mainWindow.on('unmaximize', () => {
    if (mainWindow) mainWindow.webContents.send('win:maximized', false);
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow ? mainWindow.webContents.getURL() : '';
    if (url === current) return;
    if (isDev && process.env.VITE_DEV_SERVER_URL && url.startsWith(process.env.VITE_DEV_SERVER_URL)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    if (process.env.ENHAPLAYER_OPEN_DEVTOOLS === '1') {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

/* -------------------------------------------------------------------------- */
/* App lifecycle                                                              */
/* -------------------------------------------------------------------------- */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const portableDataActive = Boolean(portableDataDir && dataDirOverride === portableDataDir);
    const defaultDownloadDir =
      process.env.ENHAPLAYER_DOWNLOAD_DIR ||
      (portableDataActive
        ? path.join(portableDataDir, 'Downloads')
        : path.join(app.getPath('music'), 'ENHAPLAYER'));
    store = new Store({ dataDir: dataDirOverride, defaultDownloadDir });

    youtube = new YouTubeService({
      store,
      emitQueue: (jobs) => broadcast('youtube:updated', jobs),
      emitBatchDone: (summary) => broadcast('youtube:batchDone', summary),
      emitLibrary,
      notify: showBatchNotification,
    });
    youtube.cleanupStaleTemps();

    registerMediaProtocol();
    registerIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    if (youtube) youtube.shutdown();
  });

  app.on('window-all-closed', () => {
    if (youtube) youtube.shutdown();
    if (process.platform !== 'darwin') app.quit();
  });
}

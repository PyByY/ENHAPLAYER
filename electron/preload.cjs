'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

/**
 * Electron prefixes rejected invoke() errors with a long technical string.
 * Strip it so the UI only ever sees the friendly message we wrote in main.
 */
async function invoke(channel, ...args) {
  try {
    return await ipcRenderer.invoke(channel, ...args);
  } catch (err) {
    let message = String((err && err.message) || err || 'Something went wrong.');
    message = message.replace(/^Error invoking remote method '[^']+':\s*/i, '');
    message = message.replace(/^(?:[A-Za-z]*Error):\s*/i, '');
    throw new Error(message);
  }
}

function subscribe(channel, callback) {
  const listener = (_event, payload) => {
    try {
      callback(payload);
    } catch (err) {
      console.error(`[preload] listener for ${channel} failed:`, err);
    }
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  app: {
    openDataFolder: () => invoke('app:openDataFolder'),
    openExternal: (url) => invoke('app:openExternal', url),
  },
  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggleMaximize'),
    close: () => ipcRenderer.send('win:close'),
    onMaximized: (callback) => subscribe('win:maximized', callback),
  },
  library: {
    get: () => invoke('library:get'),
    pickFiles: () => invoke('library:pickFiles'),
    pickFolder: () => invoke('library:pickFolder'),
    importPaths: (paths) => invoke('library:importPaths', paths),
    toggleFavorite: (id) => invoke('library:toggleFavorite', id),
    recordPlay: (id) => invoke('library:recordPlay', id),
    removeTracks: (ids) => invoke('library:removeTracks', ids),
    clear: () => invoke('library:clear'),
    onUpdated: (callback) => subscribe('library:updated', callback),
  },
  playlists: {
    create: (name) => invoke('playlists:create', name),
    rename: (id, name) => invoke('playlists:rename', id, name),
    remove: (id) => invoke('playlists:remove', id),
    addTracks: (id, trackIds) => invoke('playlists:addTracks', id, trackIds),
    removeTrack: (id, trackId) => invoke('playlists:removeTrack', id, trackId),
    reorder: (id, from, to) => invoke('playlists:reorder', id, from, to),
  },
  settings: {
    getState: () => invoke('settings:getState'),
    update: (patch) => invoke('settings:update', patch),
    chooseDownloadDir: () => invoke('settings:chooseDownloadDir'),
    refreshTools: () => invoke('settings:refreshTools'),
  },
  cookies: {
    importFile: (filePath) => invoke('cookies:importFile', filePath || null),
    remove: () => invoke('cookies:remove'),
  },
  youtube: {
    preview: (url) => invoke('youtube:preview', url),
    start: (payload) => invoke('youtube:start', payload),
    list: () => invoke('youtube:list'),
    cancel: (jobId) => invoke('youtube:cancel', jobId),
    cancelAll: () => invoke('youtube:cancelAll'),
    clearFinished: () => invoke('youtube:clearFinished'),
    onUpdated: (callback) => subscribe('youtube:updated', callback),
    onBatchDone: (callback) => subscribe('youtube:batchDone', callback),
  },
  files: {
    getPathForFile: (file) => {
      try {
        return webUtils.getPathForFile(file) || '';
      } catch {
        return '';
      }
    },
  },
};

contextBridge.exposeInMainWorld('enhaplayer', api);

// Single access point for the backend API.
//
// Desktop Electron exposes the bridge as window.enhaplayer (preload.cjs).
// On Android / the plain web build there is no bridge, so a browser adapter
// backed by IndexedDB provides the same API surface.
import { createWebApi } from './web-api.js';

const desktopApi = typeof window !== 'undefined' ? window.enhaplayer : null;

export const api = desktopApi || createWebApi();

if (typeof window !== 'undefined' && !window.enhaplayer) {
  window.enhaplayer = api;
}

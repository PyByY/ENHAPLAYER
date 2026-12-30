// Resolve playable audio / artwork URLs for a track.
//
// On desktop Electron serves local files over the custom media:// protocol.
// In the browser / Android build there is no custom protocol, so the web
// backend attaches blob URLs (streamUrl / coverUrl) to each public track.

export function trackStreamSrc(track) {
  if (!track) return '';
  if (track.streamUrl) return track.streamUrl;
  if (!track.id) return '';
  return `media://track/${encodeURIComponent(track.id)}`;
}

export function trackCoverSrc(track) {
  if (!track || !track.hasCover) return null;
  if (track.coverUrl) return track.coverUrl;
  if (!track.id) return null;
  return `media://cover/${encodeURIComponent(track.id)}`;
}

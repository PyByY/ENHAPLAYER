import { totalDuration } from './format.js';

export function buildTrackMap(tracks) {
  return new Map(tracks.map((track) => [track.id, track]));
}

export function pickCoverTrack(tracks) {
  if (!tracks || !tracks.length) return null;
  return tracks.find((track) => track.hasCover) || tracks[0];
}

export function albumKeyFor(track) {
  return `${track.albumArtist || track.artist}\u241F${track.album}`;
}

export function buildAlbums(tracks) {
  const groups = new Map();
  for (const track of tracks) {
    const key = albumKeyFor(track);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        album: track.album || 'Unknown Album',
        artist: track.albumArtist || track.artist || 'Unknown Artist',
        tracks: [],
        addedAt: 0,
      });
    }
    const group = groups.get(key);
    group.tracks.push(track);
    group.addedAt = Math.max(group.addedAt, track.addedAt || 0);
  }
  const albums = [...groups.values()].map((group) => {
    group.tracks.sort((a, b) => {
      const na = a.trackNumber || 999;
      const nb = b.trackNumber || 999;
      if (na !== nb) return na - nb;
      return (a.title || '').localeCompare(b.title || '');
    });
    group.duration = totalDuration(group.tracks);
    group.coverTrack = pickCoverTrack(group.tracks);
    group.year = group.tracks.find((t) => t.year)?.year || null;
    return group;
  });
  albums.sort((a, b) => a.album.localeCompare(b.album) || a.artist.localeCompare(b.artist));
  return albums;
}

export function buildArtists(tracks) {
  const groups = new Map();
  for (const track of tracks) {
    const name = track.artist || 'Unknown Artist';
    if (!groups.has(name)) {
      groups.set(name, { key: name, name, tracks: [], addedAt: 0 });
    }
    const group = groups.get(name);
    group.tracks.push(track);
    group.addedAt = Math.max(group.addedAt, track.addedAt || 0);
  }
  const artists = [...groups.values()].map((group) => {
    group.tracks.sort((a, b) => {
      const albumCmp = (a.album || '').localeCompare(b.album || '');
      if (albumCmp !== 0) return albumCmp;
      const na = a.trackNumber || 999;
      const nb = b.trackNumber || 999;
      if (na !== nb) return na - nb;
      return (a.title || '').localeCompare(b.title || '');
    });
    group.coverTrack = pickCoverTrack(group.tracks);
    group.duration = totalDuration(group.tracks);
    group.albumKeys = new Set(group.tracks.map(albumKeyFor));
    return group;
  });
  artists.sort((a, b) => a.name.localeCompare(b.name));
  return artists;
}

export function getPlaylistTracks(playlist, trackMap) {
  if (!playlist) return [];
  return playlist.trackIds.map((id) => trackMap.get(id)).filter(Boolean);
}

export function getPlaylistMosaic(playlist, trackMap, max = 4) {
  if (!playlist) return [];
  const result = [];
  for (const id of playlist.trackIds) {
    const track = trackMap.get(id);
    if (track) result.push(track);
    if (result.length >= max) break;
  }
  return result;
}

export function searchTracks(tracks, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return tracks;
  const terms = q.split(/\s+/).filter(Boolean);
  return tracks.filter((track) => {
    const haystack = `${track.title} ${track.artist} ${track.album} ${track.albumArtist} ${track.genre || ''}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

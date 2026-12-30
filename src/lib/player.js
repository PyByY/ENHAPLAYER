import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { trackCoverSrc, trackStreamSrc } from './media.js';

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function readStoredVolume() {
  try {
    const raw = localStorage.getItem('enhaplayer.volume');
    const value = Number(raw);
    if (raw !== null && Number.isFinite(value)) return Math.min(1, Math.max(0, value));
  } catch {
    /* localStorage can be unavailable */
  }
  return 0.8;
}

/**
 * Owns the single HTMLAudioElement used for playback and exposes a small,
 * queue-aware control surface to the UI.
 */
export function usePlayer({ tracks, onTrackStarted, onError }) {
  const trackMap = useMemo(() => new Map(tracks.map((track) => [track.id, track])), [tracks]);
  const trackMapRef = useRef(trackMap);
  trackMapRef.current = trackMap;
  const onTrackStartedRef = useRef(onTrackStarted);
  onTrackStartedRef.current = onTrackStarted;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const [queue, setQueue] = useState([]);
  const [baseQueue, setBaseQueue] = useState([]);
  const [index, setIndex] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState('off');
  const [currentId, setCurrentId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(readStoredVolume);
  const [muted, setMuted] = useState(false);

  const audioRef = useRef(null);
  const loadedIdRef = useRef(null);
  const currentIdRef = useRef(null);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const baseQueueRef = useRef(baseQueue);
  baseQueueRef.current = baseQueue;
  const indexRef = useRef(index);
  indexRef.current = index;
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const endedRef = useRef(() => {});
  const noticeShownRef = useRef(false);

  /* ---------------------------------------------------------------- */
  /* Core playback                                                     */
  /* ---------------------------------------------------------------- */

  const loadAndPlay = useCallback((id, { autoplay = true } = {}) => {
    const audio = audioRef.current;
    const track = trackMapRef.current.get(id);
    if (!audio || !track) return false;
    currentIdRef.current = id;
    noticeShownRef.current = false;
    setCurrentId(id);
    setDuration(Number(track.duration) || 0);
    setCurrentTime(0);
    if (loadedIdRef.current !== id) {
      loadedIdRef.current = id;
      audio.src = trackStreamSrc(track);
      audio.load();
    } else {
      try {
        audio.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
    if (typeof onTrackStartedRef.current === 'function') {
      onTrackStartedRef.current(id);
    }
    if (autoplay) {
      const promise = audio.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          /* The audio 'error' event reports real failures. */
        });
      }
    }
    return true;
  }, []);

  const playAt = useCallback(
    (newIndex, autoplay = true) => {
      const q = queueRef.current;
      if (newIndex < 0 || newIndex >= q.length) return false;
      indexRef.current = newIndex;
      setIndex(newIndex);
      return loadAndPlay(q[newIndex], { autoplay });
    },
    [loadAndPlay]
  );

  const stop = useCallback(() => {
    const audio = audioRef.current;
    currentIdRef.current = null;
    loadedIdRef.current = null;
    setCurrentId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setQueue([]);
    setBaseQueue([]);
    queueRef.current = [];
    baseQueueRef.current = [];
    indexRef.current = 0;
    setIndex(0);
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
  }, []);

  const playTracks = useCallback(
    (ids, startId, options = {}) => {
      const valid = [];
      const seen = new Set();
      for (const id of Array.isArray(ids) ? ids : []) {
        if (seen.has(id) || !trackMapRef.current.has(id)) continue;
        seen.add(id);
        valid.push(id);
      }
      if (!valid.length) return false;
      const start = valid.includes(startId) ? startId : valid[0];
      const shouldShuffle = Boolean(options.shuffle);
      let order = valid;
      if (shouldShuffle) {
        order = [start, ...shuffleArray(valid.filter((id) => id !== start))];
      }
      setBaseQueue(valid);
      baseQueueRef.current = valid;
      setQueue(order);
      queueRef.current = order;
      const nextIndex = order.indexOf(start);
      setIndex(nextIndex);
      indexRef.current = nextIndex;
      setShuffle(shouldShuffle);
      shuffleRef.current = shouldShuffle;
      return loadAndPlay(start);
    },
    [loadAndPlay]
  );

  const next = useCallback(
    (auto = false) => {
      const q = queueRef.current;
      const idx = indexRef.current;
      const rep = repeatRef.current;
      const audio = audioRef.current;
      if (!q.length) return;

      if (auto && rep === 'one' && currentIdRef.current) {
        if (audio) {
          try {
            audio.currentTime = 0;
          } catch {
            /* ignore */
          }
          const promise = audio.play();
          if (promise && typeof promise.catch === 'function') promise.catch(() => {});
        }
        return;
      }

      let target = idx + 1;
      if (target >= q.length) {
        if (rep === 'all') {
          target = 0;
        } else {
          if (auto) {
            setIsPlaying(false);
            setCurrentTime(audio && Number.isFinite(audio.duration) ? audio.duration : 0);
          }
          return;
        }
      }
      playAt(target);
    },
    [playAt]
  );

  const previous = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const q = queueRef.current;
    const idx = indexRef.current;
    if (!q.length) return;
    let target = idx - 1;
    if (target < 0) {
      if (repeatRef.current === 'all') target = q.length - 1;
      else {
        if (audio) {
          audio.currentTime = 0;
          setCurrentTime(0);
        }
        return;
      }
    }
    playAt(target);
  }, [playAt]);

  endedRef.current = () => next(true);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentIdRef.current) return;
    if (audio.paused) {
      noticeShownRef.current = false;
      const promise = audio.play();
      if (promise && typeof promise.catch === 'function') promise.catch(() => {});
    } else {
      audio.pause();
    }
  }, []);

  const seek = useCallback((time) => {
    const audio = audioRef.current;
    if (!audio) return;
    const max = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    const value = Math.min(Math.max(0, Number(time) || 0), max || Number(time) || 0);
    try {
      audio.currentTime = value;
      setCurrentTime(value);
    } catch {
      /* seeking may fail before metadata is loaded */
    }
  }, []);

  const toggleShuffle = useCallback(() => {
    const q = queueRef.current;
    const idx = indexRef.current;
    if (!shuffleRef.current) {
      const prefix = q.slice(0, idx + 1);
      const suffix = shuffleArray(q.slice(idx + 1));
      const shuffled = [...prefix, ...suffix];
      queueRef.current = shuffled;
      setQueue(shuffled);
      shuffleRef.current = true;
      setShuffle(true);
      return;
    }
    const current = currentIdRef.current;
    let restored = baseQueueRef.current.slice();
    if (current && !restored.includes(current)) restored = [current, ...restored];
    queueRef.current = restored;
    setQueue(restored);
    shuffleRef.current = false;
    setShuffle(false);
    if (current) {
      const nextIndex = Math.max(0, restored.indexOf(current));
      indexRef.current = nextIndex;
      setIndex(nextIndex);
    }
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((value) => (value === 'off' ? 'all' : value === 'all' ? 'one' : 'off'));
  }, []);

  const addToQueue = useCallback(
    (id) => {
      if (!trackMapRef.current.has(id)) return false;
      const q = queueRef.current;
      if (!currentIdRef.current || !q.length) {
        return playTracks([id], id);
      }
      if (!baseQueueRef.current.includes(id)) {
        const nextBase = [...baseQueueRef.current, id];
        baseQueueRef.current = nextBase;
        setBaseQueue(nextBase);
      }
      const nextQueue = [...q, id];
      queueRef.current = nextQueue;
      setQueue(nextQueue);
      return true;
    },
    [playTracks]
  );

  const playNext = useCallback(
    (id) => {
      if (!trackMapRef.current.has(id)) return false;
      const current = currentIdRef.current;
      if (!current || !queueRef.current.length) {
        return playTracks([id], id);
      }
      const nextQueue = [...queueRef.current];
      nextQueue.splice(indexRef.current + 1, 0, id);
      queueRef.current = nextQueue;
      setQueue(nextQueue);

      const nextBase = [...baseQueueRef.current];
      const curPos = nextBase.indexOf(current);
      if (curPos >= 0) nextBase.splice(curPos + 1, 0, id);
      else nextBase.push(id);
      baseQueueRef.current = nextBase;
      setBaseQueue(nextBase);
      return true;
    },
    [playTracks]
  );

  const jumpTo = useCallback(
    (queueIndex) => {
      const q = queueRef.current;
      if (queueIndex < 0 || queueIndex >= q.length) return;
      if (queueIndex === indexRef.current) {
        togglePlay();
        return;
      }
      playAt(queueIndex);
    },
    [playAt, togglePlay]
  );

  const removeFromQueue = useCallback((queueIndex) => {
    const q = queueRef.current;
    if (queueIndex < 0 || queueIndex >= q.length) return;
    const isCurrent = queueIndex === indexRef.current;
    const isPast = queueIndex < indexRef.current;
    const removedId = q[queueIndex];
    const nextQueue = q.filter((_, i) => i !== queueIndex);
    queueRef.current = nextQueue;
    setQueue(nextQueue);

    let nextIndex = indexRef.current;
    if (isPast) nextIndex -= 1;
    indexRef.current = nextIndex;
    setIndex(nextIndex);

    if (isCurrent) {
      // Removing the playing track moves playback to whatever follows it.
      if (nextQueue.length === 0) {
        stop();
      } else {
        const target = Math.min(queueIndex, nextQueue.length - 1);
        playAt(target);
      }
      return;
    }
    if (!nextQueue.includes(removedId)) {
      const nextBase = baseQueueRef.current.filter((id) => id !== removedId);
      baseQueueRef.current = nextBase;
      setBaseQueue(nextBase);
    }
  }, [playAt, stop]);

  const clearUpcoming = useCallback(() => {
    const q = queueRef.current;
    const current = currentIdRef.current;
    if (!current) {
      queueRef.current = [];
      baseQueueRef.current = [];
      setQueue([]);
      setBaseQueue([]);
      indexRef.current = 0;
      setIndex(0);
      return;
    }
    const trimmed = q.slice(0, indexRef.current + 1);
    queueRef.current = trimmed;
    setQueue(trimmed);
    const ids = new Set(trimmed);
    const nextBase = baseQueueRef.current.filter((id) => ids.has(id));
    if (!nextBase.includes(current)) nextBase.push(current);
    baseQueueRef.current = nextBase;
    setBaseQueue(nextBase);
  }, []);

  const setVolume = useCallback((value) => {
    const next = Math.min(1, Math.max(0, Number(value) || 0));
    setVolumeState(next);
    if (next > 0) setMuted(false);
  }, []);

  const toggleMute = useCallback(() => setMuted((value) => !value), []);

  /* ---------------------------------------------------------------- */
  /* Effects                                                           */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = volumeRef.current;
    audioRef.current = audio;

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleTime = () => setCurrentTime(audio.currentTime || 0);
    const handleMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) setDuration(audio.duration);
    };
    const handleEnded = () => endedRef.current();
    const handleError = () => {
      const id = currentIdRef.current;
      if (!id) return;
      setIsPlaying(false);
      if (noticeShownRef.current) return;
      noticeShownRef.current = true;
      const track = trackMapRef.current.get(id);
      const title = track ? `“${track.title}”` : 'this track';
      const message =
        track && track.missing
          ? `${title} could not be found. The file may have been moved, renamed or deleted.`
          : `Couldn’t play ${title}. The file may be moved, damaged or in an unsupported format.`;
      if (typeof onErrorRef.current === 'function') onErrorRef.current(message);
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('timeupdate', handleTime);
    audio.addEventListener('durationchange', handleMeta);
    audio.addEventListener('loadedmetadata', handleMeta);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('timeupdate', handleTime);
      audio.removeEventListener('durationchange', handleMeta);
      audio.removeEventListener('loadedmetadata', handleMeta);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      audio.pause();
      currentIdRef.current = null;
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
    };
  }, []);

  // Keyboard/media-session friendly: keep the queue consistent if a song is
  // removed from the library while it is queued.
  useEffect(() => {
    const current = currentIdRef.current;
    if (current && !trackMap.has(current)) {
      stop();
      return;
    }
    const q = queueRef.current;
    if (!q.length) return;
    const nextQueue = q.filter((id) => trackMap.has(id));
    if (nextQueue.length === q.length) return;
    const nextBase = baseQueueRef.current.filter((id) => trackMap.has(id));
    const nextIndex = Math.min(indexRef.current, Math.max(0, nextQueue.length - 1));
    queueRef.current = nextQueue;
    setQueue(nextQueue);
    baseQueueRef.current = nextBase;
    setBaseQueue(nextBase);
    indexRef.current = nextIndex;
    setIndex(nextIndex);
  }, [trackMap, stop]);

  // Volume + mute persistence.
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = volume;
      audio.muted = muted;
    }
    try {
      localStorage.setItem('enhaplayer.volume', String(volume));
    } catch {
      /* ignore */
    }
  }, [volume, muted]);

  const currentTrack = currentId ? trackMap.get(currentId) || null : null;
  const queueTracks = useMemo(() => queue.map((id) => trackMap.get(id)).filter(Boolean), [queue, trackMap]);

  // Media Session (desktop media controls / lockscreen) best-effort integration.
  // Chromium only accepts http(s)/blob/data artwork, so the local media:// cover
  // is fetched and handed over as a blob URL. On mobile the cover already is a
  // blob URL and can be used directly.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return undefined;
    let cancelled = false;
    let objectUrl = null;
    const apply = (artwork) => {
      if (cancelled) return;
      try {
        navigator.mediaSession.metadata = currentTrack
          ? new MediaMetadata({
              title: currentTrack.title,
              artist: currentTrack.artist,
              album: currentTrack.album,
              artwork,
            })
          : null;
      } catch {
        /* optional API */
      }
    };
    apply([]);
    const coverSrc = trackCoverSrc(currentTrack);
    if (coverSrc) {
      if (/^(blob:|data:|https?:)/i.test(coverSrc)) {
        apply([{ src: coverSrc, sizes: '512x512' }]);
      } else {
        fetch(coverSrc)
          .then((response) => (response.ok ? response.blob() : null))
          .then((blob) => {
            if (!blob || cancelled) return;
            objectUrl = URL.createObjectURL(blob);
            apply([{ src: objectUrl, sizes: '512x512', type: blob.type || 'image/jpeg' }]);
          })
          .catch(() => {});
      }
    }
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [currentTrack]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      /* optional API */
    }
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return undefined;
    const ms = navigator.mediaSession;
    const set = (action, handler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        /* action unsupported */
      }
    };
    set('play', () => {
      const audio = audioRef.current;
      if (audio) audio.play().catch(() => {});
    });
    set('pause', () => {
      const audio = audioRef.current;
      if (audio) audio.pause();
    });
    set('nexttrack', () => next(false));
    set('previoustrack', () => previous());
    set('seekto', (details) => {
      if (details && details.seekTime != null) seek(details.seekTime);
    });
    return () => {
      for (const action of ['play', 'pause', 'nexttrack', 'previoustrack', 'seekto']) set(action, null);
    };
  }, [next, previous, seek]);

  return {
    queue,
    queueTracks,
    index,
    shuffle,
    repeat,
    currentId,
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    muted,
    playTracks,
    togglePlay,
    next: () => next(false),
    previous,
    seek,
    toggleShuffle,
    cycleRepeat,
    addToQueue,
    playNext,
    jumpTo,
    removeFromQueue,
    clearUpcoming,
    setVolume,
    toggleMute,
    stop,
  };
}

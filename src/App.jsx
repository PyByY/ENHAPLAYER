import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, UploadCloud } from 'lucide-react';
import { api } from './lib/api.js';
import { buildAlbums, buildArtists, buildTrackMap } from './lib/library.js';
import { usePlayer } from './lib/player.js';
import { TitleBar } from './components/TitleBar.jsx';
import { Sidebar } from './components/Sidebar.jsx';
import { TopBar } from './components/TopBar.jsx';
import { PlayerBar } from './components/PlayerBar.jsx';
import { QueueDrawer } from './components/QueueDrawer.jsx';
import { Toasts } from './components/Toasts.jsx';
import { PromptModal } from './components/PromptModal.jsx';
import { ConfirmModal } from './components/ConfirmModal.jsx';
import { PlaylistPickerModal } from './components/PlaylistPickerModal.jsx';
import { ImportModal } from './components/ImportModal.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { SongsPage } from './pages/SongsPage.jsx';
import { AlbumsPage } from './pages/AlbumsPage.jsx';
import { AlbumDetailPage } from './pages/AlbumDetailPage.jsx';
import { ArtistsPage } from './pages/ArtistsPage.jsx';
import { ArtistDetailPage } from './pages/ArtistDetailPage.jsx';
import { PlaylistsPage } from './pages/PlaylistsPage.jsx';
import { PlaylistDetailPage } from './pages/PlaylistDetailPage.jsx';
import { FavoritesPage } from './pages/FavoritesPage.jsx';
import { DownloadsPage } from './pages/DownloadsPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { cx, pluralize } from './lib/format.js';
import { applyTheme, normalizeTheme } from './lib/theme.js';

const EMPTY_LIBRARY = { tracks: [], playlists: [] };
const DEFAULT_CAPABILITIES = {
  localFiles: true,
  folders: true,
  youtube: true,
  cookies: true,
  downloads: true,
  windowControls: true,
  openDataFolder: true,
};
const DEFAULT_APP_INFO = { platform: 'desktop', nativePlatform: 'desktop', capabilities: DEFAULT_CAPABILITIES };

function matches(text, terms) {
  const haystack = String(text || '').toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

function isEditableTarget(target) {
  if (!target || !(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return true;
  if (target.isContentEditable) return true;
  if (target.closest('input, textarea, select, button, [role="button"], [role="menu"], [role="dialog"]')) return true;
  return false;
}

export default function App() {
  const [library, setLibrary] = useState(EMPTY_LIBRARY);
  const [appState, setAppState] = useState(null);
  const [downloads, setDownloads] = useState([]);
  const [history, setHistory] = useState([{ view: 'home' }]);
  const [search, setSearch] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [maximized, setMaximized] = useState(false);
  const [bootError, setBootError] = useState('');
  const [focusToken, setFocusToken] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [booted, setBooted] = useState(false);
  const searchRef = useRef(null);
  const contentRef = useRef(null);
  const dragDepthRef = useRef(0);
  const toastIdRef = useRef(0);
  const route = history[history.length - 1];

  /* ------------------------------------------------------------------ */
  /* Toasts                                                              */
  /* ------------------------------------------------------------------ */

  const dismissToast = useCallback((id) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const toast = useCallback((message, type = 'info', duration) => {
    const id = ++toastIdRef.current;
    const fallback = type === 'error' ? 6500 : type === 'loading' ? 0 : 4200;
    const item = { id, message, type, duration: duration === undefined ? fallback : duration };
    setToasts((list) => [...list.slice(-3), item]);
    return id;
  }, []);

  const toastRef = useRef(toast);
  toastRef.current = toast;

  /* ------------------------------------------------------------------ */
  /* Playback                                                            */
  /* ------------------------------------------------------------------ */

  const handleTrackStarted = useCallback((id) => {
    api.library.recordPlay(id).catch(() => {});
  }, []);

  const handlePlaybackError = useCallback((message) => {
    toastRef.current(message, 'error');
  }, []);

  const player = usePlayer({
    tracks: library.tracks,
    onTrackStarted: handleTrackStarted,
    onError: handlePlaybackError,
  });

  /* ------------------------------------------------------------------ */
  /* Navigation                                                          */
  /* ------------------------------------------------------------------ */

  const currentRef = useRef(route);
  currentRef.current = route;

  const navigateRoot = useCallback((next) => {
    const current = currentRef.current;
    if (current.view === next.view && (current.id || null) === (next.id || null)) return;
    setHistory((stack) => [...stack, next]);
  }, []);

  const openAlbum = useCallback((key) => {
    const current = currentRef.current;
    if (current.view === 'album' && current.id === key) return;
    setHistory((stack) => [...stack, { view: 'album', id: key }]);
  }, []);

  const openArtist = useCallback((name) => {
    const current = currentRef.current;
    if (current.view === 'artist' && current.id === name) return;
    setHistory((stack) => [...stack, { view: 'artist', id: name }]);
  }, []);

  const openPlaylist = useCallback((id) => {
    const current = currentRef.current;
    if (current.view === 'playlist' && current.id === id) return;
    setHistory((stack) => [...stack, { view: 'playlist', id }]);
  }, []);

  const goBack = useCallback(() => {
    setHistory((stack) => (stack.length > 1 ? stack.slice(0, -1) : [{ view: 'home' }]));
  }, []);

  /* ------------------------------------------------------------------ */
  /* Initial load + backend events                                       */
  /* ------------------------------------------------------------------ */

  const loadInitial = useCallback(async () => {
    setBootError('');
    try {
      const [lib, state, jobs] = await Promise.all([api.library.get(), api.settings.getState(), api.youtube.list()]);
      setLibrary(lib || EMPTY_LIBRARY);
      setAppState(state);
      setDownloads(jobs || []);
      setBooted(true);
    } catch (err) {
      setBootError(err.message || 'ENHAPLAYER could not start properly.');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadInitial().then(() => {
      if (cancelled) return;
    });
    const unsubs = [
      api.library.onUpdated((lib) => {
        if (lib) setLibrary(lib);
      }),
      api.youtube.onUpdated((jobs) => {
        if (Array.isArray(jobs)) setDownloads(jobs);
      }),
      api.youtube.onBatchDone((summary) => {
        if (!summary) return;
        const added = Number(summary.added) || 0;
        const failed = Number(summary.failed) || 0;
        const canceled = Number(summary.canceled) || 0;
        if (added > 0) {
          const parts = [`${pluralize(added, 'track')} added to your library`];
          if (summary.playlistTitle && summary.playlistId) {
            parts.push(`saved to “${summary.playlistTitle}”`);
          }
          if (failed > 0) parts.push(`${failed} failed`);
          if (canceled > 0) parts.push(`${canceled} canceled`);
          toastRef.current(`${parts.join(' · ')}.`, failed > 0 ? 'info' : 'success', 6000);
        } else if (failed > 0) {
          toastRef.current(
            failed === 1 ? 'A download failed. Open Downloads for details.' : `${failed} downloads failed. Open Downloads for details.`,
            'error',
            6500
          );
        }
      }),
      api.win.onMaximized((value) => setMaximized(Boolean(value))),
    ];
    return () => {
      cancelled = true;
      for (const off of unsubs) {
        if (typeof off === 'function') off();
      }
    };
  }, [loadInitial]);

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [route.view, route.id]);

  // Keep the active theme in sync with the persisted setting.
  useEffect(() => {
    const theme = appState && appState.settings && appState.settings.theme;
    if (theme) applyTheme(normalizeTheme(theme));
  }, [appState]);

  /* ------------------------------------------------------------------ */
  /* App state helpers                                                   */
  /* ------------------------------------------------------------------ */

  const applyAppState = useCallback((state) => {
    if (state) setAppState(state);
  }, []);

  const refreshAppState = useCallback(
    async (showToast = false) => {
      try {
        const state = await api.settings.refreshTools();
        setAppState(state);
        if (showToast) {
          const ok = state.tools.ytdlp.available && state.tools.ffmpeg.available;
          toastRef.current(ok ? 'yt-dlp and ffmpeg are ready.' : 'Some tools are still missing.', ok ? 'success' : 'info');
        }
        return state;
      } catch (err) {
        toastRef.current(err.message || 'Could not refresh app status.', 'error');
        return null;
      }
    },
    []
  );

  /* ------------------------------------------------------------------ */
  /* Local import                                                        */
  /* ------------------------------------------------------------------ */

  const runLocalImport = useCallback(async (paths) => {
    if (!Array.isArray(paths) || !paths.length) return;
    const toastId = toastRef.current('Importing your music…', 'loading', 0);
    try {
      const result = await api.library.importPaths(paths);
      dismissToast(toastId);
      const added = Number(result.added) || 0;
      const skipped = Number(result.skipped) || 0;
      const failed = Number(result.failed) || 0;
      if (added > 0) {
        const extras = [];
        if (skipped > 0) extras.push(`${skipped} already in library`);
        if (failed > 0) extras.push(`${failed} couldn’t be read`);
        toastRef.current(
          `${added === 1 ? '1 song' : `${added} songs`} added to your library${extras.length ? ` (${extras.join(', ')})` : ''}.`,
          'success',
          5200
        );
      } else if (skipped > 0 && failed === 0) {
        toastRef.current(
          skipped === 1 ? 'That song is already in your library.' : 'Those songs are already in your library.',
          'info'
        );
      } else if (failed > 0) {
        const firstError = Array.isArray(result.errors) && result.errors[0] ? ` ${result.errors[0]}` : '';
        toastRef.current(`No songs could be imported.${firstError}`, 'error', 7000);
      } else {
        toastRef.current('No audio files were found in that selection.', 'info');
      }
    } catch (err) {
      dismissToast(toastId);
      toastRef.current(err.message || 'The import failed. Please try again.', 'error');
    }
  }, [dismissToast]);

  /* ------------------------------------------------------------------ */
  /* Modal helpers                                                       */
  /* ------------------------------------------------------------------ */

  const openImport = useCallback(() => setModal({ type: 'import' }), []);

  const appInfo = (appState && appState.app) || DEFAULT_APP_INFO;
  const capabilities = appInfo.capabilities || DEFAULT_CAPABILITIES;
  const canUseYouTube = capabilities.youtube !== false;

  const openYouTube = useCallback(() => {
    if (!canUseYouTube) {
      toastRef.current('YouTube downloads are only available in the desktop version of ENHAPLAYER.', 'info');
      return;
    }
    navigateRoot({ view: 'downloads' });
    setFocusToken((value) => value + 1);
  }, [navigateRoot, canUseYouTube]);

  const openCreatePlaylist = useCallback(
    (afterCreate) => {
      setModal({
        type: 'prompt',
        prompt: {
          title: 'New playlist',
          description: 'Give it a name — you can add songs right after.',
          label: 'Playlist name',
          placeholder: 'e.g. Late night drives',
          submitLabel: 'Create playlist',
          requiredMessage: 'Give your playlist a name.',
          maxLength: 80,
          onSubmit: async (name) => {
            const playlist = await api.playlists.create(name);
            toastRef.current(`Created “${playlist.name}”.`, 'success');
            if (typeof afterCreate === 'function') afterCreate(playlist);
          },
        },
      });
    },
    []
  );

  const openRenamePlaylist = useCallback((playlist) => {
    setModal({
      type: 'prompt',
      prompt: {
        title: 'Rename playlist',
        description: 'Pick a new name for this playlist.',
        label: 'Playlist name',
        initialValue: playlist.name,
        submitLabel: 'Save name',
        requiredMessage: 'Give your playlist a name.',
        maxLength: 80,
        onSubmit: async (name) => {
          const updated = await api.playlists.rename(playlist.id, name);
          toastRef.current(`Renamed to “${updated.name}”.`, 'success');
        },
      },
    });
  }, []);

  const openDeletePlaylist = useCallback((playlist, afterDelete) => {
    setModal({
      type: 'confirm',
      confirm: {
        title: 'Delete playlist?',
        message:
          playlist.trackIds.length > 0
            ? `“${playlist.name}” will be deleted. Its ${pluralize(playlist.trackIds.length, 'song')} will stay in your library.`
            : `“${playlist.name}” will be deleted.`,
        confirmLabel: 'Delete playlist',
        danger: true,
        onConfirm: async () => {
          await api.playlists.remove(playlist.id);
          toastRef.current(`Deleted “${playlist.name}”.`, 'success');
          if (typeof afterDelete === 'function') afterDelete();
        },
      },
    });
  }, []);

  const openRemoveTrack = useCallback((track) => {
    setModal({
      type: 'confirm',
      confirm: {
        title: 'Remove from library?',
        message: `“${track.title}” by ${track.artist} will be removed from ENHAPLAYER and from any playlists that include it. The audio file${track.source === 'youtube' ? ' in your downloads folder' : ''} stays on your computer.`,
        confirmLabel: 'Remove song',
        danger: true,
        onConfirm: async () => {
          await api.library.removeTracks([track.id]);
          toastRef.current(`Removed “${track.title}” from your library.`, 'success');
        },
      },
    });
  }, []);

  const openAddToPlaylist = useCallback((trackIds) => {
    setModal({ type: 'picker', picker: { trackIds } });
  }, []);

  const openConfirm = useCallback((confirm) => setModal({ type: 'confirm', confirm }), []);
  const closeModal = useCallback(() => setModal(null), []);

  /* ------------------------------------------------------------------ */
  /* Search                                                              */
  /* ------------------------------------------------------------------ */

  const setSearchValue = useCallback(
    (value) => {
      setSearch(value);
      const view = currentRef.current.view;
      if (value.trim() && !['songs', 'albums', 'artists', 'playlists', 'favorites'].includes(view)) {
        setHistory((stack) => [...stack, { view: 'songs' }]);
      }
    },
    []
  );

  const clearSearch = useCallback(() => setSearch(''), []);

  /* ------------------------------------------------------------------ */
  /* Drag & drop import                                                  */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    const hasFiles = (event) => {
      const types = event.dataTransfer && event.dataTransfer.types;
      if (!types) return false;
      for (const type of types) {
        if (type === 'Files') return true;
      }
      return false;
    };
    const onDragEnter = (event) => {
      if (!hasFiles(event)) return;
      dragDepthRef.current += 1;
      setDragActive(true);
    };
    const onDragOver = (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = (event) => {
      if (!hasFiles(event)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragActive(false);
    };
    const onDrop = (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setDragActive(false);
      const files = Array.from(event.dataTransfer.files || []);
      const paths = files.map((file) => api.files.getPathForFile(file)).filter(Boolean);
      if (!paths.length) {
        toastRef.current('Those items can’t be imported. Try choosing files from the Import dialog instead.', 'error');
        return;
      }
      runLocalImport(paths);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [runLocalImport]);

  /* ------------------------------------------------------------------ */
  /* Keyboard shortcuts                                                  */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    const onKeyDown = (event) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (searchRef.current) {
          searchRef.current.focus();
          searchRef.current.select();
        }
        return;
      }
      if (mod && !event.altKey && event.key.toLowerCase() === 'f' && !isEditableTarget(event.target)) {
        event.preventDefault();
        if (searchRef.current) {
          searchRef.current.focus();
          searchRef.current.select();
        }
        return;
      }
      if (event.key === 'Escape' && !modal) {
        if (queueOpen) {
          setQueueOpen(false);
          return;
        }
        if (document.activeElement === searchRef.current && search) {
          clearSearch();
        }
        return;
      }
      if (event.code === 'Space' && !mod && !event.altKey && !modal && !isEditableTarget(event.target)) {
        if (!player.currentId) return;
        event.preventDefault();
        player.togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, queueOpen, search, clearSearch, player]);

  /* ------------------------------------------------------------------ */
  /* Derived library views                                               */
  /* ------------------------------------------------------------------ */

  const trackMap = useMemo(() => buildTrackMap(library.tracks), [library.tracks]);
  const allAlbums = useMemo(() => buildAlbums(library.tracks), [library.tracks]);
  const allArtists = useMemo(() => buildArtists(library.tracks), [library.tracks]);
  const favorites = useMemo(
    () =>
      library.tracks
        .filter((track) => track.favorite)
        .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)),
    [library.tracks]
  );
  const recent = useMemo(
    () => [...library.tracks].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)),
    [library.tracks]
  );
  const recentlyPlayed = useMemo(
    () =>
      library.tracks
        .filter((track) => track.lastPlayedAt > 0)
        .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt),
    [library.tracks]
  );

  const terms = useMemo(() => search.trim().toLowerCase().split(/\s+/).filter(Boolean), [search]);
  const albums = useMemo(() => {
    if (!terms.length) return allAlbums;
    return allAlbums.filter((album) => {
      if (matches(`${album.album} ${album.artist}`, terms)) return true;
      return album.tracks.some((track) =>
        matches(`${track.title} ${track.artist} ${track.album} ${track.genre || ''}`, terms)
      );
    });
  }, [allAlbums, terms]);
  const artists = useMemo(() => {
    if (!terms.length) return allArtists;
    return allArtists.filter((artist) => {
      if (matches(artist.name, terms)) return true;
      return artist.tracks.some((track) =>
        matches(`${track.title} ${track.album} ${track.genre || ''}`, terms)
      );
    });
  }, [allArtists, terms]);
  const playlists = useMemo(() => {
    if (!terms.length) return library.playlists;
    return library.playlists.filter((playlist) => matches(playlist.name, terms));
  }, [library.playlists, terms]);

  /* ------------------------------------------------------------------ */
  /* Page title + page                                                   */
  /* ------------------------------------------------------------------ */

  let title = 'Home';
  if (route.view === 'songs') title = 'Songs';
  else if (route.view === 'albums') title = 'Albums';
  else if (route.view === 'album') title = allAlbums.find((album) => album.key === route.id)?.album || 'Album';
  else if (route.view === 'artists') title = 'Artists';
  else if (route.view === 'artist') title = allArtists.find((artist) => artist.key === route.id)?.name || 'Artist';
  else if (route.view === 'playlists') title = 'Playlists';
  else if (route.view === 'playlist') {
    title = library.playlists.find((playlist) => playlist.id === route.id)?.name || 'Playlist';
  } else if (route.view === 'favorites') title = 'Favorites';
  else if (route.view === 'downloads') title = 'YouTube & Downloads';
  else if (route.view === 'settings') title = 'Settings';

  const ctx = {
    library,
    appState,
    downloads,
    trackMap,
    allAlbums,
    allArtists,
    albums,
    artists,
    playlists,
    favorites,
    recent,
    recentlyPlayed,
    search,
    setSearch: setSearchValue,
    clearSearch,
    route,
    player,
    queueOpen,
    setQueueOpen,
    navigateRoot,
    openAlbum,
    openArtist,
    openPlaylist,
    goBack,
    openImport,
    openYouTube,
    openCreatePlaylist,
    openRenamePlaylist,
    openDeletePlaylist,
    openRemoveTrack,
    openAddToPlaylist,
    openConfirm,
    applyAppState,
    refreshAppState,
    toast,
    capabilities,
    appInfo,
    isMobile: appInfo.platform === 'mobile',
  };

  let page = null;
  switch (route.view) {
    case 'songs':
      page = <SongsPage ctx={ctx} />;
      break;
    case 'albums':
      page = <AlbumsPage ctx={ctx} />;
      break;
    case 'album':
      page = <AlbumDetailPage ctx={ctx} route={route} />;
      break;
    case 'artists':
      page = <ArtistsPage ctx={ctx} />;
      break;
    case 'artist':
      page = <ArtistDetailPage ctx={ctx} route={route} />;
      break;
    case 'playlists':
      page = <PlaylistsPage ctx={ctx} />;
      break;
    case 'playlist':
      page = <PlaylistDetailPage ctx={ctx} route={route} />;
      break;
    case 'favorites':
      page = <FavoritesPage ctx={ctx} />;
      break;
    case 'downloads':
      page = <DownloadsPage ctx={ctx} focusToken={focusToken} />;
      break;
    case 'settings':
      page = <SettingsPage ctx={ctx} />;
      break;
    default:
      page = <HomePage ctx={ctx} />;
  }

  const shellClass = cx(
    'app',
    appInfo.platform !== 'desktop' && 'is-web',
    appInfo.platform === 'mobile' && 'is-mobile'
  );

  if (bootError) {
    return (
      <div className={shellClass}>
        <TitleBar maximized={maximized} />
        <div className="boot-screen">
          <div className="boot-card">
            <span className="boot-icon is-error">
              <AlertCircle size={26} />
            </span>
            <h1>ENHAPLAYER couldn’t start</h1>
            <p>{bootError}</p>
            <button type="button" className="btn btn-primary" onClick={loadInitial}>
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={shellClass}>
      <TitleBar maximized={maximized} />
      <div className="app-body">
        <Sidebar ctx={ctx} />
        <main className="main">
          <TopBar ctx={ctx} title={title} searchRef={searchRef} />
          <div className="content" ref={contentRef} id="content">
            {booted ? (
              <div className="page-transition" key={`${route.view}:${route.id || ''}`}>
                {page}
              </div>
            ) : (
              <div className="boot-screen is-inline">
                <div className="boot-card is-plain">
                  <span className="boot-icon">
                    <Loader2 size={24} className="spin" />
                  </span>
                  <h1>Warming up your library…</h1>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      <PlayerBar ctx={ctx} />
      <QueueDrawer ctx={ctx} open={queueOpen} onClose={() => setQueueOpen(false)} />

      {modal && modal.type === 'import' ? <ImportModal ctx={ctx} onClose={closeModal} runLocalImport={runLocalImport} /> : null}
      {modal && modal.type === 'prompt' ? <PromptModal prompt={modal.prompt} onClose={closeModal} /> : null}
      {modal && modal.type === 'confirm' ? <ConfirmModal confirm={modal.confirm} onClose={closeModal} /> : null}
      {modal && modal.type === 'picker' ? <PlaylistPickerModal picker={modal.picker} ctx={ctx} onClose={closeModal} /> : null}

      <Toasts toasts={toasts} onDismiss={dismissToast} />

      {dragActive ? (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card">
            <span className="drop-icon">
              <UploadCloud size={34} strokeWidth={1.6} />
            </span>
            <strong>Drop to import</strong>
            <span>Release audio files or folders to add them to your library.</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

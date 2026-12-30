import {
  ArrowDownToLine,
  Disc3,
  Heart,
  Home,
  ListMusic,
  Music2,
  Plus,
  Settings,
  UsersRound,
} from 'lucide-react';
import iconUrl from '../assets/icon.svg';
import { cx } from '../lib/format.js';

const NAV_ITEMS = [
  { view: 'home', label: 'Home', icon: Home },
  { view: 'songs', label: 'Songs', icon: Music2 },
  { view: 'albums', label: 'Albums', icon: Disc3 },
  { view: 'artists', label: 'Artists', icon: UsersRound },
  { view: 'playlists', label: 'Playlists', icon: ListMusic },
  { view: 'downloads', label: 'Downloads', icon: ArrowDownToLine },
  { view: 'favorites', label: 'Favorites', icon: Heart },
];

const ACTIVE_STATUSES = new Set(['queued', 'downloading', 'processing']);

export function Sidebar({ ctx }) {
  const { route, library, downloads, capabilities } = ctx;
  const navItems = NAV_ITEMS.filter((item) => item.view !== 'downloads' || capabilities.youtube !== false);
  const showCookieHint = capabilities.cookies !== false && ctx.appState && !ctx.appState.cookies.exists;
  const activeDownloads = downloads.filter((job) => ACTIVE_STATUSES.has(job.status)).length;
  const navActive = (view) => {
    if (route.view === view) return true;
    if (view === 'playlists' && route.view === 'playlist') return true;
    return false;
  };

  return (
    <aside className="sidebar">
      <div className="brand">
        <img src={iconUrl} alt="" className="brand-icon" draggable={false} />
        <div className="brand-text">
          <span className="brand-name">ENHAPLAYER</span>
          <span className="brand-tag">Music player</span>
        </div>
      </div>

      <nav className="nav" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = navActive(item.view);
          return (
            <button
              key={item.view}
              type="button"
              className={cx('nav-item', active && 'is-active')}
              onClick={() => ctx.navigateRoot({ view: item.view })}
              aria-current={active ? 'page' : undefined}
              data-testid={`nav-${item.view}`}
            >
              <Icon size={18} strokeWidth={active ? 2.2 : 1.9} className="nav-icon" />
              <span className="nav-label">{item.label}</span>
              {item.view === 'downloads' && activeDownloads > 0 ? (
                <span className="nav-badge">{activeDownloads}</span>
              ) : null}
              {item.view === 'favorites' && ctx.favorites.length > 0 ? (
                <span className="nav-count">{ctx.favorites.length}</span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-divider" />

      <div className="sidebar-section-head">
        <span>Your playlists</span>
        <button
          type="button"
          className="icon-btn icon-btn-sm"
          title="New playlist"
          aria-label="New playlist"
          onClick={() => ctx.openCreatePlaylist()}
        >
          <Plus size={15} />
        </button>
      </div>

      <div className="sidebar-playlists">
        {library.playlists.length ? (
          library.playlists.map((playlist) => {
            const active = route.view === 'playlist' && route.id === playlist.id;
            return (
              <button
                key={playlist.id}
                type="button"
                className={cx('playlist-link', active && 'is-active')}
                title={playlist.name}
                onClick={() => ctx.openPlaylist(playlist.id)}
              >
                <ListMusic size={15} strokeWidth={1.8} />
                <span>{playlist.name}</span>
              </button>
            );
          })
        ) : (
          <p className="sidebar-empty">Playlists you create will show up here.</p>
        )}
      </div>

      <div className="sidebar-foot">
        <button
          type="button"
          className={cx('nav-item', route.view === 'settings' && 'is-active')}
          onClick={() => ctx.navigateRoot({ view: 'settings' })}
          aria-current={route.view === 'settings' ? 'page' : undefined}
          data-testid="nav-settings"
        >
          <Settings size={18} strokeWidth={route.view === 'settings' ? 2.2 : 1.9} />
          <span className="nav-label">Settings</span>
          {showCookieHint ? (
            <span className="nav-hint" title="YouTube cookies not imported">
              <span className="status-dot" />
            </span>
          ) : null}
        </button>
      </div>
    </aside>
  );
}

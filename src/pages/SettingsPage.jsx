import { useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Check,
  Cookie,
  FolderOpen,
  HardDrive,
  Info,
  Loader2,
  Palette,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { cx, formatBytes, formatDateTime, pluralize } from '../lib/format.js';
import { THEMES, applyTheme, normalizeTheme } from '../lib/theme.js';

const FORMATS = [
  { id: 'mp3', label: 'MP3', note: 'Most compatible · 320 kbps' },
  { id: 'm4a', label: 'M4A', note: 'AAC audio · small files' },
  { id: 'flac', label: 'FLAC', note: 'Lossless · largest files' },
  { id: 'opus', label: 'Opus', note: 'Efficient · great quality' },
];

const CONCURRENCY = [
  { value: 1, label: '1', note: 'Gentle' },
  { value: 2, label: '2', note: 'Balanced' },
  { value: 3, label: '3', note: 'Fastest' },
];

function ToolRow({ name, description, tool }) {
  const ok = Boolean(tool && tool.available);
  const VersionIcon = ok ? BadgeCheck : AlertCircle;
  return (
    <div className={cx('tool-row', ok ? 'is-ok' : 'is-missing')}>
      <span className="tool-icon">
        <VersionIcon size={18} />
      </span>
      <div className="tool-main">
        <div className="tool-title-line">
          <strong>{name}</strong>
          {ok ? (
            <span className="tool-version">{tool.version || 'Installed'}</span>
          ) : (
            <span className="tool-missing">Not found</span>
          )}
        </div>
        <span className="tool-desc">{description}</span>
        {ok && tool.path ? (
          <code className="tool-path" title={tool.path}>
            {tool.path}
          </code>
        ) : (
          <span className="tool-help">
            {name === 'yt-dlp'
              ? 'Install with: pip install -U yt-dlp (or pipx install yt-dlp)'
              : 'Install with: sudo apt install ffmpeg'}
          </span>
        )}
      </div>
    </div>
  );
}

export function SettingsPage({ ctx }) {
  const appState = ctx.appState;
  const [busy, setBusy] = useState('');
  const [cookieError, setCookieError] = useState('');

  if (!appState) {
    return (
      <div className="page settings-page">
        <div className="panel empty-panel">
          <Loader2 size={24} className="spin" />
        </div>
      </div>
    );
  }

  const { settings, tools, cookies, app } = appState;
  const capabilities = ctx.capabilities || {};
  const cookiesActive = Boolean(cookies.exists && cookies.count > 0);
  const toolsOk = Boolean(tools.ytdlp.available && tools.ffmpeg.available);
  const activeTheme = normalizeTheme(settings.theme);

  const chooseTheme = async (id) => {
    if (id === activeTheme) return;
    applyTheme(id);
    try {
      const state = await api.settings.update({ theme: id });
      ctx.applyAppState(state);
      if (state && state.settings && state.settings.theme) applyTheme(state.settings.theme);
    } catch (err) {
      applyTheme(activeTheme);
      ctx.toast(err.message || 'Could not save the theme.', 'error');
    }
  };

  const updateSettings = async (patch, toastMessage) => {
    try {
      const state = await api.settings.update(patch);
      ctx.applyAppState(state);
      if (toastMessage) ctx.toast(toastMessage, 'success');
    } catch (err) {
      ctx.toast(err.message || 'Could not save that setting.', 'error');
    }
  };

  const chooseFolder = async () => {
    if (busy) return;
    setBusy('folder');
    try {
      const result = await api.settings.chooseDownloadDir();
      if (result && result.state) {
        ctx.applyAppState(result.state);
        if (!result.cancelled) ctx.toast('Download folder updated.', 'success');
      }
    } catch (err) {
      ctx.toast(err.message || 'Could not change the download folder.', 'error');
    } finally {
      setBusy('');
    }
  };

  const recheckTools = async () => {
    if (busy) return;
    setBusy('tools');
    try {
      const state = await api.settings.refreshTools();
      ctx.applyAppState(state);
      const ok = state.tools.ytdlp.available && state.tools.ffmpeg.available;
      ctx.toast(
        ok ? 'yt-dlp and ffmpeg are ready.' : 'Some tools are still missing. See the notes below.',
        ok ? 'success' : 'info'
      );
    } catch (err) {
      ctx.toast(err.message || 'Could not recheck tools.', 'error');
    } finally {
      setBusy('');
    }
  };

  const importCookies = async () => {
    if (busy) return;
    setBusy('cookies');
    setCookieError('');
    try {
      const result = await api.cookies.importFile();
      if (result && result.state) {
        ctx.applyAppState(result.state);
        if (!result.cancelled) {
          ctx.toast(`Cookies imported · ${pluralize(result.state.cookies.count, 'cookie')}`, 'success');
        }
      }
    } catch (err) {
      const message = err.message || 'Could not import that cookies file.';
      setCookieError(message);
      ctx.toast(message, 'error');
    } finally {
      setBusy('');
    }
  };

  const removeCookies = () => {
    ctx.openConfirm({
      title: 'Remove saved cookies?',
      message:
        'ENHAPLAYER will delete its local copy of your YouTube cookies. Private, age-restricted and members-only videos will need a fresh cookies.txt again.',
      confirmLabel: 'Remove cookies',
      danger: true,
      onConfirm: async () => {
        const state = await api.cookies.remove();
        ctx.applyAppState(state);
        setCookieError('');
        ctx.toast('Saved cookies removed.', 'success');
      },
    });
  };

  const clearLibrary = () => {
    ctx.openConfirm({
      title: 'Clear your library?',
      message: `This removes ${pluralize(ctx.library.tracks.length, 'song')} and all of your playlists from ENHAPLAYER. Your audio files, downloaded files and cookies stay untouched on disk.`,
      confirmLabel: 'Clear library',
      danger: true,
      onConfirm: async () => {
        await api.library.clear();
        ctx.toast('Library cleared.', 'success');
      },
    });
  };

  const openData = async () => {
    try {
      await api.app.openDataFolder();
    } catch (err) {
      ctx.toast(err.message || 'Could not open the data folder.', 'error');
    }
  };

  return (
    <div className="page settings-page">
      <div className="settings-grid">
        {/* Appearance ------------------------------------------------------ */}
        <section className="card settings-card appearance-card" data-testid="appearance-card">
          <div className="settings-card-head">
            <span className="settings-icon">
              <Palette size={19} />
            </span>
            <div>
              <h2>Appearance</h2>
              <p>Pick a palette for ENHAPLAYER. Changes apply instantly across every screen.</p>
            </div>
            <span className="status-pill theme-current">
              {THEMES.find((theme) => theme.id === activeTheme)?.name || 'Red'}
            </span>
          </div>

          <div className="theme-grid" role="radiogroup" aria-label="Theme">
            {THEMES.map((theme) => {
              const active = activeTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={cx('theme-option', active && 'is-active')}
                  onClick={() => chooseTheme(theme.id)}
                  data-testid={`theme-${theme.id}`}
                >
                  <span
                    className="theme-swatch"
                    style={{ '--sw-bg': theme.swatch[0], '--sw-panel': theme.swatch[1], '--sw-accent': theme.swatch[2] }}
                    aria-hidden="true"
                  >
                    <span className="theme-swatch-side" />
                    <span className="theme-swatch-dot" />
                    <span className="theme-swatch-line" />
                    <span className="theme-swatch-line is-short" />
                  </span>
                  <span className="theme-option-text">
                    <strong>
                      {theme.name}
                      {active ? <Check size={14} /> : null}
                    </strong>
                    <span>{theme.description}</span>
                  </span>
                  <span className="theme-mode">{theme.mode === 'light' ? 'Light' : 'Dark'}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Downloads ------------------------------------------------------ */}
        {capabilities.downloads !== false ? (
        <section className="card settings-card">
          <div className="settings-card-head">
            <span className="settings-icon">
              <HardDrive size={19} />
            </span>
            <div>
              <h2>Downloads</h2>
              <p>Where YouTube audio is saved and how it is converted.</p>
            </div>
          </div>

          <div className="setting-block">
            <span className="setting-label">Download folder</span>
            <div className="folder-row">
              <code className="folder-path" title={settings.downloadDir}>
                {settings.downloadDir}
              </code>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={chooseFolder}
                disabled={busy === 'folder'}
                data-testid="choose-folder"
              >
                {busy === 'folder' ? <Loader2 size={14} className="spin" /> : <FolderOpen size={14} />}
                Change…
              </button>
            </div>
          </div>

          <div className="setting-block">
            <span className="setting-label">Audio format</span>
            <div className="format-grid" role="radiogroup" aria-label="Audio format">
              {FORMATS.map((format) => {
                const active = settings.audioFormat === format.id;
                return (
                  <button
                    key={format.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={cx('format-option', active && 'is-active')}
                    onClick={() => {
                      if (!active) updateSettings({ audioFormat: format.id }, `Downloads will be saved as ${format.label}.`);
                    }}
                    data-testid={`format-${format.id}`}
                  >
                    <span className="format-top">
                      <strong>{format.label}</strong>
                      {active ? <Check size={15} /> : null}
                    </span>
                    <span className="format-note">{format.note}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="setting-block">
            <span className="setting-label">Simultaneous downloads</span>
            <div className="segmented" role="radiogroup" aria-label="Simultaneous downloads">
              {CONCURRENCY.map((item) => {
                const active = Number(settings.concurrency) === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={cx('segment', active && 'is-active')}
                    onClick={() => {
                      if (!active) updateSettings({ concurrency: item.value });
                    }}
                    data-testid={`concurrency-${item.value}`}
                  >
                    <strong>{item.label}</strong>
                    <span>{item.note}</span>
                  </button>
                );
              })}
            </div>
            <p className="setting-hint">Higher numbers finish playlists sooner, but use more bandwidth.</p>
          </div>
        </section>
        ) : null}

        {/* Cookies -------------------------------------------------------- */}
        {capabilities.cookies !== false ? (
        <section className="card settings-card cookies-card" data-testid="cookies-card">
          <div className="settings-card-head">
            <span className={cx('settings-icon', cookiesActive && 'is-green')}>
              <Cookie size={19} />
            </span>
            <div>
              <h2>YouTube cookies</h2>
              <p>Optional. Needed for private, age-restricted or members-only videos.</p>
            </div>
            <span className={cx('status-pill', cookiesActive ? 'is-on' : 'is-off')}>
              {cookiesActive ? 'Active' : 'Not added'}
            </span>
          </div>

          {cookiesActive ? (
            <div className="cookie-status" data-testid="cookie-status">
              <div className="cookie-stat">
                <span className="cookie-stat-label">Cookies</span>
                <strong>{cookies.count}</strong>
              </div>
              <div className="cookie-stat">
                <span className="cookie-stat-label">Imported</span>
                <strong>{formatDateTime(cookies.updatedAt) || '—'}</strong>
              </div>
              <div className="cookie-stat">
                <span className="cookie-stat-label">Size</span>
                <strong>{formatBytes(cookies.size)}</strong>
              </div>
              <div className="cookie-domains">
                {cookies.domains.slice(0, 6).map((domain) => (
                  <span key={domain} className="domain-chip">
                    {domain}
                  </span>
                ))}
                {cookies.domains.length > 6 ? (
                  <span className="domain-chip is-more">+{cookies.domains.length - 6} more</span>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="cookie-empty">
              <ShieldCheck size={18} />
              <p>
                No cookies are saved. Public videos and playlists download without them.
              </p>
            </div>
          )}

          {cookieError ? (
            <p className="form-error" role="alert">
              <AlertCircle size={14} />
              <span>{cookieError}</span>
            </p>
          ) : null}

          <div className="cookie-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={importCookies}
              disabled={busy === 'cookies'}
              data-testid="import-cookies"
            >
              {busy === 'cookies' ? <Loader2 size={16} className="spin" /> : <Cookie size={16} />}
              {cookiesActive ? 'Replace cookies.txt' : 'Import cookies.txt'}
            </button>
            {cookiesActive ? (
              <button
                type="button"
                className="btn btn-ghost danger-text"
                onClick={removeCookies}
                data-testid="remove-cookies"
              >
                <Trash2 size={15} />
                Remove
              </button>
            ) : null}
          </div>

          <div className="cookie-guide">
            <h3>How to get cookies.txt</h3>
            <ol>
              <li>
                In a desktop browser, install a Netscape cookie exporter such as{' '}
                <strong>“Get cookies.txt LOCALLY”</strong> (open source; it keeps cookies on your machine).
              </li>
              <li>Sign in to YouTube in that browser — use an account that can view the videos you want.</li>
              <li>
                Open <code>youtube.com</code> and export cookies with the extension. Save the{' '}
                <code>cookies.txt</code> file.
              </li>
              <li>Come back here and choose Import cookies.txt.</li>
            </ol>
            <p className="cookie-privacy">
              <ShieldCheck size={14} />
              <span>
                ENHAPLAYER keeps your cookies only on this computer in its private app folder, readable by your user
                account only (permissions 0600). They are passed to yt-dlp when you preview or download and are
                never uploaded anywhere else. Cookies expire after a while — if a download starts failing with a
                sign-in message, export a fresh file.
              </span>
            </p>
          </div>
        </section>
        ) : null}

        {/* Tools ---------------------------------------------------------- */}
        {capabilities.youtube !== false ? (
        <section className="card settings-card">
          <div className="settings-card-head">
            <span className={cx('settings-icon', toolsOk && 'is-green')}>
              <BadgeCheck size={19} />
            </span>
            <div>
              <h2>YouTube tools</h2>
              <p>ENHAPLAYER uses these command-line tools for fetching metadata and converting audio.</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm settings-head-btn"
              onClick={recheckTools}
              disabled={busy === 'tools'}
              data-testid="recheck-tools-settings"
            >
              <RefreshCw size={14} className={busy === 'tools' ? 'spin' : ''} />
              Recheck
            </button>
          </div>
          <div className="tool-list">
            <ToolRow name="yt-dlp" description="Fetches video and playlist information and downloads audio." tool={tools.ytdlp} />
            <ToolRow name="ffmpeg" description="Converts audio to your chosen format and embeds artwork and tags." tool={tools.ffmpeg} />
          </div>
        </section>
        ) : null}

        {/* Library & data ------------------------------------------------- */}
        <section className="card settings-card">
          <div className="settings-card-head">
            <span className="settings-icon">
              <HardDrive size={19} />
            </span>
            <div>
              <h2>Library &amp; data</h2>
              <p>
                {capabilities.openDataFolder === false
                  ? 'Your library lives inside ENHAPLAYER’s on-device storage.'
                  : 'Your library lives on this computer in a simple folder.'}
              </p>
            </div>
          </div>

          <div className="data-stats">
            <div className="data-stat">
              <span>Songs</span>
              <strong>{ctx.library.tracks.length}</strong>
            </div>
            <div className="data-stat">
              <span>Playlists</span>
              <strong>{ctx.library.playlists.length}</strong>
            </div>
            <div className="data-stat">
              <span>App version</span>
              <strong>{app.version}</strong>
            </div>
          </div>

          <div className="setting-block">
            <span className="setting-label">{capabilities.openDataFolder === false ? 'Library storage' : 'Data folder'}</span>
            <div className="folder-row">
              <code className="folder-path" title={app.dataDir}>
                {app.dataDir}
              </code>
              {capabilities.openDataFolder !== false ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={openData}>
                  <FolderOpen size={14} />
                  Open
                </button>
              ) : null}
            </div>
          </div>

          <div className="danger-zone">
            <div>
              <strong>Clear library</strong>
              <span>
                {capabilities.openDataFolder === false
                  ? 'Remove all songs and playlists stored in ENHAPLAYER. This clears the on-device library.'
                  : 'Remove all songs and playlists from ENHAPLAYER. Files on disk are not deleted.'}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-ghost danger-text"
              onClick={clearLibrary}
              disabled={!ctx.library.tracks.length && !ctx.library.playlists.length}
              data-testid="clear-library"
            >
              <Trash2 size={15} />
              Clear…
            </button>
          </div>
        </section>
      </div>

      <p className="settings-footnote">
        <Info size={14} />
        <span>
          {capabilities.youtube !== false
            ? `ENHAPLAYER ${app.version} · Please only download content you have the right to save, and respect YouTube’s Terms of Service and the rights of creators.`
            : `ENHAPLAYER ${app.version} · Please only import music you have the right to use, and respect the rights of creators.`}
        </span>
      </p>
    </div>
  );
}

# ENHAPLAYER

A music player for your local collection, with desktop builds for Linux and Windows and an Android app.
Built with Electron, React, Vite and Capacitor. Choose from seven palettes; the default is a bold dark red theme.

![ENHAPLAYER home screen](docs/screenshots/home.png)

## Features

- **Local library** — on desktop, import individual audio files or whole folders; on Android, select music files from your device (MP3, M4A/AAC, FLAC, OGG/Opus, WAV, WebM).
  Tags (title, artist, album, track number, year, genre, embedded cover art) are read on import, and files
  you have already imported are skipped.
- **YouTube & YouTube Music** — paste a video, playlist, channel or YouTube Music link to preview what will be
  downloaded, pick the tracks you want, and convert them to audio in your library.
- **Cookies support** — on desktop, import a Netscape-format `cookies.txt` from Settings for private, age-restricted
  or members-only videos. Cookies remain in ENHAPLAYER's local data folder, use owner-only permissions where supported,
  and are passed to `yt-dlp` only for fetches you start; ENHAPLAYER has no service of its own.
- **Playlists** — create, rename, delete, add or remove tracks, and reorder by drag-and-drop (or with the row
  menu on keyboards). YouTube playlist downloads can create or reuse a named playlist automatically.
- **Playback** — queue with *Play next* / *Add to queue*, shuffle, repeat off/all/one, seek, volume, liked songs,
  and desktop media keys / MPRIS via the Media Session API.
- **Organised views** — Home, Songs (sortable table with inline search), Albums, Artists, Playlists, Downloads
  and Favorites, plus a global search that works from any page.
- **Changeable themes** — Red is the default, with Yaru Aubergine, Midnight, Emerald, Rosewood, AMOLED Black and Light palettes. Your choice is saved and applied throughout the app.
- **Mobile app** — Android builds support on-device music import, playback, playlists, favorites and themes. The Android library is stored privately in app storage; YouTube downloads remain desktop-only.
- **Cross-platform desktop** — Linux AppImage plus Windows x64 portable EXE and ZIP builds.
- **Responsive shell** — custom desktop title bar and sidebar, with touch navigation, compact player and queue sheet on phones.

| | |
| --- | --- |
| ![Songs](docs/screenshots/songs.png) | ![Queue](docs/screenshots/queue.png) |
| ![Playlist](docs/screenshots/playlist.png) | ![YouTube import](docs/screenshots/youtube.png) |
| ![Download finished](docs/screenshots/download-done.png) | ![Settings & cookies](docs/screenshots/settings.png) |

![ENHAPLAYER running on Android](docs/screenshots/android.png)

## Downloads

Use this repository’s **Releases** page for the Linux AppImage, Windows portable EXE/ZIP, and Android debug APK. Pushing a version tag such as `v1.0.0` runs the GitHub Actions release workflow and attaches all three platform builds. Windows builds are unsigned; Android APKs are debug-signed and intended for direct installation/testing.

## Requirements

| What | Why | Notes |
| --- | --- | --- |
| Linux x64 (Ubuntu 22.04+ tested) | Desktop target | AppImage build. |
| Windows x64 | Desktop target | Portable EXE or ZIP; unsigned builds may show SmartScreen. |
| Android 8.0+ (API 26+) | Mobile target | Debug APK build; Android SDK + Java 21 are needed to build from source. |
| Node.js 20.19+ or 22.12+ and npm | Building & running from source | Only needed for development (Vite 8 requires a current Node release). |
| [`yt-dlp`](https://github.com/yt-dlp/yt-dlp) | YouTube preview & downloads | Discovered on `PATH`, `~/.local/bin`, `~/bin`, `/usr/local/bin`, `/usr/bin`, `/bin`, `/snap/bin`. |
| [`ffmpeg`](https://ffmpeg.org/) | Audio conversion & thumbnail embedding | Same discovery paths. |

If `yt-dlp` or `ffmpeg` is missing, ENHAPLAYER still plays and manages local music; Settings → **YouTube tools**
shows what was found and lets you re-check.

```bash
# One way to get the tools on Ubuntu
sudo apt install ffmpeg
pipx install yt-dlp        # or: pip install --user -U yt-dlp  (lands in ~/.local/bin)
```

## Running from source

```bash
npm ci
npm run dev     # Vite dev server + Electron with hot reload
# or
npm start       # production build, then launch Electron
```

Other scripts:

| Script | What it does |
| --- | --- |
| `npm run build` | Builds the renderer (`src/` → `dist/`). |
| `npm run app` | Runs Electron against the existing `dist/` build. |
| `npm run dist` | Builds the renderer and packages a Linux AppImage into `release/`. |
| `npm run dist:win` | Builds a Windows x64 portable `.exe` and ZIP in `release/`. |
| `npm run android:sync` | Builds the web app and syncs it into the Capacitor Android project. |
| `npm run dist:android` | Builds a signed debug APK at `release/ENHAPLAYER-1.0.0-android-debug.apk` (also under `android/app/build/outputs/apk/debug/`). |
| `npm run test:e2e` | Full Playwright-driven end-to-end run against throwaway data folders. |

## Packaging

```bash
npm run dist
# → release/ENHAPLAYER-1.0.0-x86_64.AppImage
```

The AppImage is self-contained. Make it executable and launch it; if your system has no FUSE support, run it with `--appimage-extract-and-run`.

### Windows portable EXE

```bash
npm run dist:win
# → release/ENHAPLAYER-1.0.0-win-x64.exe
# → release/ENHAPLAYER-1.0.0-win-x64.zip
```

The portable EXE runs without an installer; download or copy it to a writable folder and launch it. It is unsigned, so Windows may show its usual SmartScreen warning. Portable app data and downloads are kept in a sibling `ENHAPLAYER-data/` folder; if the EXE is in a read-only location, ENHAPLAYER falls back to the normal per-user data folder. The ZIP is available as an alternative—extract it and run `ENHAPLAYER.exe`.

### Android APK

```bash
npm run dist:android
# → release/ENHAPLAYER-1.0.0-android-debug.apk
```

Install the debug APK on an Android device (allow installation from your chosen file manager if prompted). This build stores imported music inside the app’s private on-device database; uninstalling ENHAPLAYER removes that library. The Android app supports local import, playback, playlists, favorites and themes; YouTube downloads and desktop cookie/tool settings require the desktop build.

## Using ENHAPLAYER

### Themes

Open **Settings → Appearance** and choose one of the seven palettes. Red is selected on a fresh install; the choice is applied immediately and saved across launches.

### Import local music

- **Import** in the top bar (or the Home hero) offers *Import music files*, *Import a folder* and
  *Add from YouTube*. You can also drop audio files or folders onto the window.
- Folders are scanned recursively; cover art embedded in tags is cached, and `cover.jpg` / `folder.png` images
  beside the files are used when tags have none.
- Missing files are flagged in the library instead of being silently dropped.

### Download from YouTube

1. Open **Downloads** from the sidebar (or the **YouTube** button in the top bar).
2. Paste a YouTube / YouTube Music link — a single video, a playlist, a channel or a YouTube Music album/playlist.
   A bare 11-character video id works too.
3. Press **Fetch** to preview. For playlists and channels you can tick/untick items before downloading.
4. Press **Download**. Jobs run in the background (1–3 at a time, configurable in Settings) and appear under
   **Download queue** with live progress, speed and ETA. Finished tracks are added to your library and can be
   played straight away.
5. Playlist downloads are saved into a playlist named after the YouTube playlist (or channel); if a playlist
   with that name already exists the new tracks are added to it.

Settings → **Downloads** controls the output format (MP3, M4A, FLAC, Opus), the download folder and how many
simultaneous downloads run. Settings → **YouTube cookies** is where cookies live.

### Cookies (`cookies.txt`)

Public videos work without cookies. For private, age-restricted, members-only or some region-locked content:

1. In a desktop browser, install a Netscape cookie exporter such as **“Get cookies.txt LOCALLY”**
   (open source; it keeps cookies on your machine).
2. Sign in to YouTube in that browser with the account that can view the videos.
3. Open `youtube.com` and export cookies to a `cookies.txt` file.
4. In ENHAPLAYER: **Settings → YouTube cookies → Import cookies.txt** and choose the file.

ENHAPLAYER validates the file, copies it to its private data folder with `chmod 600`, and passes it to `yt-dlp` only
while fetching that content. You can replace or remove it at any time from the same card.

### Playlists

- Create one with **+** next to *Your Playlists* in the sidebar, the Home page or the Playlists page.
- Add tracks from any track row: **+** adds straight to a playlist, the **⋯** menu has *Add to playlist*.
- Inside a playlist, drag the handle beside a song (or use the **⋯** menu → *Move up / Move down*) to reorder.
- **Rename** and **Delete** are on the playlist page and in the playlist card menu. Deleting a playlist never
  deletes your music files.

### Favorites & search

- Click the heart on any track row or in the player bar; liked songs collect under **Favorites**.
- Type in the top-bar search to filter songs, albums, artists and playlists at once. From another page ENHAPLAYER
  jumps to Songs when you start searching; `Esc` in the search box clears it.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` | Play / pause (when not typing) |
| `Ctrl`/`Cmd` + `K` or `Ctrl` + `F` | Focus the search box |
| `Esc` | Close the queue drawer, clear search, or dismiss a modal/menu |

## Data & privacy

| What | Where |
| --- | --- |
| App data (Linux) | `~/.config/enhaplayer` (override with `ENHAPLAYER_USER_DATA_DIR`) |
| App data (Windows) | `%APPDATA%\enhaplayer`, or sibling `ENHAPLAYER-data/` for the portable EXE |
| Library, playlists, settings | `library.json` inside the desktop data folder |
| Imported cookies | `cookies.txt` inside the desktop data folder; owner-only permissions where supported |
| Cached cover art | `covers/` inside the desktop data folder |
| Downloaded audio | `~/Music/ENHAPLAYER` by default, changeable in Settings (or `ENHAPLAYER_DOWNLOAD_DIR`) |
| Portable Windows downloads | `ENHAPLAYER-data/Downloads/` beside the portable EXE when writable |
| Android library | Private on-device IndexedDB; uninstalling the app removes imported audio and library data |

Desktop imports are references to the original files; ENHAPLAYER does not move or copy those files. Android imports
are stored in the app’s private on-device database so playback is available inside the app. ENHAPLAYER talks to no
server of its own. Network requests happen only for things you ask for: fetching YouTube previews, downloading
YouTube media on desktop (through `yt-dlp`), and loading YouTube thumbnail images in the preview.

The desktop renderer runs sandboxed with context isolation and no Node.js access; privileged work happens in the
main process behind a narrow IPC API (`window.enhaplayer`). Desktop local media is served through a custom
`media://` protocol that only resolves files tracked by the library and supports HTTP Range requests for seeking.

## Testing

```bash
npm run test:e2e
```

The end-to-end suite launches the real Electron app against a temporary data folder, generates tagged test
audio with `ffmpeg`, and drives the interface with Playwright:

1. Empty first launch and import dialog.
2. Importing individual files and a folder through the native pickers (mocked dialogs).
3. Sorting, search, and empty-state handling on Songs.
4. Playback, favorites, next/previous, shuffle and repeat.
5. Queue management (play next, add to queue, drawer, jump, remove, clear).
6. Playlists: create, duplicate-name validation, add, reorder, remove, rename, delete.
7. Albums and artists pages with detail navigation.
8. Settings: audio format, concurrency, tool status, download folder, cookies import/replace/remove
   (including `0600` permission and invalid-file checks).
9. YouTube: URL validation, preview via `yt-dlp`, a real short download, playback of the result, and a
   playlist-tagged batch that auto-creates a playlist.
10. Clearing downloads and library, and the final empty state.

Screenshots from each step are written to `artifacts/e2e-*.png`. The YouTube steps need network access; if
YouTube blocks the request the script reports it loudly and exits non-zero, while the local checks still run.

The backend was also exercised directly with Node (store, local import, cookies parsing) during development.

## Project structure

```
electron/            Main process (CommonJS)
  main.cjs           Window, IPC handlers, media:// protocol, app events
  preload.cjs        contextBridge API exposed as window.enhaplayer
  store.cjs          JSON persistence, settings, playlists, cookies import
  library.cjs        Local scanning, tag/cover extraction, track records
  youtube.cjs        URL parsing, previews, download queue, yt-dlp wrapper
  tools.cjs          yt-dlp / ffmpeg discovery and versions
src/                 Renderer (React + Vite)
  App.jsx            Shell, routing stack, modals, keyboard, drag & drop
  pages/             Home, Songs, Albums, Artists, Playlists, Favorites, Downloads, Settings
  components/        Player bar, queue drawer, sidebar, cards, track list, modals, menus…
  lib/               Desktop/web API adapters, player, themes, formatting and library helpers
  styles/            Theme tokens, responsive layout, components and pages
android/             Capacitor Android project (generated web assets are not committed)
.github/             CI/release workflows, issue forms and PR template
tests/e2e.cjs        Playwright end-to-end regression suite
capacitor.config.json Android app ID/name and web asset configuration
build/icon.png       App icon rendered from src/assets/icon.svg
```

## Troubleshooting

- **“yt-dlp and ffmpeg are needed for YouTube”** — install both, then use **Recheck** in Settings →
  YouTube tools. ENHAPLAYER checks `PATH` plus `~/.local/bin`, `~/bin`, `/usr/local/bin`, `/usr/bin`, `/bin` and
  `/snap/bin`.
- **YouTube asks to sign in / says “confirm you're not a bot”** — import fresh cookies from a signed-in browser
  (see above), then retry the fetch. Keep `yt-dlp` up to date (`yt-dlp -U` or your package manager).
- **A download fails** — the job row shows the error reported by `yt-dlp`. Fix cookies/URL or retry; already
  finished tracks stay in your library.
- **A track shows “Missing”** — the file was moved, renamed or deleted outside ENHAPLAYER. Restore it at the same
  path or remove the entry from the track menu.
- **AppImage won't start** — make it executable (`chmod +x`), or run with `--appimage-extract-and-run` if FUSE
  is unavailable.
- **Blank window on Linux with an NVIDIA driver / sandbox errors** — launch with `--no-sandbox` or
  `--disable-gpu` as appropriate for your system.

## Legal & acceptable use

ENHAPLAYER is a personal media player. Downloading content from YouTube is subject to the
[YouTube Terms of Service](https://www.youtube.com/t/terms) and to copyright law in your jurisdiction. Use
the YouTube import features **only for content you own, that is licensed for reuse (for example under a
Creative Commons licence), or that you have explicit permission to download**. Do not use ENHAPLAYER to bypass paywalls,
DRM, or access controls on content you are not entitled to access.

Your `cookies.txt` file grants access to your YouTube account — treat it like a password. ENHAPLAYER stores it only on
your computer with owner-only permissions and sends it only to YouTube via `yt-dlp`; never share it or commit it
to version control. You are responsible for how you use the app and for complying with the laws and terms that
apply to you.

## License

MIT © 2026 Diaa

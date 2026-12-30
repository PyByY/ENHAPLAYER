/*
 * End-to-end regression test for ENHAPLAYER.
 *
 * Launches the real Electron app against throwaway data folders, drives the UI
 * with Playwright, and checks local import, playback, queue, playlists, search,
 * settings, cookies, and (when the network allows) a real YouTube download.
 *
 * Run with:  npm run test:e2e
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const ROOT = path.join(__dirname, '..');
const TMP = path.join(os.tmpdir(), 'enhaplayer-e2e');
const MUSIC = path.join(TMP, 'music');
const DATA = path.join(TMP, 'data');
const DOWNLOADS = path.join(TMP, 'downloads');
const COVER_DIR = path.join(TMP, 'covers');
const ARTIFACTS = path.join(ROOT, 'artifacts');
const YT_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';

const steps = [];
let stepNo = 0;
function step(name) {
  stepNo += 1;
  steps.push(`  ${String(stepNo).padStart(2, '0')}. ${name}`);
  console.log(`\n▶ ${stepNo}. ${name}`);
}

async function main() {
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(MUSIC, { recursive: true });
  fs.mkdirSync(COVER_DIR, { recursive: true });
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await buildFixtureMusic();

  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['.', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
    cwd: ROOT,
    env: {
      ...process.env,
      ENHAPLAYER_USER_DATA_DIR: DATA,
      ENHAPLAYER_DOWNLOAD_DIR: DOWNLOADS,
      DISPLAY: process.env.DISPLAY || ':0',
    },
  });

  const problems = [];
  const page = await app.firstWindow();
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'error') problems.push(`console.error: ${text}`);
    if (message.type() === 'warning' && /React|Warning: Each child/.test(text)) problems.push(`console.warning: ${text}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));

  const shot = async (name) => {
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(ARTIFACTS, name) });
  };
  const toast = (text) => page.locator('.toast', { hasText: text }).first();
  const row = (title) => page.locator('[data-testid="track-row"]', { hasText: title }).first();
  const trackTitles = async () =>
    page.locator('[data-testid="track-row"] .track-title').allTextContents();

  async function openRowMenu(title) {
    const target = row(title);
    await target.scrollIntoViewIfNeeded();
    await target.hover();
    await target.locator('.menu-trigger').click();
    await page.waitForSelector('.menu');
  }
  async function menuClick(label) {
    await page.locator('.menu .menu-item', { hasText: label }).first().click();
  }
  async function mockDialog(title, paths) {
    await app.evaluate(({ dialog }, spec) => {
      if (!globalThis.__enhaplayerRealDialog) globalThis.__enhaplayerRealDialog = dialog.showOpenDialog.bind(dialog);
      dialog.showOpenDialog = async (...args) => {
        const options = args.length > 1 ? args[1] : args[0];
        if (spec.title && options && options.title !== spec.title) {
          return globalThis.__enhaplayerRealDialog(...args);
        }
        return { canceled: false, filePaths: spec.paths };
      };
    }, { title, paths });
  }

  try {
    /* ------------------------------------------------------------------ */
    step('First launch shows the empty home screen');
    await page.waitForSelector('.hero h2', { timeout: 20000 });
    assert.match(await page.locator('.hero h2').textContent(), /Good (morning|afternoon|evening|night)\./);
    assert.equal(await page.locator('.feature-card').count(), 3);
    assert.equal(await page.locator('.player-title').textContent(), 'Nothing playing');
    assert.equal(await page.title(), 'ENHAPLAYER');
    assert.equal(await page.evaluate(() => typeof window.enhaplayer), 'object');
    await shot('e2e-01-empty-home.png');

    /* ------------------------------------------------------------------ */
    step('Import dialog lists local + YouTube options and closes with Escape');
    await page.click('[data-testid="topbar-import"]');
    await page.waitForSelector('.modal');
    assert.equal(await page.locator('.import-option').count(), 3);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.modal', { state: 'detached' });
    await page.click('[data-testid="topbar-youtube"]');
    await page.waitForSelector('[data-testid="youtube-url"]');
    assert.equal(await page.locator('.topbar-title').textContent(), 'YouTube & Downloads');
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'yt-url');
    await page.click('[data-testid="nav-home"]');

    /* ------------------------------------------------------------------ */
    step('Import individual files and a folder through the native pickers');
    const mp3s = ['01 First Light.mp3', '04 Paper Kites.mp3', '07 Rain on Glass.mp3'].map((name) => path.join(MUSIC, name));
    await mockDialog('Import music files', mp3s);
    await page.click('[data-testid="topbar-import"]');
    await page.click('[data-testid="import-files"]');
    await toast('3 songs added to your library').waitFor({ timeout: 15000 });
    await page.waitForSelector('.modal', { state: 'detached' });
    await mockDialog('Choose a music folder', [MUSIC]);
    await page.click('.hero .btn-primary');
    await page.click('[data-testid="import-folder"]');
    await toast('5 songs added to your library (3 already in library)').waitFor({ timeout: 20000 });
    await page.waitForFunction(() => document.querySelector('.hero-copy')?.textContent.includes('8 songs'));
    assert.match(await page.locator('.hero-copy').textContent(), /8 songs · 4 albums · 3 min of music/);
    await shot('e2e-02-home-populated.png');

    /* ------------------------------------------------------------------ */
    step('Songs page: sort, search, clear');
    await page.click('[data-testid="nav-songs"]');
    await page.waitForSelector('[data-testid="track-row"]');
    assert.equal(await page.locator('[data-testid="track-row"]').count(), 8);
    await page.selectOption('.select', 'title');
    assert.deepEqual((await trackTitles())[0], 'Afterglow');
    await page.selectOption('.select', 'artist');
    assert.deepEqual((await trackTitles()).slice(0, 2), ['Paper Kites', 'Slow Tea']);
    await page.selectOption('.select', 'recent');
    await page.fill('#global-search', 'amina');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="track-row"]').length === 2);
    assert.deepEqual((await trackTitles()).sort(), ['Paper Kites', 'Slow Tea']);
    await page.locator('.toolbar-chip').waitFor();
    await page.click('.search-clear');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="track-row"]').length === 8);
    await page.fill('#global-search', 'zzz-nothing');
    await page.waitForSelector('.empty-state');
    assert.match(await page.locator('.empty-state h3').textContent(), /No songs match/);
    await page.click('.empty-state .btn');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="track-row"]').length === 8);
    await shot('e2e-03-songs.png');

    /* ------------------------------------------------------------------ */
    step('Playback: play, favorite, next/previous, shuffle, repeat');
    // Sort alphabetically so the queue order is deterministic.
    await page.selectOption('.select', 'title');
    await page.waitForFunction(() => document.querySelector('[data-testid="track-row"] .track-title')?.textContent === 'Afterglow');
    await row('Afterglow').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="player-play"]')?.getAttribute('aria-label') === 'Pause');
    assert.equal(await page.locator('.player-title').textContent(), 'Afterglow');
    await page.waitForFunction(() => document.querySelector('[data-testid="player-time"]')?.textContent !== '0:00', null, {
      timeout: 8000,
    });
    assert.match(await row('Afterglow').getAttribute('class'), /is-current/);
    assert.match(await row('Afterglow').getAttribute('class'), /is-playing/);
    await page.click('[data-testid="player-favorite"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="player-favorite"]')?.classList.contains('is-liked'));
    await page.click('[data-testid="player-next"]');
    await page.waitForFunction(() => document.querySelector('.player-title')?.textContent === 'City Static');
    await page.click('[data-testid="player-prev"]');
    await page.waitForFunction(() => document.querySelector('.player-title')?.textContent === 'Afterglow');
    await page.locator('.player-controls .player-toggle').first().click();
    assert.equal(await page.locator('.player-controls .player-toggle').first().getAttribute('aria-pressed'), 'true');
    await page.locator('.player-controls .player-toggle').first().click();
    assert.equal(await page.locator('.player-controls .player-toggle').first().getAttribute('aria-pressed'), 'false');
    const repeatBtn = page.locator('.player-controls .player-toggle').last();
    await repeatBtn.click();
    assert.equal(await repeatBtn.getAttribute('title'), 'Repeat all');
    await repeatBtn.click();
    assert.equal(await repeatBtn.getAttribute('title'), 'Repeat one');
    await repeatBtn.click();
    assert.equal(await repeatBtn.getAttribute('title'), 'Repeat off');
    await shot('e2e-04-playing.png');
    await page.click('[data-testid="player-play"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="player-play"]')?.getAttribute('aria-label') === 'Play');
    await page.click('[data-testid="player-play"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="player-play"]')?.getAttribute('aria-label') === 'Pause');

    /* ------------------------------------------------------------------ */
    step('Favorites page reflects liked songs');
    await page.click('[data-testid="nav-favorites"]');
    await page.waitForSelector('[data-testid="track-row"]');
    assert.deepEqual(await trackTitles(), ['Afterglow']);
    assert.match(await page.locator('.detail-meta').textContent(), /1 song/);
    await shot('e2e-05-favorites.png');
    await page.click('[data-testid="nav-songs"]');

    /* ------------------------------------------------------------------ */
    step('Queue: play next, add to queue, drawer, jump, remove, clear');
    await openRowMenu('Slow Tea');
    await menuClick('Play next');
    await toast('will play next').waitFor();
    await openRowMenu('Rain on Glass');
    await menuClick('Add to queue');
    await toast('to the queue').waitFor();
    await page.click('[data-testid="queue-toggle"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="queue-drawer"]')?.classList.contains('is-open'));
    // 8 queued songs + Slow Tea (play next) + Rain on Glass (add to queue), minus the current one.
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="queue-item"]').length === 9);
    assert.equal((await page.locator('[data-testid="queue-item"] .queue-row-title').allTextContents())[0], 'Slow Tea');
    await shot('e2e-06-queue.png');
    await page.locator('[data-testid="queue-item"]').first().click();
    await page.waitForFunction(() => document.querySelector('.player-title')?.textContent === 'Slow Tea');
    // Remove an upcoming item via its X button.
    const beforeRemove = await page.locator('[data-testid="queue-item"]').count();
    await page.locator('[data-testid="queue-item"]').first().hover();
    await page.locator('[data-testid="queue-item"]').first().locator('.queue-row-remove').click();
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid="queue-item"]').length === n, beforeRemove - 1);
    await page.waitForFunction(() => document.querySelector('.queue-now-title')?.textContent === 'Slow Tea');
    await page.locator('.queue-subhead .link-btn').click();
    await page.waitForSelector('.queue-empty');
    assert.match(await page.locator('.queue-empty-title').textContent(), /Nothing up next/);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-testid="queue-drawer"]')?.classList.contains('is-open'));

    /* ------------------------------------------------------------------ */
    step('Playlists: create, add songs, rename, reorder, remove, delete');
    await page.locator('.sidebar-section-head .icon-btn').click();
    await page.waitForSelector('#prompt-input');
    await page.fill('#prompt-input', 'Road Trip');
    await page.locator('.modal-footer .btn-primary').click();
    await toast('Created “Road Trip”').waitFor();
    await page.locator('.playlist-link', { hasText: 'Road Trip' }).waitFor();
    // Duplicate name is rejected with a friendly error inside the prompt.
    await page.locator('.sidebar-section-head .icon-btn').click();
    await page.fill('#prompt-input', 'road trip');
    await page.locator('.modal-footer .btn-primary').click();
    await page.locator('.modal .form-error').waitFor();
    assert.match(await page.locator('.modal .form-error').textContent(), /already have a playlist/);
    await page.keyboard.press('Escape');
    // Add three songs with the row "+" button.
    for (const title of ['First Light', 'Paper Kites', 'Slow Tea']) {
      const target = row(title);
      await target.hover();
      await target.locator('.track-add').click();
      await page.waitForSelector('.picker-row');
      await page.locator('[data-testid="picker-playlist"]', { hasText: 'Road Trip' }).click();
      await toast('to “Road Trip”').waitFor();
      await page.waitForSelector('.modal', { state: 'detached' });
    }
    // Adding the same song again reports that it is already there.
    const dupTarget = row('First Light');
    await dupTarget.hover();
    await dupTarget.locator('.track-add').click();
    await page.locator('[data-testid="picker-playlist"]', { hasText: 'Road Trip' }).click();
    await toast('Already in “Road Trip”').waitFor();
    await page.waitForSelector('.modal', { state: 'detached' });

    await page.locator('.playlist-link', { hasText: 'Road Trip' }).click();
    await page.waitForSelector('.playlist-detail-page');
    assert.equal(await page.locator('.detail-info h1').textContent(), 'Road Trip');
    assert.deepEqual(await trackTitles(), ['First Light', 'Paper Kites', 'Slow Tea']);
    await shot('e2e-07-playlist-detail.png');

    // Reorder: Paper Kites up one, Slow Tea up two.
    await openRowMenu('Paper Kites');
    await menuClick('Move up');
    await page.waitForFunction(() => {
      const titles = [...document.querySelectorAll('[data-testid="track-row"] .track-title')].map((el) => el.textContent);
      return titles[0] === 'Paper Kites';
    });
    await openRowMenu('Slow Tea');
    await menuClick('Move up');
    await page.waitForFunction(() => {
      const titles = [...document.querySelectorAll('[data-testid="track-row"] .track-title')].map((el) => el.textContent);
      return titles.join('|') === 'Paper Kites|Slow Tea|First Light';
    });
    // Remove a song from the playlist (keeps it in the library).
    await openRowMenu('Slow Tea');
    await menuClick('Remove from this playlist');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="track-row"]').length === 2);
    // Rename.
    await page.click('[data-testid="playlist-rename"]');
    await page.waitForSelector('#prompt-input');
    assert.equal(await page.inputValue('#prompt-input'), 'Road Trip');
    await page.fill('#prompt-input', 'Weekend Mix');
    await page.locator('.modal-footer .btn-primary').click();
    await toast('Renamed to “Weekend Mix”').waitFor();
    await page.waitForFunction(() => document.querySelector('.detail-info h1')?.textContent === 'Weekend Mix');
    assert.equal(await page.locator('.topbar-title').textContent(), 'Weekend Mix');

    // Playlist card and its menu on the Playlists page.
    await page.click('[data-testid="nav-playlists"]');
    await page.waitForSelector('[data-testid="playlist-card"]');
    assert.equal(await page.locator('[data-testid="playlist-card"]').count(), 1);
    await page.locator('[data-testid="playlist-card"]').hover();
    await page.locator('[data-testid="playlist-card"] .menu-trigger').click();
    await page.waitForSelector('.menu');
    assert.deepEqual(await page.locator('.menu .menu-item').allTextContents(), ['Rename playlist', 'Delete playlist']);
    await page.keyboard.press('Escape');
    await shot('e2e-08-playlists.png');

    // Delete from the detail page.
    await page.locator('[data-testid="playlist-card"]').click();
    await page.click('[data-testid="playlist-delete"]');
    await page.waitForSelector('[data-testid="confirm-action"]');
    await page.click('[data-testid="confirm-action"]');
    await toast('Deleted “Weekend Mix”').waitFor();
    await page.waitForSelector('.playlists-page .empty-state');
    assert.match(await page.locator('.empty-state h3').textContent(), /No playlists yet/);

    /* ------------------------------------------------------------------ */
    step('Albums and artists pages with detail navigation');
    await page.click('[data-testid="nav-albums"]');
    await page.waitForSelector('[data-testid="album-card"]');
    assert.equal(await page.locator('[data-testid="album-card"]').count(), 4);
    await page.locator('[data-testid="album-card"]', { hasText: 'Neon Horizons' }).click();
    await page.waitForSelector('.album-detail-page');
    assert.equal(await page.locator('.detail-info h1').textContent(), 'Neon Horizons');
    assert.deepEqual(await trackTitles(), ['First Light', 'City Static', 'Afterglow']);
    await shot('e2e-09-album-detail.png');
    await page.locator('.detail-meta .link-btn').click();
    await page.waitForSelector('.artist-detail-page');
    assert.equal(await page.locator('.detail-info h1').textContent(), 'The Test Pilots');
    assert.equal(await page.locator('[data-testid="track-row"]').count(), 3);
    await shot('e2e-10-artist-detail.png');
    await page.locator('.back-btn').click();
    await page.waitForSelector('.album-detail-page');
    await page.locator('.back-btn').click();
    await page.waitForSelector('.albums-page');
    await page.click('[data-testid="nav-artists"]');
    await page.waitForSelector('[data-testid="artist-card"]');
    assert.equal(await page.locator('[data-testid="artist-card"]').count(), 4);
    await shot('e2e-11-artists.png');

    /* ------------------------------------------------------------------ */
    step('Settings: format, concurrency, tools, cookies lifecycle');
    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="import-cookies"]');
    assert.equal(await page.locator('[data-testid="theme-red"]').getAttribute('aria-checked'), 'true');
    await page.click('[data-testid="theme-midnight"]');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'midnight');
    let themeState = await page.evaluate(() => window.enhaplayer.settings.getState());
    assert.equal(themeState.settings.theme, 'midnight');
    await page.click('[data-testid="theme-red"]');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'red');
    await page.click('[data-testid="format-flac"]');
    await toast('Downloads will be saved as FLAC').waitFor();
    await page.click('[data-testid="concurrency-3"]');
    await page.waitForTimeout(250);
    let state = await page.evaluate(() => window.enhaplayer.settings.getState());
    assert.equal(state.settings.audioFormat, 'flac');
    assert.equal(state.settings.concurrency, 3);
    assert.equal(state.tools.ytdlp.available, true);
    assert.equal(state.tools.ffmpeg.available, true);
    assert.equal(await page.locator('.tool-row.is-ok').count(), 2);
    assert.equal(await page.locator('.cookies-card .status-pill').textContent(), 'Not added');
    await page.click('[data-testid="recheck-tools-settings"]');
    await toast('yt-dlp and ffmpeg are ready').waitFor();

    // Choose a download folder through the mocked native picker.
    const newDl = path.join(TMP, 'custom-downloads');
    await mockDialog('Choose a download folder', [newDl]);
    await page.click('[data-testid="choose-folder"]');
    await toast('Download folder updated').waitFor();
    assert.ok((await page.locator('.folder-path').first().textContent()).includes('custom-downloads'));
    // Back to FLAC → MP3 for the YouTube test below.
    await page.click('[data-testid="format-mp3"]');
    await toast('Downloads will be saved as MP3').waitFor();

    // Import cookies: bad file first, then a valid Netscape file.
    const badFile = path.join(TMP, 'bad-cookies.txt');
    fs.writeFileSync(badFile, 'this is not a netscape cookie file');
    await mockDialog('Import YouTube cookies', [badFile]);
    await page.click('[data-testid="import-cookies"]');
    await page.locator('.cookies-card .form-error').waitFor();
    assert.match(await page.locator('.cookies-card .form-error').textContent(), /no usable cookies/);
    const goodCookies = path.join(TMP, 'cookies.txt');
    fs.writeFileSync(
      goodCookies,
      '# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tSID\tabc123\n#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t0\tHSID\tdef456\n'
    );
    await mockDialog('Import YouTube cookies', [goodCookies]);
    await page.click('[data-testid="import-cookies"]');
    await toast('Cookies imported · 2 cookies').waitFor();
    await page.waitForSelector('[data-testid="cookie-status"]');
    assert.equal(await page.locator('.cookies-card .status-pill').textContent(), 'Active');
    assert.equal(await page.locator('[data-testid="import-cookies"]').textContent().then((t) => t.trim()), 'Replace cookies.txt');
    const cookiePath = path.join(DATA, 'cookies.txt');
    assert.equal(fs.existsSync(cookiePath), true);
    assert.equal(fs.statSync(cookiePath).mode & 0o777, 0o600);
    assert.match(fs.readFileSync(cookiePath, 'utf8'), /HSID/);
    await shot('e2e-12-settings-cookies.png');
    await page.click('[data-testid="nav-downloads"]');
    assert.match(await page.locator('[data-testid="cookie-chip"]').textContent(), /Cookies active · 2/);
    await page.click('[data-testid="nav-settings"]');
    await page.click('[data-testid="remove-cookies"]');
    await page.waitForSelector('[data-testid="confirm-action"]');
    await page.click('[data-testid="confirm-action"]');
    await toast('Saved cookies removed').waitFor();
    await page.waitForFunction(() => document.querySelector('.cookies-card .status-pill')?.textContent === 'Not added');
    assert.equal(fs.existsSync(cookiePath), false);

    /* ------------------------------------------------------------------ */
    step('YouTube importer: validation error, preview, download, library + playlist');
    await page.click('[data-testid="nav-downloads"]');
    await page.waitForSelector('[data-testid="youtube-url"]');
    assert.match(await page.locator('[data-testid="cookie-chip"]').textContent(), /No cookies · Add/);
    await page.fill('[data-testid="youtube-url"]', 'https://example.com/not-youtube');
    await page.click('[data-testid="youtube-fetch"]');
    await page.waitForSelector('[data-testid="youtube-error"]');
    assert.match(await page.locator('[data-testid="youtube-error"]').textContent(), /Please paste a YouTube link/);

    let ytWorked = false;
    try {
      await page.fill('[data-testid="youtube-url"]', YT_URL);
      await page.click('[data-testid="youtube-fetch"]');
      await page.waitForSelector('[data-testid="youtube-preview"]', { timeout: 60000 });
      assert.match(await page.locator('.preview-info h2').textContent(), /Me at the zoo/i);
      assert.match(await page.locator('.preview-info .eyebrow').textContent(), /Video/);
      await shot('e2e-13-youtube-preview.png');
      await page.click('[data-testid="youtube-download"]');
      await page.waitForSelector('[data-testid="job-row"]', { timeout: 15000 });
      await shot('e2e-14-download-progress.png');
      await page.waitForSelector('[data-testid="job-row"][data-status="done"]', { timeout: 120000 });
      ytWorked = true;
      await toast('1 track added to your library').waitFor({ timeout: 10000 });
      // The finished download can be played right away.
      await page.locator('[data-testid="job-row"] .btn', { hasText: 'Play' }).click();
      await page.waitForFunction(() => /Me at the zoo/i.test(document.querySelector('.player-title')?.textContent || ''), null, {
        timeout: 10000,
      });
      const dlFiles = fs.readdirSync(newDl).filter((name) => name.endsWith('.mp3') || name.endsWith('.jpg'));
      assert.ok(dlFiles.length >= 1, 'downloaded audio should exist in the chosen folder');
      await shot('e2e-15-download-done.png');

      // Songs page now includes the downloaded track.
      await page.click('[data-testid="nav-songs"]');
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="track-row"]').length === 9);
      await row('Me at the zoo').waitFor();
      assert.equal(await row('Me at the zoo').locator('.badge-source').textContent(), 'YT');

      // Playlist batch: start one download under a playlist title and verify the
      // playlist is created automatically with the new track inside.
      const before = await page.evaluate(() => window.enhaplayer.youtube.list());
      await page.evaluate(
        (url) =>
          window.enhaplayer.youtube.start({
            playlistTitle: 'YouTube Mix',
            items: [{ id: 'jNQXAC9IVRw', title: 'Me at the zoo', uploader: 'jawed', duration: 19, thumbnail: null, url }],
          }),
        YT_URL
      );
      await toast('saved to “YouTube Mix”').waitFor({ timeout: 120000 });
      await page.locator('.playlist-link', { hasText: 'YouTube Mix' }).waitFor({ timeout: 10000 });
      await page.locator('.playlist-link', { hasText: 'YouTube Mix' }).click();
      await page.waitForSelector('.playlist-detail-page');
      assert.equal(await page.locator('[data-testid="track-row"]').count(), 1);
      assert.match(await trackTitles().then((t) => t[0]), /Me at the zoo/i);
      const jobsAfter = await page.evaluate(() => window.enhaplayer.youtube.list());
      assert.ok(jobsAfter.length > before.length);
      assert.ok(jobsAfter.some((job) => job.playlistTitle === 'YouTube Mix' && job.status === 'done'));
    } catch (error) {
      // Downloads depend on the network and on YouTube not blocking this IP.
      // Surface the failure loudly but still finish the remaining local checks.
      console.error('\n⚠ YouTube portion did not complete:', error.message.split('\n')[0]);
      problems.push(`YouTube flow failed: ${error.message.split('\n')[0]}`);
    }

    /* ------------------------------------------------------------------ */
    step('Clear finished downloads, clear library, verify empty state');
    await page.click('[data-testid="nav-downloads"]');
    await page.waitForSelector('[data-testid="clear-finished"]');
    await page.click('[data-testid="clear-finished"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="job-row"]'));
    await page.click('[data-testid="nav-settings"]');
    await page.waitForSelector('[data-testid="clear-library"]');
    await page.click('[data-testid="clear-library"]');
    await page.waitForSelector('[data-testid="confirm-action"]');
    await page.click('[data-testid="confirm-action"]');
    await toast('Library cleared').waitFor();
    await page.waitForFunction(() => document.querySelector('.nav-count') === null);
    await page.click('[data-testid="nav-home"]');
    await page.waitForSelector('.feature-card');
    assert.equal(await page.locator('.player-title').textContent(), 'Nothing playing');
    assert.match(await page.locator('.hero-copy').textContent(), /Bring your local collection/);
    const finalLib = await page.evaluate(() => window.enhaplayer.library.get());
    assert.equal(finalLib.tracks.length, 0);
    assert.equal(finalLib.playlists.length, 0);
    await shot('e2e-16-home-after-clear.png');
  } finally {
    await app.close().catch(() => {});
  }

  console.log('\n────────────────────────────────────────');
  console.log(`${stepNo} steps completed${problems.length ? ` with ${problems.length} problem(s)` : ' with no problems'}`);
  console.log(steps.join('\n'));
  if (problems.length) {
    console.log('\nProblems:');
    for (const item of problems) console.log(' -', item);
    process.exitCode = 2;
  }
}

async function buildFixtureMusic() {
  const { execFileSync } = require('node:child_process');
  const run = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  // Two simple cover images drawn with lavfi.
  run(['-f', 'lavfi', '-i', 'color=c=0x3b2a5a:s=420x420,drawbox=x=50:y=50:w=320:h=320:color=0xf06a2a@0.9:t=fill,drawbox=x=130:y=130:w=160:h=160:color=0x241a33@0.95:t=fill', '-frames:v', '1', path.join(COVER_DIR, 'neon.png')]);
  run(['-f', 'lavfi', '-i', 'color=c=0x1f5f6b:s=420x420,drawbox=x=60:y=60:w=300:h=300:color=0xf2d0a4@0.9:t=fill,drawbox=x=120:y=120:w=180:h=180:color=0x174852@0.95:t=fill', '-frames:v', '1', path.join(COVER_DIR, 'quiet.png')]);

  const mp3 = (out, freq, dur, title, artist, album, track, year, genre, cover) =>
    run([
      '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=${dur}`, '-i', path.join(COVER_DIR, cover),
      '-map', '0:a', '-map', '1:v', '-c:a', 'libmp3lame', '-b:a', '128k', '-c:v', 'png', '-id3v2_version', '3',
      '-metadata', `title=${title}`, '-metadata', `artist=${artist}`, '-metadata', `album=${album}`,
      '-metadata', `track=${track}`, '-metadata', `date=${year}`, '-metadata', `genre=${genre}`,
      '-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)', path.join(MUSIC, out),
    ]);
  const plain = (out, freq, dur, title, artist, album, track, year, genre, codec) =>
    run([
      '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=${dur}`, '-c:a', codec, ...(codec === 'flac' ? [] : ['-b:a', '128k']),
      '-metadata', `title=${title}`, '-metadata', `artist=${artist}`, '-metadata', `album=${album}`,
      '-metadata', `track=${track}`, '-metadata', `date=${year}`, '-metadata', `genre=${genre}`, path.join(MUSIC, out),
    ]);

  mp3('01 First Light.mp3', 330, 22, 'First Light', 'The Test Pilots', 'Neon Horizons', 1, 2024, 'Electronic', 'neon.png');
  mp3('02 City Static.mp3', 440, 27, 'City Static', 'The Test Pilots', 'Neon Horizons', 2, 2024, 'Electronic', 'neon.png');
  mp3('03 Afterglow.mp3', 550, 19, 'Afterglow', 'The Test Pilots', 'Neon Horizons', 3, 2024, 'Electronic', 'neon.png');
  mp3('04 Paper Kites.mp3', 392, 17, 'Paper Kites', 'Amina Vale', 'Quiet Mornings', 1, 2022, 'Acoustic', 'quiet.png');
  plain('05 Slow Tea.flac', 466, 24, 'Slow Tea', 'Amina Vale', 'Quiet Mornings', 2, 2022, 'Acoustic', 'flac');
  plain('06 Signal Lost.m4a', 294, 21, 'Signal Lost', 'Orbit Club', 'Midnight Signals', 1, 2025, 'Synthwave', 'aac');
  mp3('07 Rain on Glass.mp3', 349, 16, 'Rain on Glass', 'Mira Sol', 'Singles', 1, 2021, 'Indie', 'quiet.png');
  plain('08 Last Train Home.opus', 523, 26, 'Last Train Home', 'Orbit Club', 'Midnight Signals', 2, 2025, 'Synthwave', 'libopus');
}

main().catch((error) => {
  console.error('\nE2E FAILED:', error);
  process.exit(1);
});

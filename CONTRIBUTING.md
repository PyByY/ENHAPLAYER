# Contributing to ENHAPLAYER

Thanks for considering a contribution. Bug reports, documentation fixes, accessibility improvements and focused code changes are welcome.

## Before opening an issue

- Search existing issues to avoid duplicates.
- Include your operating system, ENHAPLAYER version, and clear reproduction steps.
- Never attach `cookies.txt`, access tokens, private media, or other personal data. Remove sensitive paths and account details from logs and screenshots.

## Development setup

Requirements: Node.js 20.19+ (or 22.12+) and npm. Android work additionally needs Java 21 and the Android SDK. YouTube tests/build features on desktop require `yt-dlp` and `ffmpeg`.

```bash
npm ci
npm run dev
```

Useful checks before submitting a pull request:

```bash
npm run build
npm run test:e2e
```

The end-to-end suite launches Electron, uses temporary test data, and exercises a live YouTube preview/download. It needs a graphical display, `yt-dlp`, `ffmpeg`, and network access to YouTube. Don’t include generated output from `dist/`, `release/`, `artifacts/`, or Android build directories in a pull request.

## Pull requests

- Keep changes focused and follow the existing React/CSS/Electron patterns.
- Add or update tests and documentation when behavior changes.
- Preserve the YouTube acceptable-use guidance and never commit cookies, signing keys, or personal library data.
- Describe what changed, how it was tested, and any platform limitations.

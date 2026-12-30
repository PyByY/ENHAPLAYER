'use strict';

const fs = require('node:fs');
const path = require('node:path');
const pkg = require('../package.json');

const projectRoot = path.resolve(__dirname, '..');
const source = path.join(projectRoot, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const outputDir = path.join(projectRoot, 'release');
const destination = path.join(outputDir, `ENHAPLAYER-${pkg.version}-android-debug.apk`);

if (!fs.existsSync(source)) {
  console.error(`Android APK not found: ${source}`);
  process.exit(1);
}

fs.mkdirSync(outputDir, { recursive: true });
fs.copyFileSync(source, destination);
console.log(`Android debug APK copied to ${destination}`);

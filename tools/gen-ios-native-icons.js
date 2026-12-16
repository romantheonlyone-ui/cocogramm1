'use strict';

const fs = require('fs');
const path = require('path');
const {
  root,
  appIcon,
  logoIcon,
} = require('./icon-utils');

const out = path.join(root, 'ios-native', 'icons');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const files = [
    ['AppIcon60x60@2x.png', 120, 'app'],
    ['AppIcon60x60@3x.png', 180, 'app'],
    ['AppIcon76x76@2x~ipad.png', 152, 'app'],
    ['AppIcon83.5x83.5@2x~ipad.png', 167, 'app'],
    ['Logo.png', 180, 'logo'],
  ];
  for (const [name, size, kind] of files) {
    const data = kind === 'logo' ? await logoIcon(size) : await appIcon(size);
    fs.writeFileSync(path.join(out, name), data);
  }
  console.log(`iOS-native: ${files.length} иконок в ios-native/icons`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

'use strict';

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const logoPath = path.join(root, 'web', 'assets', 'logo.svg');
const out = path.join(root, 'ios-native', 'icons');

async function icon(size) {
  return sharp(logoPath)
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const files = [
    ['AppIcon60x60@2x.png', 120],
    ['AppIcon60x60@3x.png', 180],
    ['AppIcon76x76@2x~ipad.png', 152],
    ['AppIcon83.5x83.5@2x~ipad.png', 167],
    ['Logo.png', 180],
  ];
  for (const [name, size] of files) {
    fs.writeFileSync(path.join(out, name), await icon(size));
  }
  console.log(`iOS-native: ${files.length} иконок в ios-native/icons`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

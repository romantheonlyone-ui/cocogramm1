'use strict';

/**
 * Иконки и заставки для Android и iOS из присланной иконки Cocogramm.
 * Запуск: node tools/gen-mobile-assets.js
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const sharp = require('sharp');
const {
  root,
  appIcon,
  featheredLogo,
  logoIcon,
} = require('./icon-utils');

const androidRes = path.join(root, 'android', 'app', 'src', 'main', 'res');
const iosAssets = path.join(root, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset');

const ANDROID = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
];

const SPLASH = [
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
];

async function circleIcon(size) {
  const icon = await appIcon(size);
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`,
  );
  return sharp(icon)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

async function adaptiveForeground(size) {
  return featheredLogo(size, 0.8);
}

async function splash(width, height) {
  const logoSize = Math.round(Math.min(width, height) * 0.34);
  const logo = (await logoIcon(logoSize)).toString('base64');
  const fontSize = Math.max(20, Math.round(Math.min(width, height) * 0.064));
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff1f8"/>
          <stop offset=".55" stop-color="#ffdceb"/>
          <stop offset="1" stop-color="#ffbedb"/>
        </linearGradient>
        <radialGradient id="glow" cx=".5" cy=".42" r=".5">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".85"/>
          <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#bg)"/>
      <circle cx="${width / 2}" cy="${height * 0.44}" r="${Math.min(width, height) * 0.4}" fill="url(#glow)"/>
      <image href="data:image/png;base64,${logo}" x="${(width - logoSize) / 2}" y="${height / 2 - logoSize / 2 - fontSize * 0.7}" width="${logoSize}" height="${logoSize}"/>
      <text x="${width / 2}" y="${height / 2 + logoSize / 2 + fontSize * 0.6}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="${fontSize}" font-weight="700" fill="#a2738a">Cocogramm</text>
    </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function android() {
  if (!fs.existsSync(androidRes)) {
    console.log('Android-проект не найден, пропускаю иконки Android.');
    return;
  }

  for (const [density, legacy, adaptive] of ANDROID) {
    const dir = path.join(androidRes, `mipmap-${density}`);
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, 'ic_launcher.png'), await appIcon(legacy));
    await fsp.writeFile(path.join(dir, 'ic_launcher_round.png'), await circleIcon(legacy));
    await fsp.writeFile(path.join(dir, 'ic_launcher_foreground.png'), await adaptiveForeground(adaptive));
  }

  await fsp.writeFile(
    path.join(androidRes, 'values', 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#F66CA3</color>\n</resources>\n',
  );

  for (const [folder, width, height] of SPLASH) {
    const dir = path.join(androidRes, folder);
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, 'splash.png'), await splash(width, height));
  }

  console.log('Android: иконки и заставки обновлены.');
}

async function ios() {
  if (!fs.existsSync(iosAssets)) {
    console.log('iOS-проект не найден, пропускаю иконку iOS.');
    return;
  }
  const icon1024 = await appIcon(1024);
  await fsp.writeFile(path.join(iosAssets, 'AppIcon-512@2x.png'), icon1024);
  await fsp.writeFile(
    path.join(iosAssets, 'Contents.json'),
    JSON.stringify(
      {
        images: [
          {
            filename: 'AppIcon-512@2x.png',
            idiom: 'universal',
            platform: 'ios',
            size: '1024x1024',
          },
        ],
        info: { author: 'xcode', version: 1 },
      },
      null,
      2,
    ),
  );
  console.log('iOS: иконка 1024 обновлена.');
}

(async () => {
  await android();
  await ios();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

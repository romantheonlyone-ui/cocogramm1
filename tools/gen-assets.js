'use strict';

/**
 * Генерация PNG-иконок из web/assets/logo.svg и build/icon.ico.
 * Запуск: node tools/gen-assets.js
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const logoPath = path.join(root, 'web', 'assets', 'logo.svg');
const webAssets = path.join(root, 'web', 'assets');
const buildDir = path.join(root, 'build');
const desktopDir = path.join(root, 'desktop');

async function ensureDirs() {
  await fsp.mkdir(webAssets, { recursive: true });
  await fsp.mkdir(buildDir, { recursive: true });
  await fsp.mkdir(desktopDir, { recursive: true });
}

async function renderLogo(size, padding = 0) {
  const inner = Math.round(size - padding * 2);
  const logo = await sharp(logoPath)
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  if (!padding) return logo;
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 255, g: 79, b: 154, alpha: 1 },
    },
  })
    .composite([{ input: logo, top: padding, left: padding }])
    .png()
    .toBuffer();
}

function icoFromPngs(pngs) {
  const count = pngs.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  const entries = [];
  let offset = 6 + 16 * count;
  for (const { size, data } of pngs) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...pngs.map((item) => item.data)]);
}

async function generate() {
  await ensureDirs();

  const icon180 = await renderLogo(180);
  const icon192 = await renderLogo(192);
  const icon512 = await renderLogo(512);
  const maskable192 = await renderLogo(192, 26);
  const maskable512 = await renderLogo(512, 70);
  const favicon32 = await renderLogo(32);

  await fsp.writeFile(path.join(webAssets, 'icon-180.png'), icon180);
  await fsp.writeFile(path.join(webAssets, 'icon-192.png'), icon192);
  await fsp.writeFile(path.join(webAssets, 'icon-512.png'), icon512);
  await fsp.writeFile(path.join(webAssets, 'icon-maskable-192.png'), maskable192);
  await fsp.writeFile(path.join(webAssets, 'icon-maskable-512.png'), maskable512);
  await fsp.writeFile(path.join(webAssets, 'favicon-32.png'), favicon32);
  await fsp.writeFile(path.join(buildDir, 'icon.png'), icon512);
  await fsp.writeFile(path.join(desktopDir, 'tray.png'), await renderLogo(32));
  await fsp.writeFile(path.join(desktopDir, 'tray@2x.png'), await renderLogo(64));

  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const pngs = [];
  for (const size of icoSizes) {
    pngs.push({ size, data: await renderLogo(size) });
  }
  await fsp.writeFile(path.join(buildDir, 'icon.ico'), icoFromPngs(pngs));

  // OG-картинка для сайта.
  const ogSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff1f8"/>
          <stop offset=".55" stop-color="#ffd9ea"/>
          <stop offset="1" stop-color="#ffb6d6"/>
        </linearGradient>
        <radialGradient id="glow" cx=".5" cy=".5" r=".5">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".9"/>
          <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#bg)"/>
      <circle cx="1010" cy="100" r="280" fill="url(#glow)"/>
      <circle cx="130" cy="580" r="240" fill="#ffffff" opacity=".25"/>
      <image href="data:image/svg+xml;base64,${fs.readFileSync(logoPath).toString('base64')}" x="92" y="150" width="330" height="330"/>
      <text x="470" y="292" font-family="Segoe UI, Arial, sans-serif" font-size="96" font-weight="800" fill="#3c1b2c">Cocogramm</text>
      <text x="474" y="360" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="600" fill="#a2738a">тёплый розовый мессенджер с подарками</text>
      <rect x="474" y="410" width="420" height="64" rx="32" fill="#ff4f9a"/>
      <text x="514" y="452" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="700" fill="#ffffff">Ваш сервер. Ваши люди. Ваши подарки.</text>
      <text x="96" y="560" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="600" fill="#8c5b70">Windows · Android · iPhone · Web</text>
    </svg>`;
  await fsp.writeFile(path.join(webAssets, 'og-image.png'), await sharp(Buffer.from(ogSvg)).png().toBuffer());

  console.log('Готово: PNG-иконки, build/icon.ico, desktop/tray.png, web/assets/og-image.png');
}

generate().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

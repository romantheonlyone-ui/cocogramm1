'use strict';

/**
 * Общие помощники для иконок Cocogramm.
 *
 * Исходник — присланная розовая иконка с облаком-C. Края исходника
 * скруглены на чёрном фоне, поэтому для всех размеров берём центральный
 * квадрат: так чёрные уголки не попадают в готовые PNG.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const sourcePath = path.join(root, 'web', 'assets', 'icon-source.jpg');
const logoPath = path.join(root, 'web', 'assets', 'logo.png');
const PINK = { r: 255, g: 79, b: 154, alpha: 1 };

let sourceMeta = null;
let appBase = null;

async function meta() {
  if (!sourceMeta) sourceMeta = await sharp(sourcePath).metadata();
  return sourceMeta;
}

async function ensureLogo() {
  if (fs.existsSync(logoPath)) return logoPath;
  const info = await meta();
  const size = Math.round(info.width * 0.72);
  await fsp.mkdir(path.dirname(logoPath), { recursive: true });
  await sharp(sourcePath)
    .extract({
      left: Math.round((info.width - size) / 2),
      top: Math.round(info.height * 0.04),
      width: size,
      height: size,
    })
    .resize(512, 512)
    .png()
    .toFile(logoPath);
  return logoPath;
}

async function appBaseBuffer() {
  if (appBase) return appBase;
  const info = await meta();
  const inset = Math.round(info.width * 0.085);
  appBase = await sharp(sourcePath)
    .extract({
      left: inset,
      top: inset,
      width: info.width - inset * 2,
      height: info.height - inset * 2,
    })
    .png()
    .toBuffer();
  return appBase;
}

/** Квадратная иконка приложения без чёрных уголков. */
async function appIcon(size) {
  return sharp(await appBaseBuffer())
    .resize(size, size, { fit: 'cover' })
    .png()
    .toBuffer();
}

/**
 * Логотип с мягким краем. Нужен для maskable-иконок и adaptive foreground:
 * розовый квадрат логотипа не должен быть заметен на фоне.
 */
async function featheredLogo(size, ratio = 0.8) {
  const inner = Math.max(8, Math.round(size * ratio));
  const logo = await logoIcon(inner);
  const radius = Math.round(inner * 0.18);
  const blur = Math.max(1, Math.round(inner * 0.012));
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${inner}" height="${inner}">
      <defs>
        <filter id="soft" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="${blur}"/>
        </filter>
      </defs>
      <rect width="${inner}" height="${inner}" rx="${radius}" fill="#fff" filter="url(#soft)"/>
    </svg>`,
  );
  const faded = await sharp(logo).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: faded, top: Math.round((size - inner) / 2), left: Math.round((size - inner) / 2) }])
    .png()
    .toBuffer();
}

/** Иконка с безопасными полями для Android adaptive / maskable. */
async function maskableIcon(size, ratio = 0.8) {
  const background = { r: 246, g: 108, b: 163, alpha: 1 };
  const icon = await featheredLogo(size, ratio);
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: icon }])
    .png()
    .toBuffer();
}

/** Логотип-облако C без подписи — для интерфейса, трея и adaptive foreground. */
async function logoIcon(size) {
  await ensureLogo();
  return sharp(logoPath)
    .resize(size, size, { fit: 'cover' })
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

module.exports = {
  root,
  sourcePath,
  logoPath,
  PINK,
  meta,
  ensureLogo,
  appIcon,
  maskableIcon,
  featheredLogo,
  logoIcon,
  icoFromPngs,
};

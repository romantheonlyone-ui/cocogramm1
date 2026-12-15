'use strict';

/**
 * Меняет облачный адрес Cocogramm в нативных клиентах.
 *
 *   node tools/set-server.js https://cocogramm-pink-2026.onrender.com
 *
 * Обновляет web/js/config.js (его читает Electron и Android/iOS-обёртка)
 * и константу в ios-native/main.m. После этого пересоберите APK, IPA и EXE.
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function normalize(value) {
  let input = String(value || '').trim();
  if (!input) fail('Укажите адрес: node tools/set-server.js https://ваш-сервис.onrender.com');
  if (!/^https?:\/\//i.test(input)) input = `https://${input}`;
  let url;
  try {
    url = new URL(input);
  } catch (_) {
    fail(`Не похоже на адрес: ${value}`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) fail('Нужен http:// или https://');
  url.pathname = url.pathname.replace(/\/+$/, '');
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/$/, '');
}

function replaceOnce(file, pattern, replacement, label) {
  const full = path.join(root, file);
  const source = fs.readFileSync(full, 'utf8');
  if (!pattern.test(source)) fail(`Не нашёл ${label} в ${file}`);
  const next = source.replace(pattern, replacement);
  if (next === source) {
    console.log(`• ${file} уже указывает на этот адрес`);
    return;
  }
  fs.writeFileSync(full, next, 'utf8');
  console.log(`✓ ${file}`);
}

const server = normalize(process.argv[2]);

replaceOnce(
  'web/js/config.js',
  /window\.COCOGRAMM_SERVER\s*=\s*'[^']*';/,
  `window.COCOGRAMM_SERVER = '${server}';`,
  'COCOGRAMM_SERVER'
);

replaceOnce(
  'ios-native/main.m',
  /static NSString \*const CocogrammServerURL = @"[^"]*";/,
  `static NSString *const CocogrammServerURL = @"${server}/";`,
  'CocogrammServerURL'
);

console.log(`
Адрес: ${server}

Дальше пересоберите приложения:
  npm.cmd run build:apk
  npm.cmd run build:win
  npm.cmd run split:exe
  bash ios-native/build.sh   # или GitHub Actions → Build Cocogramm iOS native
`);

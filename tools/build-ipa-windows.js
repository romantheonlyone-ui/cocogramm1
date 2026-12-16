'use strict';

/**
 * Сборка неподписанной IPA на Windows — без Mac и Xcode.
 *
 * Нужны:
 *   • clang из LLVM (https://github.com/llvm/llvm-project/releases) — вместе с ld64.lld;
 *   • iOS SDK в build-tools/sdks/iPhoneOS16.5.sdk (например, из theos/sdks);
 *   • tar.exe — есть в Windows 10/11 из коробки.
 *
 * Запуск: node tools/build-ipa-windows.js
 * Результат: ios-native/build/Cocogramm-unsigned.ipa и копия в downloads/.
 *
 * На macOS проще ios-native/build.sh — там SDK находит xcrun.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const iosDir = path.join(root, 'ios-native');
const buildDir = path.join(iosDir, 'build');
const payloadDir = path.join(buildDir, 'Payload');
const appDir = path.join(payloadDir, 'Cocogramm.app');
const outIpa = path.join(buildDir, 'Cocogramm-unsigned.ipa');
const downloadsIpa = path.join(root, 'downloads', 'Cocogramm-unsigned.ipa');

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function log(message) {
  console.log(`→ ${message}`);
}

function exists(candidate) {
  return !!candidate && fs.existsSync(candidate);
}

function firstExisting(candidates) {
  return candidates.find(exists) || null;
}

function which(command) {
  const finder = process.platform === 'win32' ? 'where' : 'which';
  const result = spawnSync(finder, [command], { encoding: 'utf8' });
  if (result.status !== 0) return null;
  const first = (result.stdout || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  return first || null;
}

function run(command, args, options = {}) {
  log([command, ...args].join(' '));
  const result = spawnSync(command, args, {
    cwd: options.cwd || root,
    stdio: 'inherit',
    shell: false,
  });
  if (result.error) fail(`Не удалось запустить ${command}: ${result.error.message}`);
  if (result.status !== 0) fail(`${path.basename(command)} завершился с кодом ${result.status}`);
}

if (process.platform === 'darwin') {
  console.log('На macOS используйте ios-native/build.sh — он сам найдёт SDK через xcrun.');
}

const sdkCandidates = [
  process.env.IOS_SDK,
  path.join(root, 'build-tools', 'sdks', 'iPhoneOS16.5.sdk'),
  path.join(root, 'build-tools', 'sdks', 'iPhoneOS.sdk'),
  'E:\\dev\\tools\\WindowsIPABuilder\\sdks\\iPhoneOS16.5.sdk',
];

const sdksDir = path.join(root, 'build-tools', 'sdks');
if (fs.existsSync(sdksDir)) {
  for (const entry of fs.readdirSync(sdksDir)) {
    if (/^iPhoneOS.*\.sdk$/i.test(entry)) sdkCandidates.push(path.join(sdksDir, entry));
  }
}

// Git на Windows не всегда разворачивает симлинки внутри SDK, и тогда
// WebKit.framework остаётся пустой оболочкой. Такой SDK пропускаем.
function sdkLooksUsable(dir) {
  return (
    exists(path.join(dir, 'System', 'Library', 'Frameworks', 'WebKit.framework', 'Headers', 'WebKit.h')) &&
    exists(path.join(dir, 'usr', 'include'))
  );
}

const sdk = process.env.IOS_SDK
  ? (exists(process.env.IOS_SDK) ? process.env.IOS_SDK : null)
  : sdkCandidates.find((candidate) => exists(candidate) && sdkLooksUsable(candidate));
if (!sdk) {
  fail(
    'Рабочий iOS SDK не найден. Положите iPhoneOS16.5.sdk в build-tools/sdks (симлинки должны быть развёрнуты) или задайте IOS_SDK=<путь к .sdk>.'
  );
}
if (!sdkLooksUsable(sdk)) {
  fail(`В ${sdk} нет заголовков WebKit — SDK повреждён или симлинки не развёрнуты.`);
}

const clang =
  (process.env.CLANG && exists(process.env.CLANG) ? process.env.CLANG : null) ||
  which('clang') ||
  firstExisting([
    'E:\\dev\\tools\\llvm\\bin\\clang.exe',
    'C:\\Program Files\\LLVM\\bin\\clang.exe',
    'C:\\Program Files (x86)\\LLVM\\bin\\clang.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'LLVM', 'bin', 'clang.exe'),
  ]);
if (!clang) {
  fail('clang не найден. Установите LLVM и добавьте bin в PATH (или задайте CLANG=<путь к clang>).');
}

const lld = firstExisting([
  path.join(path.dirname(clang), process.platform === 'win32' ? 'ld64.lld.exe' : 'ld64.lld'),
  which(process.platform === 'win32' ? 'ld64.lld.exe' : 'ld64.lld'),
]);
if (!lld) {
  fail('ld64.lld не найден рядом с clang. Установите полный LLVM (в нём есть lld).');
}

const tar = process.platform === 'win32' ? which('tar.exe') || which('tar') : which('tar');
if (!tar) {
  fail('tar не найден. На Windows он входит в состав системы (C:\\Windows\\System32\\tar.exe).');
}

const mainSource = path.join(iosDir, 'main.m');
const plist = path.join(iosDir, 'Info.plist');
const iconsDir = path.join(iosDir, 'icons');
for (const required of [mainSource, plist, iconsDir]) {
  if (!fs.existsSync(required)) fail(`Не найдено: ${required}`);
}

log(`SDK:   ${sdk}`);
log(`clang: ${clang}`);
log(`lld:   ${lld}`);

fs.rmSync(buildDir, { recursive: true, force: true });
fs.mkdirSync(appDir, { recursive: true });

const cflags = [
  '-target', 'arm64-apple-ios16.0',
  '-isysroot', sdk,
  '-fobjc-arc',
  '-O2',
  '-Wall',
  '-Wextra',
  '-Wno-unused-parameter',
];
if (process.platform !== 'darwin') cflags.push('-fuse-ld=lld');

const frameworks = [
  '-framework', 'UIKit',
  '-framework', 'WebKit',
  '-framework', 'Foundation',
  '-framework', 'CoreGraphics',
  '-framework', 'QuartzCore',
];

run(clang, [...cflags, ...frameworks, '-o', path.join(appDir, 'Cocogramm'), mainSource]);

fs.copyFileSync(plist, path.join(appDir, 'Info.plist'));
for (const icon of fs.readdirSync(iconsDir)) {
  if (/\.png$/i.test(icon)) fs.copyFileSync(path.join(iconsDir, icon), path.join(appDir, icon));
}
log('Скопированы Info.plist и иконки');

// tar -a определяет формат по расширению, а .ipa он не знает, поэтому
// сначала собираем .zip и только потом переименовываем в .ipa.
const tempZip = path.join(buildDir, 'Cocogramm-unsigned.zip');
run(tar, ['-a', '-c', '-f', tempZip, 'Payload'], { cwd: buildDir });

const check = spawnSync(tar, ['-t', '-f', tempZip], { encoding: 'utf8' });
if (check.status !== 0 || !/Payload\/Cocogramm\.app\/Cocogramm/.test(check.stdout || '')) {
  fail('Архив IPA получился нечитаемым — проверьте tar.exe.');
}

fs.renameSync(tempZip, outIpa);
fs.mkdirSync(path.dirname(downloadsIpa), { recursive: true });
fs.copyFileSync(outIpa, downloadsIpa);

const size = fs.statSync(outIpa).size;
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(outIpa)).digest('hex').toUpperCase();
console.log('');
console.log(`✓ Готово: ${outIpa}`);
console.log(`  Скопировано в ${downloadsIpa}`);
console.log(`  Размер: ${(size / 1024 / 1024).toFixed(2)} МБ (${size} байт)`);
console.log(`  SHA-256: ${sha256}`);
console.log('');
console.log('  IPA не подписан. Установка на iPhone — через Sideloadly или AltStore.');

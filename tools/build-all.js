'use strict';

/**
 * Полная сборка Cocogramm: EXE + APK + IPA (если уже собран) + архив iOS-исходников.
 * Запуск: node tools/build-all.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const downloadsDir = path.join(distDir, 'downloads');
const winDir = path.join(distDir, 'win');
const downloadsRoot = path.join(root, 'downloads');

function run(script) {
  console.log(`\n=== ${script} ===`);
  const result = spawnSync(process.execPath, [path.join(root, 'tools', script)], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    console.error(`\n✗ ${script} завершился с ошибкой (${result.status})`);
    process.exit(1);
  }
}

function copyIfExists(from, to) {
  if (!fs.existsSync(from)) return false;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  console.log(`✓ ${path.relative(root, to)}`);
  return true;
}

function main() {
  fs.mkdirSync(distDir, { recursive: true });
  fs.mkdirSync(downloadsDir, { recursive: true });
  fs.mkdirSync(downloadsRoot, { recursive: true });

  run('build-apk.js');

  console.log('\n=== Windows EXE ===');
  const winBuild = spawnSync('npm.cmd', ['run', 'build:win'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (winBuild.status !== 0) {
    console.error('\n✗ Не удалось собрать EXE');
    process.exit(1);
  }

  const portable = path.join(winDir, 'Cocogramm.exe');
  copyIfExists(portable, path.join(distDir, 'Cocogramm.exe'));
  copyIfExists(portable, path.join(downloadsDir, 'Cocogramm.exe'));

  // EXE больше 100 МБ: GitHub не примет одним файлом. Режем на части,
  // сервер склеит их при скачивании /downloads/Cocogramm.exe.
  run('split-exe.js');

  const ipaCandidates = [
    path.join(root, 'ios-native', 'build', 'Cocogramm-unsigned.ipa'),
    path.join(distDir, 'Cocogramm-unsigned.ipa'),
  ];
  const ipa = ipaCandidates.find((file) => fs.existsSync(file));
  if (ipa) {
    copyIfExists(ipa, path.join(distDir, 'Cocogramm-unsigned.ipa'));
    copyIfExists(ipa, path.join(downloadsDir, 'Cocogramm-unsigned.ipa'));
  } else {
    console.warn('\n⚠ IPA не найден. Соберите его: bash ios-native/build.sh (Linux/Docker с iOS SDK).');
  }

  for (const name of ['Cocogramm.apk', 'Cocogramm-unsigned.ipa']) {
    copyIfExists(path.join(distDir, name), path.join(downloadsDir, name));
    copyIfExists(path.join(distDir, name), path.join(downloadsRoot, name));
  }

  // Копия iOS-проекта и native-обёртки для сборки/подписи на macOS.
  const zipName = path.join(distDir, 'Cocogramm-iOS-source.zip');
  if (fs.existsSync(zipName)) fs.rmSync(zipName, { force: true });
  const zip = spawnSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${path.join(root, 'ios-native')}','${path.join(root, 'ios')}','${path.join(root, 'web')}','${path.join(root, '.github')}','${path.join(root, 'capacitor.config.json')}','${path.join(root, 'package.json')}','${path.join(root, 'package-lock.json')}','${path.join(root, 'README.md')}' -DestinationPath '${zipName}'`,
  ], { stdio: 'inherit' });
  if (zip.status === 0) console.log(`✓ ${path.relative(root, zipName)}`);

  console.log('\n✓ Всё готово. Файлы в dist и dist/downloads.\n');
}

main();

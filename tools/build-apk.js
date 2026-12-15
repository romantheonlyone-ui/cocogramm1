'use strict';

/**
 * Сборка Android release APK.
 * Требования: JDK 17+, Android SDK с platform 37, ключ android/cocogramm.keystore.
 * Запуск: node tools/build-apk.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const androidDir = path.join(root, 'android');
const distDir = path.join(root, 'dist');
const downloadsDir = path.join(distDir, 'downloads');
const publicDownloads = path.join(root, 'downloads');

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function run(command, args, options = {}) {
  console.log(`\n→ ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: options.cwd || root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...options.env },
  });
  if (result.status !== 0) {
    fail(`Команда завершилась с кодом ${result.status}`);
  }
}

// Android Studio приносит JDK 21. Если в системе JAVA_HOME указывает на
// старую JDK 11, Gradle 9 откажется собирать проект, поэтому JBR в приоритете.
const studioJbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
const javaHome = fs.existsSync(studioJbr) ? studioJbr : process.env.JAVA_HOME || '';

if (!javaHome) {
  fail('Не найден JAVA_HOME. Установите JDK 21 и задайте JAVA_HOME.');
}

const sdkRoot =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');

if (!fs.existsSync(path.join(sdkRoot, 'platforms', 'android-37.0'))) {
  console.warn(`\n⚠ В ${sdkRoot} нет platforms;android-37.0 — сборка может упасть.`);
  console.warn('  Установите: android.exe sdk install platforms;android-37.0 build-tools;37.0.0\n');
}

const localProperties = path.join(androidDir, 'local.properties');
if (!fs.existsSync(localProperties)) {
  const escaped = sdkRoot.replace(/\\/g, '\\\\');
  fs.writeFileSync(localProperties, `sdk.dir=${escaped}\n`, 'utf8');
  console.log(`→ Создан android/local.properties (${sdkRoot})`);
}

run('npx.cmd', ['cap', 'copy', 'android'], { env: { JAVA_HOME: javaHome } });
run('gradlew.bat', ['assembleRelease', '--no-daemon'], {
  cwd: androidDir,
  env: {
    JAVA_HOME: javaHome,
    ANDROID_HOME: sdkRoot,
    ANDROID_SDK_ROOT: sdkRoot,
  },
});

const apk = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!fs.existsSync(apk)) fail(`APK не найден: ${apk}`);

fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(downloadsDir, { recursive: true });
fs.mkdirSync(publicDownloads, { recursive: true });
const target = path.join(distDir, 'Cocogramm.apk');
fs.copyFileSync(apk, target);
fs.copyFileSync(apk, path.join(downloadsDir, 'Cocogramm.apk'));
fs.copyFileSync(apk, path.join(publicDownloads, 'Cocogramm.apk'));

const size = (fs.statSync(target).size / 1024 / 1024).toFixed(1);
console.log(`\n✓ APK готов: ${target} (${size} МБ)\n`);

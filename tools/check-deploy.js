'use strict';

/**
 * Проверка готовности Cocogramm к облаку.
 *
 *   node tools/check-deploy.js
 *   node tools/check-deploy.js https://cocogramm-pink-2026.onrender.com
 *
 * Без аргумента проверяет файлы проекта и переменные окружения.
 * С адресом — ещё и живой сервер: health, storage, почту и скачивания.
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const problems = [];
const notes = [];

function ok(text) {
  console.log(`  ✓ ${text}`);
}

function warn(text) {
  notes.push(text);
  console.log(`  ! ${text}`);
}

function fail(text) {
  problems.push(text);
  console.log(`  ✗ ${text}`);
}

function exists(relative) {
  return fs.existsSync(path.join(root, relative));
}

function checkFiles() {
  console.log('\nФайлы проекта');

  for (const file of ['server/index.js', 'server/store.js', 'server/mailer.js', 'web/index.html', 'web/js/app.js', 'web/js/config.js', 'web/site/index.html', 'render.yaml', 'Dockerfile']) {
    if (exists(file)) ok(file);
    else fail(`нет ${file}`);
  }

  const downloads = ['Cocogramm.apk', 'Cocogramm-unsigned.ipa'];
  for (const name of downloads) {
    const file = path.join(root, 'downloads', name);
    if (!fs.existsSync(file)) {
      warn(`downloads/${name} пока нет — кнопка на сайте будет неактивна`);
      continue;
    }
    const size = fs.statSync(file).size;
    if (size > 95 * 1024 * 1024) fail(`${name}: ${(size / 1024 / 1024).toFixed(1)} МБ — GitHub не примет файл больше 100 МБ`);
    else ok(`${name} · ${(size / 1024 / 1024).toFixed(1)} МБ`);
  }

  const exe = path.join(root, 'downloads', 'Cocogramm.exe');
  const exeMetaFile = path.join(root, 'downloads', 'Cocogramm.exe.json');
  if (fs.existsSync(exe)) {
    const size = fs.statSync(exe).size;
    if (size > 95 * 1024 * 1024) {
      warn(`Cocogramm.exe · ${(size / 1024 / 1024).toFixed(1)} МБ — положите его в GitHub Releases, а не в репозиторий`);
    } else {
      ok(`Cocogramm.exe · ${(size / 1024 / 1024).toFixed(1)} МБ`);
    }
  } else if (fs.existsSync(exeMetaFile)) {
    try {
      const meta = JSON.parse(fs.readFileSync(exeMetaFile, 'utf8'));
      const missing = (meta.parts || []).filter((part) => !fs.existsSync(path.join(root, 'downloads', part.name)));
      if (missing.length) fail(`Cocogramm.exe: нет частей ${missing.map((part) => part.name).join(', ')}`);
      else ok(`Cocogramm.exe · ${(meta.size / 1024 / 1024).toFixed(1)} МБ · частей: ${meta.parts.length} (склеится на сервере)`);
    } catch (error) {
      fail(`Cocogramm.exe.json повреждён: ${error.message}`);
    }
  } else {
    warn('downloads/Cocogramm.exe нет — Windows-клиент нужно собрать и разрезать: npm run split:exe');
  }

  const configFile = path.join(root, 'web', 'js', 'config.js');
  if (fs.existsSync(configFile)) {
    const config = fs.readFileSync(configFile, 'utf8');
    const match = config.match(/COCOGRAMM_SERVER\s*=\s*'([^']+)'/);
    if (!match) fail('в web/js/config.js не задан COCOGRAMM_SERVER');
    else if (/localhost|127\.0\.0\.1|192\.168\./.test(match[1])) fail(`COCOGRAMM_SERVER всё ещё локальный: ${match[1]}`);
    else ok(`COCOGRAMM_SERVER = ${match[1]}`);
  }
}

function checkEnv() {
  console.log('\nПеременные окружения');
  const databaseUrl = process.env.DATABASE_URL || '';
  if (!databaseUrl) warn('DATABASE_URL не задан — сервер будет хранить данные в JSON (только для локальной проверки)');
  else if (/neon\.tech|sslmode=require/.test(databaseUrl)) ok('DATABASE_URL похож на Neon');
  else ok('DATABASE_URL задан');

  if (process.env.BREVO_API_KEY) ok('BREVO_API_KEY задан');
  else warn('BREVO_API_KEY не задан — письма с кодами не будут отправляться');

  if (process.env.MAIL_FROM) ok(`MAIL_FROM = ${process.env.MAIL_FROM}`);
  else warn('MAIL_FROM не задан — Brevo не сможет отправить письмо');

  if (process.env.PUBLIC_URL) ok(`PUBLIC_URL = ${process.env.PUBLIC_URL}`);
  else warn('PUBLIC_URL не задан — на Render подставится RENDER_EXTERNAL_URL автоматически');
}

async function checkLive(baseUrl) {
  const base = String(baseUrl).replace(/\/+$/, '');
  console.log(`\nЖивой сервер ${base}`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const health = await fetch(`${base}/api/health`, { signal: controller.signal, cache: 'no-store' });
    if (!health.ok) fail(`/api/health ответил ${health.status}`);
    else {
      const data = await health.json().catch(() => ({}));
      ok(`/api/health · Cocogramm ${data.version || '?'} · storage: ${data.storage || '?'} · email: ${data.email ? 'да' : 'нет'}`);
      if (data.storage !== 'postgres') warn('сервер не подключён к Postgres');
      if (!data.email) warn('Brevo не настроен — реальные письма не уходят');
    }

    const info = await fetch(`${base}/api/serverinfo`, { signal: controller.signal, cache: 'no-store' });
    if (!info.ok) fail(`/api/serverinfo ответил ${info.status}`);
    else {
      const data = await info.json().catch(() => ({}));
      ok(`/api/serverinfo · людей: ${data.users ?? '?'} · онлайн: ${data.online ?? '?'}`);
    }

    const landing = await fetch(`${base}/site/`, { signal: controller.signal, cache: 'no-store' });
    if (!landing.ok) fail(`/site/ ответил ${landing.status}`);
    else if (!/Cocogramm/.test(await landing.text())) fail('на /site/ нет Cocogramm');
    else ok('/site/ открывается');

    const app = await fetch(`${base}/`, { signal: controller.signal, cache: 'no-store' });
    if (!app.ok) fail(`/ ответил ${app.status}`);
    else if (!/Cocogramm/.test(await app.text())) fail('на / нет Cocogramm');
    else ok('мессенджер / открывается');

    const downloads = await fetch(`${base}/downloads`, { signal: controller.signal, cache: 'no-store' });
    if (!downloads.ok) fail(`/downloads ответил ${downloads.status}`);
    else {
      const data = await downloads.json().catch(() => ({ files: [] }));
      const files = Array.isArray(data.files) ? data.files : [];
      if (!files.length) warn('на сервере нет файлов для скачивания');
      else ok(`/downloads · ${files.join(', ')}`);
    }
  } catch (error) {
    fail(error.name === 'AbortError' ? 'сервер не ответил за 45 секунд (бесплатный Render мог заснуть — повторите)' : error.message);
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const target = process.argv[2] || process.env.PUBLIC_URL || '';
  console.log('\nCocogramm · проверка деплоя');
  checkFiles();
  checkEnv();
  if (target) await checkLive(target);
  else warn('адрес не указан: live-проверка пропущена');

  console.log('');
  if (problems.length) {
    console.log(`Проблемы: ${problems.length}. Исправьте их перед деплоем.`);
    process.exitCode = 1;
  } else if (notes.length) {
    console.log(`Готово, но есть замечания: ${notes.length}.`);
  } else {
    console.log('Всё готово.');
  }
  console.log('');
}

main().catch((error) => {
  console.error('✗', error.message);
  process.exit(1);
});

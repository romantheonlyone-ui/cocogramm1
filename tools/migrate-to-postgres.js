'use strict';

/**
 * Перенос локальных данных Cocogramm (JSON + media) в Neon/Postgres.
 *
 * Пример:
 *   node tools/migrate-to-postgres.js --from "%APPDATA%\Cocogramm\data"
 *   node tools/migrate-to-postgres.js --database-url "postgresql://..." --force
 *
 * По умолчанию берётся DATABASE_URL из окружения, а данные — из
 * %APPDATA%\Cocogramm\data (Windows) или COCOGRAMM_DATA.
 *
 * Без --force скрипт откажется перезаписывать облако, где уже есть аккаунты.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { PostgresStore, normalizeDb } = require('../server/store');

function parseArgs(argv) {
  const args = { force: false, media: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--force') args.force = true;
    else if (arg === '--skip-media') args.media = false;
    else if (arg === '--from') args.from = argv[++i];
    else if (arg === '--database-url') args.databaseUrl = argv[++i];
    else if (arg === '--help' || arg === '-h') args.help = true;
  }
  return args;
}

function defaultSource() {
  if (process.env.COCOGRAMM_DATA) return process.env.COCOGRAMM_DATA;
  if (process.platform === 'win32') return path.join(process.env.APPDATA || os.homedir(), 'Cocogramm', 'data');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Cocogramm', 'data');
  return path.join(os.homedir(), '.config', 'Cocogramm', 'data');
}

function normalizeSource(dir) {
  const raw = String(dir || '').trim();
  if (!raw) return defaultSource();
  return path.resolve(raw.replace(/^"|"$/g, ''));
}

function mimeFor(file) {
  const ext = path.extname(file).toLowerCase();
  return {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.pdf': 'application/pdf',
  }[ext] || 'application/octet-stream';
}

function printHelp() {
  console.log(`
Перенос данных Cocogramm в Postgres

  node tools/migrate-to-postgres.js [параметры]

Параметры:
  --from <папка>          папка с db.json и media (по умолчанию ${defaultSource()})
  --database-url <url>    строка подключения (по умолчанию DATABASE_URL)
  --force                 перезаписать облако, даже если там уже есть аккаунты
  --skip-media            перенести только базу, без файлов
  -h, --help              эта справка
`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const sourceDir = normalizeSource(args.from);
  const databaseUrl = args.databaseUrl || process.env.DATABASE_URL || '';
  if (!databaseUrl) {
    console.error('✗ Нет DATABASE_URL. Укажите --database-url или переменную окружения.');
    process.exit(1);
  }

  const dbFile = path.join(sourceDir, 'db.json');
  if (!fs.existsSync(dbFile)) {
    console.error(`✗ Не найден ${dbFile}`);
    console.error('  Укажите папку с db.json через --from.');
    process.exit(1);
  }

  let source;
  try {
    source = normalizeDb(JSON.parse(fs.readFileSync(dbFile, 'utf8')));
  } catch (error) {
    console.error(`✗ Не удалось прочитать ${dbFile}: ${error.message}`);
    process.exit(1);
  }

  const mediaDir = path.join(sourceDir, 'media');
  const mediaFiles = args.media && fs.existsSync(mediaDir)
    ? fs.readdirSync(mediaDir).filter((name) => /^[A-Za-z0-9._-]+$/.test(name) && fs.statSync(path.join(mediaDir, name)).isFile())
    : [];

  console.log('');
  console.log('  Cocogramm → Postgres');
  console.log(`  Источник: ${sourceDir}`);
  console.log(`  Аккаунтов: ${source.users.length}, сообщений: ${source.messages.length}, файлов: ${mediaFiles.length}`);
  console.log('');

  const store = await PostgresStore.open(databaseUrl);
  try {
    const existing = store.db;
    if (!args.force && (existing.users.length || existing.messages.length)) {
      console.error(`✗ В облаке уже есть данные: ${existing.users.length} аккаунтов, ${existing.messages.length} сообщений.`);
      console.error('  Чтобы перезаписать, добавьте --force.');
      process.exitCode = 1;
      return;
    }

    store.db = source;
    await store.flush();
    console.log(`✓ База перенесена: ${source.users.length} аккаунтов, ${source.chats.length} чатов, ${source.messages.length} сообщений.`);

    if (mediaFiles.length) {
      let copied = 0;
      let bytes = 0;
      for (const name of mediaFiles) {
        const file = path.join(mediaDir, name);
        const buffer = fs.readFileSync(file);
        const result = await store.pool.query(
          `INSERT INTO cocogramm_media (name, mime, size, data)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (name) DO NOTHING`,
          [name, mimeFor(name), buffer.length, buffer],
        );
        if (result.rowCount) {
          copied += 1;
          bytes += buffer.length;
        }
      }
      console.log(`✓ Файлы: ${copied} из ${mediaFiles.length} (${(bytes / 1024 / 1024).toFixed(1)} МБ).`);
      if (copied < mediaFiles.length) console.log('  Уже существующие файлы не перезаписывались.');
    }

    const count = await store.pool.query('SELECT COUNT(*)::int AS n FROM cocogramm_state');
    console.log(`✓ Облако готово. Записей состояния: ${count.rows[0].n}.`);
  } finally {
    await store.close();
  }

  console.log('');
  console.log('  Теперь откройте сайт, войдите старым паролем и добавьте почту в настройках.');
  console.log('');
}

main().catch((error) => {
  console.error('✗ Ошибка миграции:', error.message);
  process.exit(1);
});

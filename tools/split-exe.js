'use strict';

/**
 * Готовит Windows EXE для GitHub и Render.
 *
 * GitHub не принимает файлы больше 100 МБ, поэтому EXE режется на части,
 * а сервер Cocogramm склеивает их на лету по адресу /downloads/Cocogramm.exe.
 *
 * Запуск:
 *   node tools/split-exe.js
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'dist', 'Cocogramm.exe');
const targetDir = path.join(root, 'downloads');
const name = 'Cocogramm.exe';
const CHUNK = 45 * 1024 * 1024;

function main() {
  if (!fs.existsSync(source)) {
    console.error(`✗ Не найден ${source}. Сначала соберите EXE: npm.cmd run build:win`);
    process.exit(1);
  }
  fs.mkdirSync(targetDir, { recursive: true });

  for (const file of fs.readdirSync(targetDir)) {
    if (file.startsWith(`${name}.part`) || file === `${name}.json`) {
      fs.unlinkSync(path.join(targetDir, file));
    }
  }

  const buffer = fs.readFileSync(source);
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const parts = [];
  let offset = 0;
  let index = 1;

  while (offset < buffer.length) {
    const chunk = buffer.subarray(offset, Math.min(offset + CHUNK, buffer.length));
    const partName = `${name}.part${index}`;
    fs.writeFileSync(path.join(targetDir, partName), chunk);
    parts.push({ name: partName, size: chunk.length });
    console.log(`✓ ${partName} · ${(chunk.length / 1024 / 1024).toFixed(1)} МБ`);
    offset += chunk.length;
    index += 1;
  }

  const meta = {
    name,
    size: buffer.length,
    sha256: hash,
    chunkSize: CHUNK,
    parts,
    createdAt: new Date().toISOString(),
    note: 'Сервер Cocogramm склеивает части при скачивании /downloads/Cocogramm.exe',
  };
  fs.writeFileSync(path.join(targetDir, `${name}.json`), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

  console.log('');
  console.log(`✓ ${name}: ${(buffer.length / 1024 / 1024).toFixed(1)} МБ, частей: ${parts.length}`);
  console.log(`  SHA-256: ${hash}`);
  console.log(`  Ссылка: /downloads/${name}`);
  console.log('');
}

main();

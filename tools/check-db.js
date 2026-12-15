#!/usr/bin/env node
'use strict';

// Проверка подключения к Postgres (Neon) и наличия таблиц Cocogramm.
// Запуск: node --env-file=.env tools/check-db.js

const { Pool } = require('pg');

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL не задан. Добавьте его в .env или окружение.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const info = await pool.query(
      'select current_database() as db, current_user as usr, version() as v'
    );
    const row = info.rows[0];
    console.log(`Подключение: OK`);
    console.log(`База: ${row.db}`);
    console.log(`Пользователь: ${row.usr}`);
    console.log(`Версия: ${String(row.v).split(',')[0]}`);

    const tables = await pool.query(
      "select table_name from information_schema.tables where table_schema = 'public' order by 1"
    );
    const names = tables.rows.map((r) => r.table_name);
    console.log(`Таблицы: ${names.length ? names.join(', ') : '(пока нет)'}`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`Ошибка: ${err.message}`);
  process.exit(1);
});

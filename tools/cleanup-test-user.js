#!/usr/bin/env node
'use strict';

// Просмотр и удаление тестового пользователя из состояния Cocogramm в Postgres.
// Запуск: node --env-file=.env tools/cleanup-test-user.js [username] [--delete]

const { Pool } = require('pg');

async function main() {
  const username = process.argv.find((arg) => !arg.startsWith('--') && arg !== process.argv[0] && arg !== process.argv[1]);
  const remove = process.argv.includes('--delete');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const result = await pool.query('SELECT data FROM cocogramm_state WHERE id = 1');
    if (!result.rows.length) {
      console.log('Состояние не найдено.');
      return;
    }
    const data = result.rows[0].data;
    console.log(`Ключи состояния: ${Object.keys(data).join(', ')}`);
    console.log(`Пользователей: ${(data.users || []).length}`);
    for (const user of data.users || []) {
      console.log(`  @${user.username} / ${user.email || '(без почты)'} / admin=${!!user.isAdmin} / id=${user.id}`);
    }
    console.log(`Сессий: ${Object.keys(data.sessions || {}).length}`);
    console.log(`Челленджей: ${(data.challenges || []).length}`);

    if (!username || !remove) {
      if (username) console.log('Для удаления добавьте --delete');
      return;
    }

    const user = (data.users || []).find((item) => item.username === username);
    if (!user) {
      console.log(`Пользователь @${username} не найден.`);
      return;
    }

    data.users = (data.users || []).filter((item) => item.id !== user.id);
    for (const [token, session] of Object.entries(data.sessions || {})) {
      if (session && session.userId === user.id) delete data.sessions[token];
    }
    data.challenges = (data.challenges || []).filter(
      (challenge) =>
        challenge.userId !== user.id &&
        !(challenge.pendingUser && challenge.pendingUser.email === user.email),
    );

    await pool.query('UPDATE cocogramm_state SET data = $1::jsonb WHERE id = 1', [JSON.stringify(data)]);
    console.log(`Удалён @${username}. Осталось пользователей: ${data.users.length}`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(`Ошибка: ${error.message}`);
  process.exit(1);
});

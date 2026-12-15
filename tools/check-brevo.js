#!/usr/bin/env node
'use strict';

// Проверка Brevo: аккаунт, отправители и готовность к отправке писем.
// Запуск: node --env-file=.env tools/check-brevo.js

const API = 'https://api.brevo.com/v3';

async function api(path) {
  const response = await fetch(`${API}${path}`, {
    headers: {
      'api-key': process.env.BREVO_API_KEY || '',
      accept: 'application/json',
    },
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: response.ok, status: response.status, data };
}

async function main() {
  const key = String(process.env.BREVO_API_KEY || '').trim();
  if (!key) {
    console.error('BREVO_API_KEY не задан.');
    process.exit(1);
  }
  console.log(`Ключ: ${key.slice(0, 8)}… (${key.length} символов)`);

  const account = await api('/account');
  if (!account.ok) {
    console.error(`Аккаунт: ошибка ${account.status}: ${JSON.stringify(account.data).slice(0, 300)}`);
    process.exit(1);
  }
  console.log(`Аккаунт: ${account.data.email || '(без email)'} / ${account.data.companyName || '(без компании)'}`);

  const senders = await api('/senders');
  if (!senders.ok) {
    console.error(`Отправители: ошибка ${senders.status}: ${JSON.stringify(senders.data).slice(0, 300)}`);
    process.exit(1);
  }
  const list = Array.isArray(senders.data.senders) ? senders.data.senders : [];
  console.log(`Отправителей: ${list.length}`);
  for (const sender of list) {
    console.log(`  - ${sender.email} (${sender.name || 'без имени'}), active=${sender.active}`);
  }

  const from = String(process.env.MAIL_FROM || '').trim().toLowerCase();
  const found = list.find((sender) => String(sender.email || '').toLowerCase() === from);
  if (!from) {
    console.warn('MAIL_FROM не задан.');
  } else if (!found) {
    console.warn(`MAIL_FROM ${from} не найден среди отправителей.`);
  } else if (found.active === false) {
    console.warn(`Отправитель ${from} ещё не подтверждён (active=false).`);
  } else {
    console.log(`Отправитель ${from} готов к отправке.`);
  }
}

main().catch((error) => {
  console.error(`Ошибка: ${error.message}`);
  process.exit(1);
});

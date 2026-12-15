#!/usr/bin/env node
'use strict';

// Проверка, что облачный сервер видит перенесённые аккаунты, чаты и подарки.
// Использует старую локальную сессию (только для диагностики, токен не печатается).
// Запуск: node tools/check-migrated.js [https://cocogramm-pink-2026.onrender.com]

const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const BASE = (process.argv[2] || process.env.COCOGRAMM_URL || 'https://cocogramm-pink-2026.onrender.com').replace(/\/+$/, '');
const WS_URL = BASE.replace(/^http/, 'ws') + '/ws';
const dataDir = process.env.COCOGRAMM_DATA || path.join(process.env.APPDATA || '', 'Cocogramm', 'data');
const dbFile = path.join(dataDir, 'db.json');

function main() {
  if (!fs.existsSync(dbFile)) throw new Error(`Не найден ${dbFile}`);
  const local = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const sessions = Object.entries(local.sessions || {});
  if (!sessions.length) throw new Error('В локальной базе нет сессий');
  const [token] = sessions[0];

  const socket = new WebSocket(WS_URL);
  const timer = setTimeout(() => {
    console.error('Таймаут ожидания ответа сервера');
    process.exit(1);
  }, 30000);

  socket.on('open', () => {
    socket.send(JSON.stringify({ type: 'auth', token }));
  });

  socket.on('message', (raw) => {
    let message = null;
    try {
      message = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (message.type === 'auth:error') {
      console.error(`Сессия: ${message.message}`);
      clearTimeout(timer);
      socket.close();
      process.exit(1);
    }
    if (message.type === 'ready') {
      console.log(`Сессия: OK, @${message.me.username}`);
      console.log(`Пользователей: ${message.users.length}`);
      console.log(`Чатов: ${message.chats.length}`);
      console.log(`Подарков: ${message.gifts.length}`);
      console.log(`Хранилище: ${message.server.storage}, почта: ${message.server.email}`);
      clearTimeout(timer);
      socket.close();
      process.exit(0);
    }
  });

  socket.on('error', (error) => {
    console.error(`WebSocket: ${error.message}`);
    clearTimeout(timer);
    process.exit(1);
  });
}

try {
  main();
} catch (error) {
  console.error(`Ошибка: ${error.message}`);
  process.exit(1);
}

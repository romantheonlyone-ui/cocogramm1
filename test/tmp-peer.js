'use strict';
const WebSocket = require('ws');

const ws = new WebSocket('ws://127.0.0.1:8787/ws');
const waiters = new Map();

function waitFor(type, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiters.delete(type);
      reject(new Error(`timeout waiting for ${type}`));
    }, timeout);
    waiters.set(type, (msg) => {
      clearTimeout(timer);
      waiters.delete(type);
      resolve(msg);
    });
  });
}

ws.on('message', (raw) => {
  const msg = JSON.parse(raw.toString());
  const waiter = waiters.get(msg.type);
  if (waiter) waiter(msg);
  if (msg.type === 'error') console.error('server error:', msg.message);
});

ws.on('open', async () => {
  try {
    ws.send(JSON.stringify({ type: 'register', username: 'anya', password: 'cocogramm123', name: 'Аня' }));
    let ready;
    try {
      await waitFor('auth:ok');
      ready = await waitFor('ready');
    } catch (_) {
      ws.send(JSON.stringify({ type: 'login', username: 'anya', password: 'cocogramm123' }));
      await waitFor('auth:ok');
      ready = await waitFor('ready');
    }
    const kira = ready.users.find((u) => u.username === 'kira');
    if (!kira) throw new Error('kira not found');
    ws.send(JSON.stringify({ type: 'chat:dm', userId: kira.id }));
    const opened = await waitFor('chat:opened');
    const chatId = opened.chat.id;
    ws.send(JSON.stringify({ type: 'message:send', chatId, text: 'Привет, Кира! Как твои дела? 🌸', attachments: [] }));
    await new Promise((r) => setTimeout(r, 250));
    ws.send(JSON.stringify({ type: 'message:send', chatId, text: 'Я тут совсем недавно, но уже влюблена в эти розовые подарки 🥰', attachments: [] }));
    await new Promise((r) => setTimeout(r, 250));
    ws.send(JSON.stringify({ type: 'gift:send', chatId, giftId: 'heart', text: 'Это тебе! 💕' }));
    await new Promise((r) => setTimeout(r, 500));
    console.log(JSON.stringify({ ok: true, chatId, kira: kira.id, token: ready.me.id }, null, 2));
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
});

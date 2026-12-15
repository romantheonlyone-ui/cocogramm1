#!/usr/bin/env node
'use strict';

// Проверка живого Cocogramm: регистрация, вход с известного устройства,
// вход с нового устройства и письма с кодами через Brevo.
// Запуск: node tools/test-hosted.js [https://cocogramm-pink-2026.onrender.com]

const WebSocket = require('ws');

const BASE = (process.argv[2] || process.env.COCOGRAMM_URL || 'https://cocogramm-pink-2026.onrender.com').replace(/\/+$/, '');
const WS_URL = BASE.replace(/^http/, 'ws') + '/ws';
const MAIL_API = 'https://api.mail.tm';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function mail(path, options = {}) {
  const response = await fetch(`${MAIL_API}${path}`, {
    ...options,
    headers: {
      accept: 'application/json',
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) throw new Error(`mail.tm ${options.method || 'GET'} ${path}: ${response.status} ${String(text).slice(0, 300)}`);
  return data;
}

async function createMailbox() {
  const domains = await mail('/domains?page=1');
  const domainList = Array.isArray(domains) ? domains : domains['hydra:member'] || [];
  const domain = domainList.find((item) => item.isActive && !item.isPrivate)?.domain;
  if (!domain) throw new Error('Нет доступного домена mail.tm');
  const address = `coco${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@${domain}`;
  const password = `P-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
  await mail('/accounts', { method: 'POST', body: JSON.stringify({ address, password }) });
  const auth = await mail('/token', { method: 'POST', body: JSON.stringify({ address, password }) });
  return { address, token: auth.token };
}

async function listMessages(token) {
  const data = await mail('/messages?page=1', { headers: { Authorization: `Bearer ${token}` } });
  return Array.isArray(data) ? data : data['hydra:member'] || [];
}

async function getMessage(token, id) {
  return mail(`/messages/${id}`, { headers: { Authorization: `Bearer ${token}` } });
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

async function waitForCode(token, seen, timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const messages = await listMessages(token);
    const fresh = messages.filter((message) => !seen.has(message.id));
    for (const message of fresh) {
      seen.add(message.id);
      const full = await getMessage(token, message.id);
      const text = `${full.subject || ''} ${full.text || ''} ${stripHtml(full.html)}`;
      if (!/cocogramm/i.test(text)) continue;
      const match = text.match(/\b(\d{6})\b/);
      if (match) return { code: match[1], subject: full.subject || '' };
    }
    await sleep(2500);
  }
  throw new Error('Письмо с кодом не пришло за 2 минуты');
}

function openSocket() {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(WS_URL);
    const timer = setTimeout(() => reject(new Error('WebSocket не подключился за 30 с')), 30000);
    socket.once('open', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function waitFor(socket, predicate, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error('Ответ сервера не получен'));
    }, timeoutMs);
    function onMessage(raw) {
      let message = null;
      try {
        message = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!predicate(message)) return;
      clearTimeout(timer);
      socket.off('message', onMessage);
      resolve(message);
    }
    socket.on('message', onMessage);
  });
}

async function main() {
  console.log(`Сервер: ${BASE}`);
  const health = await fetch(`${BASE}/api/health`).then((r) => r.json());
  console.log(`Health: ${JSON.stringify(health)}`);

  console.log('Создаю временный ящик...');
  const mailbox = await createMailbox();
  console.log(`Почта: ${mailbox.address}`);
  const seen = new Set((await listMessages(mailbox.token)).map((message) => message.id));

  const suffix = Date.now().toString(36).slice(-6);
  const username = `hosttest${suffix}`;
  const password = `Test-${suffix}-pass`;
  const deviceA = `hosted-a-${suffix}`;
  const deviceB = `hosted-b-${suffix}`;

  const socket = await openSocket();
  socket.send(JSON.stringify({
    type: 'register',
    username,
    name: 'Hosted Test',
    email: mailbox.address,
    password,
    deviceId: deviceA,
    deviceName: 'Hosted test A',
  }));
  const challenge = await waitFor(socket, (message) => message.type === 'auth:code_required' || message.type === 'auth:error');
  if (challenge.type === 'auth:error') throw new Error(`Регистрация: ${challenge.message}`);
  console.log(`Код отправлен: ${challenge.email}, попыток ${challenge.attemptsLeft}`);

  const registration = await waitForCode(mailbox.token, seen);
  console.log(`Письмо: ${registration.subject}`);
  socket.send(JSON.stringify({ type: 'auth:verify', challengeId: challenge.challengeId, code: registration.code }));
  const registered = await waitFor(socket, (message) => message.type === 'auth:ok' || message.type === 'auth:code_error');
  if (registered.type !== 'auth:ok') throw new Error(`Подтверждение регистрации: ${registered.message}`);
  console.log(`Регистрация: OK, токен ${String(registered.token).slice(0, 8)}…`);
  socket.close();

  const known = await openSocket();
  known.send(JSON.stringify({ type: 'login', username, password, deviceId: deviceA, deviceName: 'Hosted test A' }));
  const knownResult = await waitFor(known, (message) => message.type === 'auth:ok' || message.type === 'auth:code_required' || message.type === 'auth:error');
  if (knownResult.type !== 'auth:ok') throw new Error(`Вход с известного устройства: ${knownResult.message || knownResult.type}`);
  console.log('Вход с известного устройства: OK (без кода)');
  known.close();

  const fresh = await openSocket();
  fresh.send(JSON.stringify({ type: 'login', username, password, deviceId: deviceB, deviceName: 'Hosted test B' }));
  const freshChallenge = await waitFor(fresh, (message) => message.type === 'auth:code_required' || message.type === 'auth:error');
  if (freshChallenge.type !== 'auth:code_required') throw new Error(`Вход с нового устройства: ${freshChallenge.message}`);
  console.log(`Новое устройство: код отправлен на ${freshChallenge.email}`);
  const loginCode = await waitForCode(mailbox.token, seen);
  console.log(`Письмо: ${loginCode.subject}`);
  fresh.send(JSON.stringify({ type: 'auth:verify', challengeId: freshChallenge.challengeId, code: loginCode.code }));
  const freshResult = await waitFor(fresh, (message) => message.type === 'auth:ok' || message.type === 'auth:code_error');
  if (freshResult.type !== 'auth:ok') throw new Error(`Подтверждение входа: ${freshResult.message}`);
  console.log('Вход с нового устройства: OK');
  fresh.close();

  console.log(`\nТестовый аккаунт: @${username} / ${mailbox.address}`);
  console.log('Все проверки пройдены.');
}

main().catch((error) => {
  console.error(`\nОШИБКА: ${error.message}`);
  process.exit(1);
});

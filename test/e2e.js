'use strict';

/**
 * End-to-end проверка сервера Cocogramm без браузера.
 * Запуск: node test/e2e.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { startServer } = require('../server/index.js');

let passed = 0;
function ok(message) {
  passed += 1;
  console.log(`  ✓ ${message}`);
}

class Peer {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.inbox = [];
    this.waiters = [];
    this.errors = [];
    this.openError = null;
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', (error) => {
        this.openError = error;
        reject(error);
      });
    });
    this.ws.on('error', () => {
      /* ошибки после открытия не должны ронять процесс */
    });
    this.ws.on('message', (raw) => this.onMessage(JSON.parse(raw.toString())));
  }

  onMessage(message) {
    if (message.type === 'error') this.errors.push(message.message);
    const index = this.waiters.findIndex((waiter) => waiter.match(message));
    if (index >= 0) {
      const [waiter] = this.waiters.splice(index, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
      return;
    }
    this.inbox.push(message);
  }

  send(payload) {
    this.ws.send(JSON.stringify(payload));
  }

  wait(type, predicate = () => true, timeout = 8000) {
    const match = (message) => message.type === type && predicate(message);
    const found = this.inbox.findIndex(match);
    if (found >= 0) return Promise.resolve(this.inbox.splice(found, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = this.waiters.findIndex((waiter) => waiter.timer === timer);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(new Error(`Таймаут ожидания ${type}. В inbox: ${this.inbox.map((m) => m.type).join(', ')}`));
      }, timeout);
      this.waiters.push({ match, resolve, reject, timer });
    });
  }

  async authRegister(username, password, name, email) {
    await this.ready;
    const deviceId = `test_${username}`;
    this.send({ type: 'register', username, password, name, email, deviceId, deviceName: 'Тест' });
    const challenge = await this.wait('auth:code_required');
    assert.ok(challenge.devCode, 'в тестовом режиме сервер возвращает код');
    this.send({
      type: 'auth:verify',
      challengeId: challenge.challengeId,
      code: challenge.devCode,
      deviceId,
      deviceName: 'Тест',
    });
    const auth = await this.wait('auth:ok');
    const ready = await this.wait('ready');
    return { token: auth.token, ready };
  }

  async authLogin(username, password, deviceId, deviceName = 'Тест') {
    await this.ready;
    this.send({ type: 'login', username, password, deviceId, deviceName });
    return this.wait('auth:code_required');
  }

  async authToken(token) {
    await this.ready;
    this.send({ type: 'auth', token });
    await this.wait('auth:ok');
    return this.wait('ready');
  }

  close() {
    this.ws.close();
  }
}

async function main() {
  const dataDir = path.join(os.tmpdir(), `cocogramm-e2e-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });

  let server = await startServer({ port: 0, host: '127.0.0.1', dataDir });
  const base = `http://127.0.0.1:${server.port}`;
  const wsUrl = `ws://127.0.0.1:${server.port}/ws`;
  const suffix = Date.now().toString(36).slice(-5);

  try {
    console.log('\nCocogramm e2e\n');

    const health = await fetch(`${base}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.name, 'Cocogramm');
    ok('health отвечает');

    const landing = await fetch(`${base}/site/`);
    assert.equal(landing.status, 200);
    assert.match(await landing.text(), /Cocogramm/);
    ok('лендинг /site/ открывается');

    const manifest = await fetch(`${base}/manifest.webmanifest`).then((r) => r.json());
    assert.equal(manifest.short_name, 'Cocogramm');
    ok('PWA manifest на месте');

    const alice = new Peer(wsUrl);
    const bob = new Peer(wsUrl);
    const aliceAuth = await alice.authRegister(`alice_${suffix}`, 'cocogramm123', 'Алиса', `alice_${suffix}@example.com`);
    const bobAuth = await bob.authRegister(`bob_${suffix}`, 'cocogramm123', 'Боб', `bob_${suffix}@example.com`);
    assert.equal(aliceAuth.ready.me.coins, 2000);
    assert.equal(aliceAuth.ready.catalog.length, 12);
    assert.ok(aliceAuth.ready.catalog.every((gift) => gift.art.endsWith('.svg')));
    ok('регистрация, 2000 монет и 12 подарков');
    assert.equal(alice.errors.length, 0);
    assert.equal(bob.errors.length, 0);

    const alicePhone = new Peer(wsUrl);
    const phoneDevice = `phone_${suffix}`;
    const phoneChallenge = await alicePhone.authLogin(`alice_${suffix}`, 'cocogramm123', phoneDevice, 'Телефон');
    assert.ok(phoneChallenge.challengeId);
    assert.ok(phoneChallenge.devCode);
    assert.match(phoneChallenge.email, /@example\.com$/);
    alicePhone.send({
      type: 'auth:verify',
      challengeId: phoneChallenge.challengeId,
      code: phoneChallenge.devCode,
      deviceId: phoneDevice,
      deviceName: 'Телефон',
    });
    await alicePhone.wait('auth:ok');
    await alicePhone.wait('ready');
    alicePhone.close();
    ok('вход с нового устройства требует код с почты');

    // Смена почты: старый адрес перестаёт пускать, новый требует код.
    const newEmail = `alice_new_${suffix}@example.com`;
    alice.send({ type: 'email:set', email: newEmail, deviceId: `alice_${suffix}`, deviceName: 'Тест' });
    const emailSent = await alice.wait('email:code_sent');
    assert.ok(emailSent.challengeId && emailSent.devCode);
    alice.send({ type: 'email:verify', challengeId: emailSent.challengeId, code: emailSent.devCode });
    const emailVerified = await alice.wait('email:verified');
    assert.equal(emailVerified.email, newEmail);
    assert.equal(emailVerified.me.emailVerified, true);

    const oldEmailPeer = new Peer(wsUrl);
    await oldEmailPeer.ready;
    oldEmailPeer.send({
      type: 'login',
      username: `alice_${suffix}@example.com`,
      password: 'cocogramm123',
      deviceId: `old_email_${suffix}`,
      deviceName: 'Старая почта',
    });
    await oldEmailPeer.wait('auth:error', (m) => /Неверный ник или пароль/.test(m.message));
    oldEmailPeer.close();

    const newEmailPeer = new Peer(wsUrl);
    const newEmailChallenge = await newEmailPeer.authLogin(newEmail, 'cocogramm123', `new_email_${suffix}`, 'Новая почта');
    assert.ok(newEmailChallenge.challengeId);
    assert.ok(newEmailChallenge.devCode);
    newEmailPeer.close();
    ok('смена почты и вход по новому адресу');

    // Старый аккаунт без почты пускается по паролю и получает предложение привязать почту.
    const legacy = new Peer(wsUrl);
    await legacy.authRegister(`legacy_${suffix}`, 'cocogramm123', 'Старый друг', `legacy_${suffix}@example.com`);
    const legacyUser = server.store.db.users.find((user) => user.username === `legacy_${suffix}`);
    assert.ok(legacyUser);
    legacyUser.email = '';
    legacyUser.emailVerified = false;
    await server.store.flush();
    legacy.close();

    const legacyLogin = new Peer(wsUrl);
    await legacyLogin.ready;
    legacyLogin.send({
      type: 'login',
      username: `legacy_${suffix}`,
      password: 'cocogramm123',
      deviceId: `legacy_new_${suffix}`,
      deviceName: 'Новый телефон',
    });
    const legacyAuth = await legacyLogin.wait('auth:ok');
    assert.equal(legacyAuth.needsEmail, true);
    await legacyLogin.wait('ready');

    const legacyEmail = `legacy_new_${suffix}@example.com`;
    legacyLogin.send({ type: 'email:set', email: legacyEmail });
    const legacyCode = await legacyLogin.wait('email:code_sent');
    legacyLogin.send({ type: 'email:verify', challengeId: legacyCode.challengeId, code: legacyCode.devCode });
    const legacyVerified = await legacyLogin.wait('email:verified');
    assert.equal(legacyVerified.email, legacyEmail);
    legacyLogin.close();

    const legacySecondDevice = new Peer(wsUrl);
    const legacyChallenge = await legacySecondDevice.authLogin(`legacy_${suffix}`, 'cocogramm123', `legacy_second_${suffix}`, 'Второй телефон');
    assert.ok(legacyChallenge.challengeId);
    assert.ok(legacyChallenge.devCode);
    legacySecondDevice.close();
    ok('старый аккаунт без почты входит по паролю и привязывает её');

    // Повторная отправка: сразу — отказ, после паузы — новый код.
    const resendPeer = new Peer(wsUrl);
    const resendChallenge = await resendPeer.authLogin(newEmail, 'cocogramm123', `resend_${suffix}`, 'Тест повторной отправки');
    resendPeer.send({ type: 'auth:resend', challengeId: resendChallenge.challengeId });
    const resendTooSoon = await resendPeer.wait('auth:code_error');
    assert.ok(resendTooSoon.retryIn > 0);
    const storedResend = server.store.db.challenges.find((challenge) => challenge.id === resendChallenge.challengeId);
    assert.ok(storedResend);
    storedResend.sentAt = Date.now() - 61 * 1000;
    resendPeer.send({ type: 'auth:resend', challengeId: resendChallenge.challengeId });
    const resent = await resendPeer.wait('auth:code_required');
    assert.notEqual(resent.challengeId, resendChallenge.challengeId);
    assert.ok(resent.devCode);
    resendPeer.send({
      type: 'auth:verify',
      challengeId: resent.challengeId,
      code: resent.devCode,
      deviceId: `resend_${suffix}`,
      deviceName: 'Тест повторной отправки',
    });
    await resendPeer.wait('auth:ok');
    await resendPeer.wait('ready');
    resendPeer.close();
    ok('повторная отправка кода и вход по новому коду');

    // Истёкший код нельзя использовать.
    const expiredPeer = new Peer(wsUrl);
    const expiredChallenge = await expiredPeer.authLogin(newEmail, 'cocogramm123', `expired_${suffix}`, 'Просроченный код');
    const storedExpired = server.store.db.challenges.find((challenge) => challenge.id === expiredChallenge.challengeId);
    assert.ok(storedExpired);
    storedExpired.expiresAt = Date.now() - 1000;
    expiredPeer.send({
      type: 'auth:verify',
      challengeId: expiredChallenge.challengeId,
      code: expiredChallenge.devCode,
      deviceId: `expired_${suffix}`,
      deviceName: 'Просроченный код',
    });
    const expiredError = await expiredPeer.wait('auth:code_error');
    assert.match(expiredError.message, /истёк/);
    assert.equal(expiredError.expired, true);
    expiredPeer.send({
      type: 'auth:verify',
      challengeId: expiredChallenge.challengeId,
      code: expiredChallenge.devCode,
      deviceId: `expired_${suffix}`,
      deviceName: 'Просроченный код',
    });
    const reusedError = await expiredPeer.wait('auth:code_error');
    assert.match(reusedError.message, /устарел/);
    expiredPeer.close();
    ok('истёкший код отклоняется и удаляется');

    const bobId = bobAuth.ready.me.id;
    const aliceId = aliceAuth.ready.me.id;
    alice.send({ type: 'chat:dm', userId: bobId });
    const opened = await alice.wait('chat:opened');
    const chatId = opened.chat.id;
    assert.equal(opened.chat.type, 'dm');
    const chatForBob = await bob.wait('chat:new', (m) => m.chat.id === chatId);
    assert.equal(chatForBob.chat.type, 'dm');
    ok('личный чат создаётся у обоих');

    alice.send({ type: 'message:send', chatId, text: 'Привет, Боб! 🌸', attachments: [] });
    const firstMessage = await bob.wait('message:new', (m) => m.message.chatId === chatId);
    assert.equal(firstMessage.message.text, 'Привет, Боб! 🌸');
    assert.equal(firstMessage.message.senderId, aliceId);
    ok('сообщение доходит до собеседника');

    bob.send({
      type: 'message:send',
      chatId,
      text: 'Привет, Алиса!',
      attachments: [],
      replyToId: firstMessage.message.id,
    });
    const reply = await alice.wait('message:new', (m) => m.message.chatId === chatId && m.message.senderId === bobId);
    assert.equal(reply.message.reply.id, firstMessage.message.id);
    assert.equal(reply.message.reply.senderName, 'Алиса');
    ok('ответ на сообщение с цитатой');

    alice.send({ type: 'typing', chatId });
    const typing = await bob.wait('typing', (m) => m.chatId === chatId);
    assert.equal(typing.userId, aliceId);
    ok('индикатор набора текста');

    bob.send({ type: 'reaction:toggle', messageId: firstMessage.message.id, emoji: '❤️' });
    const reacted = await alice.wait('message:update', (m) => m.message.id === firstMessage.message.id);
    assert.ok(reacted.message.reactions['❤️'].includes(bobId));
    ok('реакция на сообщение');

    alice.send({ type: 'message:edit', messageId: firstMessage.message.id, text: 'Привет, Боб! Исправлено ✨' });
    const edited = await bob.wait('message:update', (m) => m.message.id === firstMessage.message.id && m.message.editedAt);
    assert.equal(edited.message.text, 'Привет, Боб! Исправлено ✨');
    ok('редактирование сообщения');

    bob.send({ type: 'chat:read', chatId });
    const read = await alice.wait('read', (m) => m.chatId === chatId && m.userId === bobId);
    assert.ok(read.at > 0);
    ok('отметка о прочтении');

    const coinsBefore = aliceAuth.ready.me.coins;
    alice.send({ type: 'gift:send', chatId, giftId: 'heart', text: 'Это тебе 💕' });
    const giftMessage = await bob.wait('message:new', (m) => m.message.chatId === chatId && m.message.kind === 'gift');
    assert.equal(giftMessage.message.gift.id, 'heart');
    const giftNew = await bob.wait('gift:new', (m) => m.gift.chatId === chatId);
    assert.equal(giftNew.gift.note, 'Это тебе 💕');
    const coinsAfterGift = await alice.wait('coins', (m) => m.reason === 'gift');
    assert.equal(coinsAfterGift.coins, coinsBefore - 150);
    assert.equal(coinsAfterGift.amount, -150);
    ok('подарок списывает 150 монет и приходит получателю');

    bob.send({ type: 'gift:convert', giftId: giftNew.gift.id });
    const converted = await bob.wait('gift:converted', (m) => m.gift.id === giftNew.gift.id);
    assert.equal(converted.credited, 105);
    const convertCoins = await bob.wait('coins', (m) => m.reason === 'convert');
    assert.equal(convertCoins.amount, 105);
    ok('обмен подарка возвращает 70%');

    bob.send({ type: 'bonus:claim' });
    const bonus = await bob.wait('coins', (m) => m.reason === 'bonus');
    assert.equal(bonus.amount, 250);
    bob.send({ type: 'bonus:claim' });
    await bob.wait('error', (m) => /Бонус будет доступен/.test(m.message));
    ok('ежедневный бонус +250 и защита от повтора');

    alice.send({ type: 'promo:redeem', code: 'COCO2026' });
    const promo = await alice.wait('coins', (m) => m.reason === 'promo');
    assert.equal(promo.amount, 5000);
    alice.send({ type: 'promo:redeem', code: 'COCO2026' });
    await alice.wait('error', (m) => /уже использован/.test(m.message));
    alice.send({ type: 'promo:redeem', code: 'NOPE' });
    await alice.wait('error', (m) => /не найден/.test(m.message));
    ok('промокоды и их защита');

    const upload = await fetch(`${base}/api/upload?kind=file&name=hello.txt`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${aliceAuth.token}`,
        'Content-Type': 'text/plain',
      },
      body: 'Cocogramm test file',
    });
    assert.equal(upload.status, 200);
    const uploaded = await upload.json();
    assert.match(uploaded.path, /^\/media\//);
    const media = await fetch(`${base}${uploaded.path}`);
    assert.equal(await media.text(), 'Cocogramm test file');
    ok('загрузка и раздача файла');

    alice.send({ type: 'chat:createGroup', title: 'Розовая банда', memberIds: [bobId] });
    const groupOpened = await alice.wait('chat:opened', (m) => m.chat.type === 'group');
    const groupId = groupOpened.chat.id;
    const bobGroup = await bob.wait('chat:new', (m) => m.chat.id === groupId);
    assert.equal(bobGroup.chat.type, 'group');
    alice.send({ type: 'message:send', chatId: groupId, text: 'Всем привет в группе!', attachments: [] });
    await bob.wait('message:new', (m) => m.message.chatId === groupId && m.message.text === 'Всем привет в группе!');
    ok('группа и сообщение в группе');

    alice.send({ type: 'gift:send', chatId: groupId, giftId: 'rose' });
    await alice.wait('error', (m) => /личных чатах/.test(m.message));
    ok('в группах подарки запрещены');

    alice.send({ type: 'message:delete', messageId: firstMessage.message.id });
    const deleted = await bob.wait('message:update', (m) => m.message.id === firstMessage.message.id && m.message.deletedAt);
    assert.ok(deleted.message.deletedAt > 0);
    ok('удаление сообщения');

    const search = new Promise((resolve) => {
      alice.send({ type: 'user:search', q: 'боб' });
      resolve(alice.wait('user:search:result'));
    });
    const found = await search;
    assert.ok(found.users.some((u) => u.id === bobId));
    ok('поиск людей');

    // Перезапуск сервера с теми же данными.
    alice.close();
    bob.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await server.close();
    server = await startServer({ port: 0, host: '127.0.0.1', dataDir });
    const base2 = `http://127.0.0.1:${server.port}`;
    const wsUrl2 = `ws://127.0.0.1:${server.port}/ws`;
    const alice2 = new Peer(wsUrl2);
    const ready2 = await alice2.authToken(aliceAuth.token);
    assert.equal(ready2.me.username, `alice_${suffix}`);
    assert.ok(ready2.chats.some((chat) => chat.id === chatId));
    const loaded = new Promise((resolve) => {
      alice2.send({ type: 'messages:load', chatId, limit: 50 });
      resolve(alice2.wait('messages'));
    });
    const history = await loaded;
    assert.ok(history.items.some((message) => message.deletedAt));
    assert.ok(history.items.some((message) => message.kind === 'gift'));
    assert.ok(history.items.some((message) => message.text === 'Всем привет в группе!') === false);
    alice2.close();
    ok('данные сохраняются после перезапуска');

    await new Promise((resolve) => setTimeout(resolve, 120));
    const badAuth = new Peer(wsUrl2);
    await badAuth.ready;
    badAuth.send({ type: 'auth', token: 'definitely-wrong-token' });
    await badAuth.wait('auth:error');
    badAuth.close();
    ok('неверный токен отклоняется');

    await new Promise((resolve) => setTimeout(resolve, 100));
    console.log(`\nВсе проверки пройдены: ${passed}\n`);
  } finally {
    try {
      await server.close();
    } catch (_) {
      /* ignore */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
    try {
      fs.rmSync(dataDir, { recursive: true, force: true });
    } catch (_) {
      /* ignore */
    }
  }
}

main().catch((error) => {
  console.error('\n✗ Тест упал:', error);
  process.exitCode = 1;
});

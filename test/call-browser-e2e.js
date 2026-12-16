'use strict';

/**
 * E2E проверка звонков в реальном браузере: два изолированных профиля Chrome,
 * фейковые камера и микрофон, настоящий WebRTC между ними.
 *
 * Запуск: node test/call-browser-e2e.js
 * Нужен установленный Google Chrome (или задайте CHROME_PATH).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { chromium } = require('playwright-core');
const { startServer } = require('../server/index.js');

let passed = 0;
function ok(message) {
  passed += 1;
  console.log(`  ✓ ${message}`);
}

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  const found = candidates.find((candidate) => candidate && fs.existsSync(candidate));
  if (!found) throw new Error('Google Chrome не найден. Задайте CHROME_PATH.');
  return found;
}

class Peer {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.inbox = [];
    this.waiters = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.ws.on('error', () => {});
    this.ws.on('message', (raw) => {
      const message = JSON.parse(raw.toString());
      const index = this.waiters.findIndex((waiter) => waiter.match(message));
      if (index >= 0) {
        const [waiter] = this.waiters.splice(index, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
        return;
      }
      this.inbox.push(message);
    });
  }

  send(payload) {
    this.ws.send(JSON.stringify(payload));
  }

  wait(type, predicate = () => true, timeout = 10000) {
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

  async register(username, suffix) {
    await this.ready;
    const deviceId = `browser_${username}_${suffix}`;
    this.send({
      type: 'register',
      username,
      password: 'secret123',
      name: username,
      email: `${username}_${suffix}@example.com`,
      deviceId,
      deviceName: 'Тест в браузере',
    });
    const challenge = await this.wait('auth:code_required');
    this.send({ type: 'auth:verify', challengeId: challenge.challengeId, code: challenge.devCode, deviceId, deviceName: 'Тест в браузере' });
    const auth = await this.wait('auth:ok');
    const ready = await this.wait('ready');
    return { token: auth.token, me: ready.me };
  }
}

async function openProfile(browser, baseUrl, token) {
  const context = await browser.newContext();
  await context.addInitScript((value) => {
    try { localStorage.setItem('cocogramm.token', value); } catch (_) { /* ignore */ }
  }, token);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') console.log(`    [chrome] ${message.text()}`);
  });
  page.on('pageerror', (error) => console.log(`    [chrome] ${error.message}`));
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  return { context, page };
}

async function waitCallConnected(page, label) {
  await page.waitForFunction(() => {
    const status = document.querySelector('#call-status');
    return status && status.textContent.trim() === 'Соединено';
  }, null, { timeout: 30000 });
  await page.waitForFunction(() => {
    const video = document.querySelector('#call-remote-video');
    return video && video.srcObject && video.srcObject.getVideoTracks().length > 0 && video.readyState >= 2;
  }, null, { timeout: 30000 });
  ok(`${label}: звонок соединён и видео идёт`);
}

async function main() {
  let executable;
  try {
    executable = chromePath();
  } catch (error) {
    console.log(`\n⚠ ${error.message} Тест звонков в браузере пропущен.\n`);
    return;
  }
  const dataDir = path.join(os.tmpdir(), `cocogramm-browser-calls-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const server = await startServer({ port: 0, host: '127.0.0.1', dataDir });
  const baseUrl = `http://127.0.0.1:${server.port}/`;
  const wsUrl = `ws://127.0.0.1:${server.port}/ws`;
  const suffix = Date.now().toString(36).slice(-5);
  const alice = new Peer(wsUrl);
  const bob = new Peer(wsUrl);
  let browser = null;

  try {
    console.log('\nCocogramm calls in Chrome\n');
    const [aliceAuth, bobAuth] = await Promise.all([
      alice.register('browser_alice', suffix),
      bob.register('browser_bob', suffix),
    ]);
    alice.send({ type: 'chat:dm', userId: bobAuth.me.id });
    const opened = await alice.wait('chat:opened');
    const chatId = opened.chat.id;
    ok('аккаунты и личный чат готовы');

    browser = await chromium.launch({
      executablePath: executable,
      headless: true,
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
        '--mute-audio',
        '--no-first-run',
      ],
    });

    const [aliceProfile, bobProfile] = await Promise.all([
      openProfile(browser, baseUrl, aliceAuth.token),
      openProfile(browser, baseUrl, bobAuth.token),
    ]);
    const alicePage = aliceProfile.page;
    const bobPage = bobProfile.page;

    const chatItem = `.chat-item[data-chat-id="${chatId}"]`;
    await alicePage.waitForSelector(chatItem, { timeout: 30000 });
    await bobPage.waitForSelector(chatItem, { timeout: 30000 });
    ok('оба браузера вошли и видят чат');

    await alicePage.click(chatItem);
    await alicePage.waitForSelector('#chat-video-btn:not(.hidden)', { timeout: 15000 });
    await alicePage.click('#chat-video-btn');

    await bobPage.waitForSelector('#call-overlay:not(.hidden)', { timeout: 20000 });
    const incoming = (await bobPage.textContent('#call-status')) || '';
    assert.match(incoming, /Входящий звонок/);
    ok('входящий видеозвонок показан');

    await bobPage.click('#call-overlay [data-call-action="accept"]');
    await Promise.all([
      waitCallConnected(alicePage, 'инициатор'),
      waitCallConnected(bobPage, 'получатель'),
    ]);

    const localVideo = await alicePage.evaluate(() => {
      const video = document.querySelector('#call-local-video');
      return !!video && !!video.srcObject && video.srcObject.getVideoTracks().length > 0;
    });
    assert.equal(localVideo, true);
    ok('локальное видео подключено');

    await alicePage.click('#call-overlay [data-call-action="hangup"]');
    await bobPage.waitForFunction(() => document.querySelector('#call-overlay')?.classList.contains('hidden'), null, { timeout: 15000 });
    ok('звонок завершён у обоих');

    // Аудиозвонок: микрофон без камеры.
    await alicePage.click('#chat-call-btn');
    await bobPage.waitForSelector('#call-overlay:not(.hidden)', { timeout: 20000 });
    await bobPage.click('#call-overlay [data-call-action="accept"]');
    await Promise.all([
      alicePage.waitForFunction(() => document.querySelector('#call-status')?.textContent.trim() === 'Соединено', null, { timeout: 30000 }),
      bobPage.waitForFunction(() => document.querySelector('#call-status')?.textContent.trim() === 'Соединено', null, { timeout: 30000 }),
    ]);
    const remoteAudio = await alicePage.evaluate(() => {
      const video = document.querySelector('#call-remote-video');
      return !!video && !!video.srcObject && video.srcObject.getAudioTracks().length > 0;
    });
    assert.equal(remoteAudio, true);
    ok('аудиозвонок соединён, звук идёт');

    await bobPage.click('#call-overlay [data-call-action="hangup"]');
    await alicePage.waitForFunction(() => document.querySelector('#call-overlay')?.classList.contains('hidden'), null, { timeout: 15000 });
    ok('аудиозвонок завершён');

    console.log(`\nВсе проверки звонков в браузере пройдены: ${passed}\n`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    alice.ws.close();
    bob.ws.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    await server.close?.();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('\n✗ Тест звонков в браузере упал:', error);
  process.exitCode = 1;
});

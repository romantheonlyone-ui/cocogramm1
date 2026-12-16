'use strict';

/**
 * E2E проверка сигналинга звонков (WebRTC-сигналы через WebSocket).
 * Запуск: node test/call-e2e.js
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

  async register(username, suffix) {
    await this.ready;
    const deviceId = `call_test_${username}_${suffix}`;
    this.send({
      type: 'register',
      username,
      password: 'secret123',
      name: username,
      email: `${username}_${suffix}@example.com`,
      deviceId,
      deviceName: 'Тест звонков',
    });
    const challenge = await this.wait('auth:code_required');
    this.send({ type: 'auth:verify', challengeId: challenge.challengeId, code: challenge.devCode, deviceId, deviceName: 'Тест звонков' });
    await this.wait('auth:ok');
    return this.wait('ready');
  }
}

async function main() {
  const dataDir = path.join(os.tmpdir(), `cocogramm-calls-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const server = await startServer({ port: 0, host: '127.0.0.1', dataDir });
  const wsUrl = `ws://127.0.0.1:${server.port}/ws`;
  const alice = new Peer(wsUrl);
  const bob = new Peer(wsUrl);
  const suffix = Date.now().toString(36).slice(-5);

  try {
    console.log('\nCocogramm calls e2e\n');
    const aliceReady = await alice.register('call_alice', suffix);
    const bobReady = await bob.register('call_bob', suffix);
    const aliceId = aliceReady.me.id;
    const bobId = bobReady.me.id;

    alice.send({ type: 'chat:dm', userId: bobId });
    const opened = await alice.wait('chat:opened');
    const chatId = opened.chat.id;
    await bob.wait('chat:new', (m) => m.chat.id === chatId);
    ok('личный чат готов');

    const callId = 'call-test-1';
    alice.send({ type: 'call:invite', chatId, callId, video: true });
    const incoming = await bob.wait('call:incoming', (m) => m.callId === callId);
    assert.equal(incoming.from.id, aliceId);
    assert.equal(incoming.video, true);
    ok('входящий звонок доставлен');

    bob.send({ type: 'call:accept', callId });
    await alice.wait('call:accepted', (m) => m.callId === callId);
    ok('собеседник принял звонок');

    alice.send({ type: 'call:signal', callId, data: { description: { type: 'offer', sdp: 'v=0 offer' } } });
    const offer = await bob.wait('call:signal', (m) => m.callId === callId);
    assert.equal(offer.fromUserId, aliceId);
    assert.equal(offer.data.description.type, 'offer');
    ok('offer передан');

    bob.send({ type: 'call:signal', callId, data: { description: { type: 'answer', sdp: 'v=0 answer' } } });
    const answer = await alice.wait('call:signal', (m) => m.callId === callId);
    assert.equal(answer.fromUserId, bobId);
    assert.equal(answer.data.description.type, 'answer');
    ok('answer передан');

    alice.send({ type: 'call:signal', callId, data: { candidate: { candidate: 'candidate:1 1 UDP 1 127.0.0.1 5000 typ host' } } });
    const candidate = await bob.wait('call:signal', (m) => m.callId === callId && m.data.candidate);
    assert.equal(candidate.data.candidate.candidate.includes('UDP'), true);
    ok('ICE-кандидат передан');

    bob.send({ type: 'call:end', callId });
    const ended = await alice.wait('call:end', (m) => m.callId === callId);
    assert.equal(ended.reason, 'ended');
    ok('звонок завершён у обоих');

    alice.send({ type: 'call:invite', chatId, callId: 'call-test-2', video: false });
    await bob.wait('call:incoming', (m) => m.callId === 'call-test-2');
    bob.send({ type: 'call:decline', callId: 'call-test-2' });
    const declined = await alice.wait('call:declined', (m) => m.callId === 'call-test-2');
    assert.equal(declined.reason, 'declined');
    ok('отклонение звонка доставлено');

    alice.send({ type: 'call:invite', chatId, callId: 'call-test-3', video: false });
    await bob.wait('call:incoming', (m) => m.callId === 'call-test-3');
    bob.send({ type: 'call:accept', callId: 'call-test-3' });
    await alice.wait('call:accepted', (m) => m.callId === 'call-test-3');
    bob.ws.close();
    const offline = await alice.wait('call:end', (m) => m.callId === 'call-test-3', 10000);
    assert.equal(offline.reason, 'offline');
    ok('обрыв связи завершает звонок');

    console.log(`\nВсе проверки звонков пройдены: ${passed}\n`);
  } finally {
    alice.ws.close();
    bob.ws.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    await server.close?.();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('\n✗ Тест звонков упал:', error);
  process.exitCode = 1;
});

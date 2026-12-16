'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { openStorage } = require('./store');
const mailer = require('./mailer');
const { GIFTS_PUBLIC, getGift, giftPublic } = require('./gifts');

let webpush = null;
try {
  webpush = require('web-push');
} catch (error) {
  console.warn(`[push] web-push не загружен: ${error.message}`);
}

const VERSION = '1.2.0';
const DEFAULT_PORT = Number(process.env.COCOGRAMM_PORT || process.env.PORT || 8787);
const START_COINS = 2000;
const BONUS_AMOUNT = 250;
const BONUS_INTERVAL = 24 * 60 * 60 * 1000;
const MAX_UPLOAD = 25 * 1024 * 1024;
const MAX_MESSAGE = 4000;
const MAX_ATTACHMENTS = 6;
const SESSION_TTL = 60 * 24 * 60 * 60 * 1000;
const CODE_TTL = 10 * 60 * 1000;
const CODE_RESEND = 60 * 1000;
const CODE_MAX_ATTEMPTS = 6;
const CODE_MAX_PER_HOUR = 10;
// Незалогиненный сокет закрываем только после долгой паузы: пользователь
// может спокойно заполнять форму входа, а письмо с кодом успевает уйти.
const AUTH_TIMEOUT = 10 * 60 * 1000;
const AUTH_CHALLENGE_TIMEOUT = 15 * 60 * 1000;
const MAX_PUSH_SUBSCRIPTIONS = 12;
const PUSH_TTL = 6 * 60 * 60;
const PROMOS = {
  COCO2026: 5000,
  PINKLOVE: 2500,
  ROSELOVE: 1000,
};
const ALLOWED_REACTIONS = new Set(['❤️', '🔥', '😂', '👍', '🥰', '😮', '😢', '🎉', '💎', '🌸']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive',
  '.exe': 'application/vnd.microsoft.portable-executable',
  '.ipa': 'application/octet-stream',
  '.zip': 'application/zip',
};

const UPLOAD_EXTENSIONS = new Set([
  '.pdf', '.txt', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.zip', '.rar', '.7z', '.mp3', '.wav', '.mp4', '.mov', '.webm',
]);

function uuid() {
  return crypto.randomUUID();
}

function now() {
  return Date.now();
}

function clampText(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function escapeName(name) {
  return String(name || '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function json(res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Файл слишком большой'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function addresses(port) {
  const publicUrl = String(process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '')
    .trim()
    .replace(/\/+$/, '');
  if (publicUrl) return [publicUrl];

  const result = [];
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const net of entries || []) {
      if (net.family !== 'IPv4' || net.internal || net.address.startsWith('169.254.')) continue;
      result.push(`http://${net.address}:${port}`);
    }
  }
  result.unshift(`http://localhost:${port}`);
  return [...new Set(result)];
}

function hubHash(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeCompare(a, b) {
  const bufA = Buffer.from(String(a), 'hex');
  const bufB = Buffer.from(String(b), 'hex');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function contentType(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function splitDownloadMeta(downloadsDir, name) {
  if (name !== 'Cocogramm.exe') return null;
  const metaFile = path.join(downloadsDir, `${name}.json`);
  if (!fs.existsSync(metaFile)) return null;
  try {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    if (!meta || meta.name !== name || !Array.isArray(meta.parts) || !meta.parts.length) return null;
    const parts = [];
    let total = 0;
    for (const part of meta.parts) {
      const file = String(part && part.name ? part.name : '');
      if (!/^[A-Za-z0-9._-]+$/.test(file) || !file.startsWith(`${name}.part`)) return null;
      const filePath = path.join(downloadsDir, file);
      if (!fs.existsSync(filePath)) return null;
      const size = fs.statSync(filePath).size;
      if (part.size && Number(part.size) !== size) return null;
      parts.push({ name: file, size });
      total += size;
    }
    if (meta.size && Number(meta.size) !== total) return null;
    return { name, size: total, parts, sha256: String(meta.sha256 || '') };
  } catch (error) {
    console.error(`[downloads] Не удалось прочитать ${metaFile}: ${error.message}`);
    return null;
  }
}

async function streamSplitDownload(res, downloadsDir, meta) {
  for (const part of meta.parts) {
    const stream = fs.createReadStream(path.join(downloadsDir, part.name));
    try {
      for await (const chunk of stream) {
        if (res.destroyed) return;
        if (!res.write(chunk)) {
          await new Promise((resolve, reject) => {
            const cleanup = () => {
              res.off('drain', onDrain);
              res.off('error', onError);
            };
            const onDrain = () => {
              cleanup();
              resolve();
            };
            const onError = (error) => {
              cleanup();
              reject(error);
            };
            res.once('drain', onDrain);
            res.once('error', onError);
          });
        }
      }
    } catch (error) {
      if (!res.destroyed) throw error;
      return;
    }
  }
  if (!res.destroyed) res.end();
}

function resolveInside(root, relative) {
  const clean = decodeURIComponent(relative).replace(/^[/\\]+/, '');
  const target = path.resolve(root, clean);
  const base = path.resolve(root);
  if (target !== base && !target.startsWith(base + path.sep)) return null;
  return target;
}

async function startServer(options = {}) {
  const dataDir = options.dataDir || process.env.COCOGRAMM_DATA || path.join(__dirname, '..', 'data');
  const webDir = options.webDir || path.join(__dirname, '..', 'web');
  const downloadsDir = options.downloadsDir || process.env.COCOGRAMM_DOWNLOADS || path.join(__dirname, '..', 'downloads');
  const databaseUrl = options.databaseUrl || process.env.DATABASE_URL || '';
  const desiredPort = options.port != null ? Number(options.port) : DEFAULT_PORT;
  const host = options.host || '0.0.0.0';

  const { store, media } = await openStorage({ dataDir, connectionString: databaseUrl });
  const db = store.db;
  const mediaDir = media.kind === 'disk' ? media.dir : '';
  const clients = new Map();
  const userSockets = new Map();
  const startedAt = now();
  const loginAttempts = new Map();

  // Чистим просроченные сессии и старые коды.
  for (const [token, session] of Object.entries(db.sessions)) {
    if (!session || !db.users.some((u) => u.id === session.userId) || now() - session.createdAt > SESSION_TTL) {
      delete db.sessions[token];
    }
  }
  db.challenges = (db.challenges || []).filter((c) => c && c.expiresAt > now() - 60 * 60 * 1000);


  const findUserById = (id) => db.users.find((u) => u.id === id) || null;
  const findUserByName = (name) =>
    db.users.find((u) => u.username.toLowerCase() === String(name || '').trim().toLowerCase()) || null;
  const findUserByEmail = (email) =>
    db.users.find((u) => u.email && u.email.toLowerCase() === String(email || '').trim().toLowerCase()) || null;
  const findChat = (id) => db.chats.find((c) => c.id === id) || null;
  const findMessage = (id) => db.messages.find((m) => m.id === id) || null;
  const chatMessages = (chatId) => db.messages.filter((m) => m.chatId === chatId).sort((a, b) => a.createdAt - b.createdAt);
  const isOnline = (userId) => (userSockets.get(userId)?.size || 0) > 0;
  let pushReady = false;

  function pushSubject() {
    const explicit = String(process.env.VAPID_SUBJECT || '').trim();
    if (explicit) return explicit;
    const publicUrl = String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
    if (/^https?:\/\//i.test(publicUrl)) return publicUrl;
    const mail = String(process.env.MAIL_FROM || '').trim();
    if (mailer.validEmail(mail)) return `mailto:${mail}`;
    return 'mailto:hello@cocogramm.app';
  }

  function initPush() {
    if (!webpush) return false;
    const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    let config = db.vapid && typeof db.vapid === 'object' ? db.vapid : null;

    if (envPublic && envPrivate) {
      config = { ...(config || {}), publicKey: envPublic, privateKey: envPrivate, subject: config?.subject || pushSubject() };
      db.vapid = config;
      store.saveSoon();
    } else if (!config?.publicKey || !config?.privateKey) {
      const keys = webpush.generateVAPIDKeys();
      config = { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: pushSubject(), createdAt: now() };
      db.vapid = config;
      store.saveSoon();
    }
    if (!config.subject) {
      config.subject = pushSubject();
      store.saveSoon();
    }
    try {
      webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
      pushReady = true;
    } catch (error) {
      pushReady = false;
      console.error(`[push] Не удалось включить Web Push: ${error.message}`);
    }
    return pushReady;
  }

  function requestUser(req) {
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const session = token ? db.sessions[token] : null;
    if (!session || now() - session.createdAt > SESSION_TTL) return null;
    const user = findUserById(session.userId);
    if (!user) return null;
    return { user, session, token };
  }

  async function readJsonBody(req, limit = 64 * 1024) {
    const raw = await readBody(req, limit);
    if (!raw.length) return {};
    try {
      return JSON.parse(raw.toString('utf8'));
    } catch (_) {
      throw Object.assign(new Error('Некорректный JSON'), { status: 400 });
    }
  }

  function normalizePushSubscription(body) {
    const source = body && body.subscription && typeof body.subscription === 'object' ? body.subscription : body;
    const endpoint = String(source?.endpoint || '').trim();
    const keys = source?.keys && typeof source.keys === 'object' ? source.keys : {};
    const p256dh = String(keys.p256dh || source?.p256dh || '').trim();
    const auth = String(keys.auth || source?.auth || '').trim();
    let parsed;
    try {
      parsed = new URL(endpoint);
    } catch (_) {
      parsed = null;
    }
    if (!parsed || parsed.protocol !== 'https:' || endpoint.length > 2048) {
      throw Object.assign(new Error('Некорректная подписка на уведомления'), { status: 400 });
    }
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{8,100}$/.test(auth)) {
      throw Object.assign(new Error('Некорректные ключи подписки'), { status: 400 });
    }
    return { endpoint, p256dh, auth };
  }

  async function sendPushToUser(userId, payload) {
    if (!pushReady) return { sent: 0, failed: 0 };
    const subscriptions = db.pushSubscriptions.filter((item) => item && item.userId === userId);
    if (!subscriptions.length) return { sent: 0, failed: 0 };

    let sent = 0;
    let failed = 0;
    let changed = false;
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            JSON.stringify(payload),
            { TTL: PUSH_TTL, urgency: 'high' },
          );
          subscription.lastUsedAt = now();
          subscription.lastError = 0;
          sent += 1;
          changed = true;
        } catch (error) {
          failed += 1;
          subscription.lastError = Number(error.statusCode) || 1;
          if (error.statusCode === 404 || error.statusCode === 410) {
            db.pushSubscriptions = db.pushSubscriptions.filter((item) => item !== subscription);
            changed = true;
          }
        }
      }),
    );
    if (changed) store.saveSoon();
    return { sent, failed };
  }

  function maybePushMessage(message, chat) {
    if (!pushReady || !message || message.kind === 'system' || !message.senderId) return;
    const sender = findUserById(message.senderId);
    if (!sender) return;
    const recipients = chat.memberIds.filter((id) => id !== message.senderId);
    if (!recipients.length) return;

    const gift = message.giftId ? getGift(message.giftId) : null;
    const attachments = message.attachments || [];
    let body = message.text || '';
    if (message.kind === 'gift') {
      body = `🎁 Подарок: ${gift?.name || 'сюрприз'}${body ? ` — ${body}` : ''}`;
    } else if (!body && attachments.length) {
      body = attachments[0].kind === 'image' ? '📷 Фотография' : `📎 ${attachments[0].name || 'Файл'}`;
    }
    body = body.slice(0, 180);
    if (!body) body = 'Новое сообщение';

    const title = chat.type === 'group'
      ? `${sender.name} · ${chat.title || 'Группа'}`
      : sender.name;
    const payload = {
      title,
      body,
      icon: '/assets/icon-192.png',
      badge: '/assets/icon-192.png',
      tag: `chat-${chat.id}`,
      renotify: true,
      data: {
        chatId: chat.id,
        messageId: message.id,
        url: `/?chat=${encodeURIComponent(chat.id)}`,
        at: now(),
      },
    };
    for (const userId of recipients) {
      sendPushToUser(userId, payload).catch((error) => {
        console.error(`[push] ${userId}: ${error.message}`);
      });
    }
  }

  initPush();

  function publicUser(user, viewerId) {
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      bio: user.bio || '',
      avatar: user.avatar || '',
      online: isOnline(user.id),
      lastSeen: user.lastSeen || 0,
      isAdmin: !!user.isAdmin,
      createdAt: user.createdAt,
      hasEmail: !!user.email,
      ...(viewerId === user.id
        ? {
            coins: user.coins,
            lastBonusAt: user.lastBonusAt || 0,
            redeemedPromos: user.redeemedPromos || [],
            email: user.email || '',
            emailVerified: !!user.emailVerified,
            devices: (user.devices || []).map((device) => ({
              id: device.id,
              name: device.name || 'Устройство',
              createdAt: device.createdAt || 0,
              lastSeenAt: device.lastSeenAt || 0,
            })),
          }
        : {}),
    };
  }

  function privateUser(user) {
    return publicUser(user, user.id);
  }

  function userBrief(user) {
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      avatar: user.avatar || '',
      online: isOnline(user.id),
    };
  }

  function giftRecordPublic(record) {
    const gift = getGift(record.giftId);
    const message = record.messageId ? findMessage(record.messageId) : null;
    return {
      id: record.id,
      giftId: record.giftId,
      gift: gift ? giftPublic(gift) : null,
      fromUserId: record.fromUserId,
      fromUser: userBrief(findUserById(record.fromUserId)),
      toUserId: record.toUserId,
      chatId: record.chatId,
      messageId: record.messageId,
      note: message && !message.deletedAt ? message.text || '' : '',
      price: record.price,
      createdAt: record.createdAt,
      convertedAt: record.convertedAt || 0,
    };
  }

  function lastMessagePreview(message) {
    if (!message) return null;
    if (message.deletedAt) {
      return { id: message.id, senderId: message.senderId, kind: 'deleted', text: 'Сообщение удалено', createdAt: message.createdAt };
    }
    if (message.kind === 'gift') {
      const gift = getGift(message.giftId);
      return {
        id: message.id,
        senderId: message.senderId,
        kind: 'gift',
        text: gift ? `Подарок: ${gift.name}` : 'Подарок',
        giftId: message.giftId,
        createdAt: message.createdAt,
      };
    }
    if (message.kind === 'system') {
      return { id: message.id, senderId: null, kind: 'system', text: message.text, createdAt: message.createdAt };
    }
    const attachments = message.attachments || [];
    let text = message.text || '';
    if (!text && attachments.length) {
      text = attachments[0].kind === 'image' ? 'Фотография' : `Файл: ${attachments[0].name || 'вложение'}`;
    }
    return {
      id: message.id,
      senderId: message.senderId,
      kind: attachments.some((a) => a.kind === 'image') ? 'photo' : 'text',
      text: text.slice(0, 90),
      createdAt: message.createdAt,
    };
  }

  function chatSummary(chat, viewerId) {
    const messages = chatMessages(chat.id);
    const last = messages.length ? messages[messages.length - 1] : null;
    const lastRead = chat.reads?.[viewerId] || 0;
    const unread = messages.filter((m) => m.senderId !== viewerId && !m.deletedAt && m.createdAt > lastRead).length;
    let title = chat.title || 'Чат';
    let avatar = chat.avatar || '';
    if (chat.type === 'dm') {
      const other = chat.memberIds.map(findUserById).find((u) => u && u.id !== viewerId);
      title = other ? other.name : 'Чат';
      avatar = other ? other.avatar || '' : '';
    }
    return {
      id: chat.id,
      type: chat.type,
      title,
      avatar,
      ownerId: chat.ownerId || null,
      memberIds: [...chat.memberIds],
      members: chat.memberIds.map((id) => {
        const u = findUserById(id);
        return u ? publicUser(u, viewerId) : null;
      }).filter(Boolean),
      createdAt: chat.createdAt,
      lastMessageAt: chat.lastMessageAt || chat.createdAt,
      reads: { ...(chat.reads || {}) },
      unread,
      lastMessage: lastMessagePreview(last),
    };
  }

  function projectMessage(message) {
    if (!message) return null;
    const reply = message.replyToId ? findMessage(message.replyToId) : null;
    const replySender = reply ? findUserById(reply.senderId) : null;
    const gift = message.giftId ? getGift(message.giftId) : null;
    return {
      id: message.id,
      chatId: message.chatId,
      senderId: message.senderId,
      kind: message.kind || 'text',
      text: message.deletedAt ? '' : message.text || '',
      attachments: message.deletedAt ? [] : message.attachments || [],
      replyToId: message.replyToId || null,
      reply: reply
        ? {
            id: reply.id,
            senderName: replySender ? replySender.name : 'Cocogramm',
            text: reply.deletedAt ? 'Сообщение удалено' : reply.kind === 'gift' ? '🎁 Подарок' : (reply.text || 'Вложение').slice(0, 120),
            kind: reply.kind || 'text',
          }
        : null,
      gift: gift && !message.deletedAt ? { ...giftPublic(gift), toUserId: message.giftTo || null } : null,
      reactions: message.deletedAt ? {} : (message.reactions || {}),
      editedAt: message.editedAt || 0,
      deletedAt: message.deletedAt || 0,
      createdAt: message.createdAt,
    };
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch (_) {
      json(res, 400, { error: 'Некорректный адрес' });
      return;
    }
    const pathname = url.pathname;
    const portNow = server.address()?.port || desiredPort;

    try {
      if (pathname === '/api/health') {
        json(res, 200, {
          ok: true,
          name: 'Cocogramm',
          version: VERSION,
          storage: store.kind,
          email: mailer.enabled(),
          push: pushReady,
        });
        return;
      }

      if (pathname === '/api/serverinfo') {
        json(res, 200, {
          ok: true,
          name: 'Cocogramm',
          version: VERSION,
          port: portNow,
          addresses: addresses(portNow),
          users: db.users.length,
          online: [...userSockets.keys()].filter((id) => isOnline(id)).length,
          gifts: GIFTS_PUBLIC.length,
          storage: store.kind,
          email: mailer.enabled(),
          push: pushReady,
          startedAt,
        });
        return;
      }

      if (pathname === '/api/push/config') {
        json(res, 200, {
          ok: true,
          enabled: pushReady,
          publicKey: db.vapid?.publicKey || '',
          subject: db.vapid?.subject || '',
        });
        return;
      }

      if (pathname === '/api/push/status') {
        const auth = requestUser(req);
        if (!auth) {
          json(res, 401, { error: 'Нужно войти в аккаунт' });
          return;
        }
        const count = db.pushSubscriptions.filter((item) => item.userId === auth.user.id).length;
        json(res, 200, {
          ok: true,
          enabled: pushReady,
          subscribed: count > 0,
          subscriptions: count,
          publicKey: db.vapid?.publicKey || '',
        });
        return;
      }

      if (pathname === '/api/push/subscribe' || pathname === '/api/push/unsubscribe') {
        if (req.method !== 'POST') {
          json(res, 405, { error: 'Нужен POST' });
          return;
        }
        const auth = requestUser(req);
        if (!auth) {
          json(res, 401, { error: 'Нужно войти в аккаунт' });
          return;
        }
        const body = await readJsonBody(req);
        if (pathname === '/api/push/unsubscribe') {
          const endpoint = String(body?.endpoint || body?.subscription?.endpoint || '').trim();
          const before = db.pushSubscriptions.length;
          db.pushSubscriptions = db.pushSubscriptions.filter(
            (item) => !(item.userId === auth.user.id && item.endpoint === endpoint),
          );
          if (db.pushSubscriptions.length !== before) store.saveSoon();
          json(res, 200, { ok: true });
          return;
        }
        if (!pushReady) {
          json(res, 503, { error: 'Push-уведомления пока недоступны на сервере' });
          return;
        }
        const sub = normalizePushSubscription(body);
        let record = db.pushSubscriptions.find((item) => item.endpoint === sub.endpoint);
        if (record) {
          record.userId = auth.user.id;
          record.p256dh = sub.p256dh;
          record.auth = sub.auth;
          record.userAgent = clampText(req.headers['user-agent'], 200);
          record.updatedAt = now();
        } else {
          record = {
            id: uuid(),
            userId: auth.user.id,
            endpoint: sub.endpoint,
            p256dh: sub.p256dh,
            auth: sub.auth,
            userAgent: clampText(req.headers['user-agent'], 200),
            createdAt: now(),
            updatedAt: now(),
            lastUsedAt: 0,
            lastError: 0,
          };
          db.pushSubscriptions.push(record);
        }
        const mine = db.pushSubscriptions
          .filter((item) => item.userId === auth.user.id)
          .sort((a, b) => (a.updatedAt || a.createdAt || 0) - (b.updatedAt || b.createdAt || 0));
        while (mine.length > MAX_PUSH_SUBSCRIPTIONS) {
          const old = mine.shift();
          db.pushSubscriptions = db.pushSubscriptions.filter((item) => item !== old);
        }
        store.saveSoon();
        json(res, 200, {
          ok: true,
          subscribed: true,
          subscriptions: db.pushSubscriptions.filter((item) => item.userId === auth.user.id).length,
        });
        return;
      }

      if (pathname === '/api/push/test') {
        if (req.method !== 'POST') {
          json(res, 405, { error: 'Нужен POST' });
          return;
        }
        const auth = requestUser(req);
        if (!auth) {
          json(res, 401, { error: 'Нужно войти в аккаунт' });
          return;
        }
        const result = await sendPushToUser(auth.user.id, {
          title: 'Cocogramm',
          body: 'Push-уведомления работают. Мы рядом 💕',
          icon: '/assets/icon-192.png',
          badge: '/assets/icon-192.png',
          tag: 'cocogramm-test',
          renotify: true,
          data: { url: '/', at: now(), test: true },
        });
        json(res, 200, { ok: result.sent > 0, ...result });
        return;
      }

      if (pathname === '/api/upload') {
        if (req.method !== 'POST') {
          json(res, 405, { error: 'Нужен POST' });
          return;
        }
        const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
        const session = db.sessions[token];
        const user = session ? findUserById(session.userId) : null;
        if (!user || now() - session.createdAt > SESSION_TTL) {
          json(res, 401, { error: 'Нужно войти в аккаунт' });
          return;
        }
        const kindRaw = url.searchParams.get('kind') || 'file';
        const kind = ['avatar', 'image', 'file'].includes(kindRaw) ? kindRaw : 'file';
        const originalName = escapeName(url.searchParams.get('name') || 'file');
        const mime = String(req.headers['content-type'] || 'application/octet-stream')
          .split(';')[0]
          .toLowerCase()
          .trim();
        const declaredLength = Number(req.headers['content-length'] || 0);
        if (declaredLength > MAX_UPLOAD) {
          json(res, 413, { error: 'Файл больше 25 МБ' });
          return;
        }

        const imageTypes = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
        let ext = path.extname(originalName).toLowerCase();
        if (kind === 'image' || kind === 'avatar') {
          if (!imageTypes[mime]) {
            json(res, 415, { error: 'Поддерживаются JPG, PNG, WEBP и GIF' });
            return;
          }
          ext = imageTypes[mime];
        } else if (!UPLOAD_EXTENSIONS.has(ext)) {
          ext = '.bin';
        }

        const body = await readBody(req, MAX_UPLOAD);
        if (!body.length) {
          json(res, 400, { error: 'Пустой файл' });
          return;
        }
        const saved = await media.put(body, ext, kind === 'file' ? 'application/octet-stream' : mime);
        json(res, 200, {
          path: `/media/${saved.name}`,
          name: originalName,
          size: body.length,
          mime: kind === 'file' ? 'application/octet-stream' : mime,
          kind: kind === 'avatar' ? 'image' : kind,
        });
        return;
      }

      if (pathname.startsWith('/media/')) {
        const filename = pathname.slice('/media/'.length);
        if (!/^[A-Za-z0-9._-]+$/.test(filename)) {
          json(res, 404, { error: 'Не найдено' });
          return;
        }
        const item = await media.get(filename);
        if (!item) {
          json(res, 404, { error: 'Не найдено' });
          return;
        }
        const ext = path.extname(filename).toLowerCase();
        const inline = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp3', '.wav', '.mp4', '.webm', '.pdf'].includes(ext);
        res.writeHead(200, {
          'Content-Type': item.mime || contentType(filename),
          'Content-Length': item.size,
          'Cache-Control': 'public, max-age=604800, immutable',
          'Content-Disposition': inline ? 'inline' : 'attachment',
        });
        if (req.method === 'HEAD') {
          res.end();
        } else {
          res.end(item.buffer);
        }
        return;
      }

      if (pathname === '/downloads' || pathname.startsWith('/downloads/')) {
        const rel = pathname.replace(/^\/downloads\/?/, '');
        if (!rel) {
          const files = fs.existsSync(downloadsDir)
            ? fs.readdirSync(downloadsDir, { withFileTypes: true })
              .filter((f) => f.isFile())
              .map((f) => f.name)
              .filter((name) => !/\.part\d+$/.test(name) && name !== 'Cocogramm.exe.json')
            : [];
          if (splitDownloadMeta(downloadsDir, 'Cocogramm.exe') && !files.includes('Cocogramm.exe')) {
            files.push('Cocogramm.exe');
          }
          json(res, 200, { files: files.sort() });
          return;
        }
        const virtual = splitDownloadMeta(downloadsDir, rel);
        if (virtual) {
          res.writeHead(200, {
            'Content-Type': 'application/vnd.microsoft.portable-executable',
            'Content-Length': virtual.size,
            'Cache-Control': 'no-cache',
            'Content-Disposition': `attachment; filename="${virtual.name.replace(/[^\w.\- ]/g, '_')}"`,
          });
          if (req.method === 'HEAD') res.end();
          else await streamSplitDownload(res, downloadsDir, virtual);
          return;
        }
        const filePath = resolveInside(downloadsDir, rel);
        if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
          json(res, 404, { error: 'Файл ещё не собран' });
          return;
        }
        const stat = fs.statSync(filePath);
        const ext = path.extname(filePath).toLowerCase();
        const download = ['.apk', '.exe', '.ipa', '.zip'].includes(ext);
        res.writeHead(200, {
          'Content-Type': contentType(filePath),
          'Content-Length': stat.size,
          'Cache-Control': 'no-cache',
          ...(download
            ? { 'Content-Disposition': `attachment; filename="${path.basename(filePath).replace(/[^\w.\- ]/g, '_')}"` }
            : {}),
        });
        if (req.method === 'HEAD') res.end();
        else fs.createReadStream(filePath).pipe(res);
        return;
      }

      // Статика мессенджера и сайта.
      let relative = pathname;
      if (relative === '/') relative = '/index.html';
      if (!path.extname(relative)) relative = `${relative.replace(/\/$/, '')}/index.html`;
      const filePath = resolveInside(webDir, relative);
      if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Cocogramm: страница не найдена');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const stat = fs.statSync(filePath);
      res.writeHead(200, {
        'Content-Type': contentType(filePath),
        'Content-Length': stat.size,
        // Оболочку приложения не кэшируем надолго: service worker должен
        // получать свежие js/css/html сразу после деплоя.
        'Cache-Control': ['.html', '.webmanifest', '.js', '.css'].includes(ext)
          ? 'no-cache'
          : 'public, max-age=86400',
        ...(ext === '.html'
          ? {
              'Content-Security-Policy':
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http: https:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' ws: wss: http: https:; object-src 'none'; base-uri 'self'; form-action 'self'",
            }
          : {}),
      });
      if (req.method === 'HEAD') {
        res.end();
      } else {
        fs.createReadStream(filePath).pipe(res);
      }
    } catch (error) {
      console.error('[http]', error);
      if (!res.headersSent) {
        json(res, error.status || 500, { error: error.status ? error.message : 'Внутренняя ошибка сервера' });
      } else {
        res.destroy();
      }
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 * 1024, clientTracking: true });

  function wsSend(ws, data) {
    if (!ws || ws.readyState !== ws.OPEN) return;
    try {
      ws.send(JSON.stringify(data));
    } catch (error) {
      console.error('[ws] send', error.message);
    }
  }

  function sendToUser(userId, data) {
    const sockets = userSockets.get(userId);
    if (!sockets) return;
    for (const ws of sockets) wsSend(ws, data);
  }

  function broadcastAll(data, exceptUserId = null) {
    for (const [ws, ctx] of clients) {
      if (ctx.user && ctx.user.id !== exceptUserId) wsSend(ws, data);
    }
  }

  function broadcastChat(chat, data) {
    for (const memberId of chat.memberIds) sendToUser(memberId, data);
  }

  function broadcastChatUpdate(chat) {
    for (const memberId of chat.memberIds) {
      sendToUser(memberId, { type: 'chat:update', chat: chatSummary(chat, memberId) });
    }
  }

  /* ---------- звонки: сигналинг ---------- */

  const activeCalls = new Map();

  function callTarget(chat, userId) {
    if (!chat || chat.type !== 'dm' || !Array.isArray(chat.memberIds)) return null;
    if (!chat.memberIds.includes(userId)) return null;
    return chat.memberIds.find((id) => id !== userId) || null;
  }

  function endCallsForUser(userId, reason = 'offline') {
    for (const [callId, call] of activeCalls) {
      if (call.callerId !== userId && call.calleeId !== userId) continue;
      activeCalls.delete(callId);
      const peerId = call.callerId === userId ? call.calleeId : call.callerId;
      sendToUser(peerId, { type: 'call:end', callId, reason });
    }
  }

  function broadcastPresence(user, online) {
    broadcastAll(
      {
        type: 'user:presence',
        userId: user.id,
        online,
        lastSeen: user.lastSeen || now(),
      },
      null,
    );
  }

  /* ---------- устройства и коды подтверждения ---------- */

  function normalizeDeviceId(value) {
    const id = String(value || '').trim();
    return /^[A-Za-z0-9_-]{6,120}$/.test(id) ? id : '';
  }

  function normalizeDeviceName(value) {
    return clampText(value, 80) || 'Новое устройство';
  }

  function rememberDevice(user, deviceId, deviceName) {
    if (!deviceId) return;
    user.devices = Array.isArray(user.devices) ? user.devices : [];
    const existing = user.devices.find((device) => device.id === deviceId);
    if (existing) {
      existing.lastSeenAt = now();
      if (deviceName) existing.name = normalizeDeviceName(deviceName);
    } else {
      user.devices.push({
        id: deviceId,
        name: normalizeDeviceName(deviceName),
        createdAt: now(),
        lastSeenAt: now(),
      });
    }
    user.devices.sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
    if (user.devices.length > 20) user.devices.length = 20;
  }

  function deviceKnown(user, deviceId) {
    return !!(deviceId && (user.devices || []).some((device) => device.id === deviceId));
  }

  function cleanupChallenges() {
    const cutoff = now() - 60 * 60 * 1000;
    db.challenges = (db.challenges || []).filter((challenge) => challenge && challenge.expiresAt > cutoff);
  }

  function challengeState(challenge, devCode = '') {
    return {
      challengeId: challenge.id,
      email: mailer.maskEmail(challenge.email),
      purpose: challenge.purpose,
      expiresIn: Math.max(0, Math.ceil((challenge.expiresAt - now()) / 1000)),
      resendIn: Math.max(0, Math.ceil((challenge.sentAt + CODE_RESEND - now()) / 1000)),
      attemptsLeft: Math.max(0, CODE_MAX_ATTEMPTS - (challenge.attempts || 0)),
      ...(devCode ? { devCode } : {}),
    };
  }

  function codeHash(code, salt) {
    return crypto.createHash('sha256').update(`${code}:${salt}`).digest('hex');
  }

  function makeChallenge({ user, email, purpose, deviceId, deviceName, pendingUser }) {
    cleanupChallenges();
    // Новый код отменяет предыдущий незавершённый для этого же аккаунта/регистрации.
    db.challenges = db.challenges.filter((challenge) => {
      if (user && challenge.userId === user.id && challenge.purpose === purpose) return false;
      if (!user && pendingUser && challenge.pendingUser && challenge.pendingUser.username === pendingUser.username) return false;
      return true;
    });

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const salt = crypto.randomBytes(16).toString('hex');
    const challenge = {
      id: uuid(),
      userId: user ? user.id : null,
      email: mailer.normalizeEmail(email),
      purpose,
      salt,
      codeHash: codeHash(code, salt),
      deviceId: normalizeDeviceId(deviceId),
      deviceName: normalizeDeviceName(deviceName),
      createdAt: now(),
      sentAt: now(),
      expiresAt: now() + CODE_TTL,
      attempts: 0,
      pendingUser: pendingUser || null,
    };
    db.challenges.push(challenge);
    store.saveSoon();
    return { challenge, code };
  }

  async function issueChallenge(options) {
    const email = mailer.normalizeEmail(options.email);
    const recent = (db.challenges || []).filter(
      (challenge) => challenge.email === email && now() - challenge.createdAt < 60 * 60 * 1000,
    );
    if (recent.length >= CODE_MAX_PER_HOUR) {
      const error = new Error('Слишком много кодов на эту почту. Попробуйте через час.');
      error.code = 'RATE_LIMIT';
      throw error;
    }

    const { challenge, code } = makeChallenge({ ...options, email });
    try {
      const result = await mailer.sendLoginCode(email, code, { purpose: options.purpose });
      return { challenge, devCode: result.devCode || '' };
    } catch (error) {
      db.challenges = db.challenges.filter((item) => item.id !== challenge.id);
      store.saveSoon();
      throw error;
    }
  }

  function findChallenge(id) {
    return (db.challenges || []).find((challenge) => challenge.id === String(id || '')) || null;
  }

  function removeChallenge(id) {
    db.challenges = (db.challenges || []).filter((challenge) => challenge.id !== id);
    store.saveSoon();
  }

  function checkChallengeCode(challenge, code) {
    if (!challenge) return { ok: false, error: 'Код устарел. Запросите новый.', expired: true };
    if (challenge.expiresAt < now()) {
      removeChallenge(challenge.id);
      return { ok: false, error: 'Код истёк. Запросите новый.', expired: true };
    }
    challenge.attempts = (challenge.attempts || 0) + 1;
    if (challenge.attempts > CODE_MAX_ATTEMPTS) {
      removeChallenge(challenge.id);
      return { ok: false, error: 'Слишком много попыток. Запросите новый код.', expired: true };
    }
    const incoming = codeHash(String(code || '').trim(), challenge.salt);
    const ok = incoming.length === challenge.codeHash.length && safeCompare(incoming, challenge.codeHash);
    if (!ok) {
      store.saveSoon();
      return {
        ok: false,
        error: `Неверный код. Осталось попыток: ${Math.max(0, CODE_MAX_ATTEMPTS - challenge.attempts)}.`,
        expired: false,
      };
    }
    return { ok: true, challenge };
  }

  function clearAuthTimer(ctx) {
    if (ctx?.authTimer) {
      clearTimeout(ctx.authTimer);
      ctx.authTimer = null;
    }
  }

  function startAuthTimer(ctx, ms = AUTH_CHALLENGE_TIMEOUT) {
    clearAuthTimer(ctx);
    ctx.authTimer = setTimeout(() => {
      if (!ctx.user) {
        try {
          ctx.ws.close(4001, 'Auth timeout');
        } catch (_) {
          /* ignore */
        }
      }
    }, ms);
    if (ctx.authTimer.unref) ctx.authTimer.unref();
  }

  function sendCodeRequired(ws, ctx, state) {
    startAuthTimer(ctx);
    wsSend(ws, { type: 'auth:code_required', ...state });
  }

  function loginAttemptKey(ws, login) {
    const ip = ws.ctx?.ip || 'unknown';
    return `${ip}:${String(login || '').toLowerCase()}`;
  }

  function noteLoginFailure(ws, login) {
    const key = loginAttemptKey(ws, login);
    const record = loginAttempts.get(key) || { count: 0, since: now() };
    if (now() - record.since > 10 * 60 * 1000) {
      record.count = 0;
      record.since = now();
    }
    record.count += 1;
    loginAttempts.set(key, record);
    return record.count;
  }

  function loginBlocked(ws, login) {
    const record = loginAttempts.get(loginAttemptKey(ws, login));
    if (!record) return false;
    if (now() - record.since > 10 * 60 * 1000) {
      loginAttempts.delete(loginAttemptKey(ws, login));
      return false;
    }
    return record.count >= 12;
  }

  function clearLoginFailures(ws, login) {
    loginAttempts.delete(loginAttemptKey(ws, login));
  }

  function createSession(user, device) {
    const token = crypto.randomBytes(32).toString('hex');
    db.sessions[token] = {
      userId: user.id,
      createdAt: now(),
      deviceId: device?.id || '',
      deviceName: device?.name || '',
    };
    rememberDevice(user, device?.id, device?.name);
    for (const [oldToken, session] of Object.entries(db.sessions)) {
      if (now() - session.createdAt > SESSION_TTL) delete db.sessions[oldToken];
    }
    store.saveSoon();
    return token;
  }

  function sendReady(ws, user) {
    const chats = db.chats
      .filter((chat) => chat.memberIds.includes(user.id))
      .map((chat) => chatSummary(chat, user.id))
      .sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0));
    const gifts = db.gifts
      .filter((g) => g.toUserId === user.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(giftRecordPublic);
    const portNow = server.address()?.port || desiredPort;
    wsSend(ws, {
      type: 'ready',
      me: privateUser(user),
      users: db.users.map((u) => publicUser(u, user.id)),
      chats,
      gifts,
      catalog: GIFTS_PUBLIC,
      server: {
        name: 'Cocogramm',
        version: VERSION,
        port: portNow,
        addresses: addresses(portNow),
        startedAt,
        storage: store.kind,
        email: mailer.enabled(),
      },
      serverTime: now(),
    });
  }

  function attachSocket(ws, user, token) {
    const ctx = clients.get(ws);
    if (!ctx) return;
    if (ctx.user && ctx.user.id !== user.id) detachSocket(ws, false);
    const wasOnline = isOnline(user.id);
    ctx.user = user;
    ctx.token = token;
    if (ctx.authTimer) {
      clearTimeout(ctx.authTimer);
      ctx.authTimer = null;
    }
    if (!userSockets.has(user.id)) userSockets.set(user.id, new Set());
    userSockets.get(user.id).add(ws);
    if (!wasOnline) {
      user.lastSeen = now();
      broadcastPresence(user, true);
    }
    sendReady(ws, user);
  }

  function detachSocket(ws, updatePresence = true) {
    const ctx = clients.get(ws);
    if (!ctx || !ctx.user) return;
    const user = ctx.user;
    const sockets = userSockets.get(user.id);
    if (sockets) {
      sockets.delete(ws);
      if (!sockets.size) userSockets.delete(user.id);
    }
    ctx.user = null;
    if (updatePresence && !isOnline(user.id)) {
      user.lastSeen = now();
      store.saveSoon();
      broadcastPresence(user, false);
    }
  }

  function makeMessage(chat, fields) {
    const message = {
      id: uuid(),
      chatId: chat.id,
      senderId: fields.senderId || null,
      kind: fields.kind || 'text',
      text: clampText(fields.text, MAX_GIFT_TEXT_MAX(fields.kind)),
      attachments: fields.attachments || [],
      replyToId: fields.replyToId || null,
      giftId: fields.giftId || null,
      giftTo: fields.giftTo || null,
      reactions: {},
      editedAt: 0,
      deletedAt: 0,
      createdAt: now(),
    };
    db.messages.push(message);
    chat.lastMessageAt = message.createdAt;
    if (message.senderId) {
      chat.reads = chat.reads || {};
      chat.reads[message.senderId] = message.createdAt;
    }
    store.saveSoon();
    const payload = { type: 'message:new', message: projectMessage(message) };
    broadcastChat(chat, payload);
    broadcastChatUpdate(chat);
    maybePushMessage(message, chat);
    return message;
  }

  function MAX_GIFT_TEXT_MAX(kind) {
    return kind === 'gift' ? 200 : MAX_MESSAGE;
  }

  function systemMessage(chat, text) {
    return makeMessage(chat, { kind: 'system', text, senderId: null });
  }

  function createDm(userA, userB) {
    const existing = db.chats.find(
      (c) => c.type === 'dm' && c.memberIds.length === 2 && c.memberIds.includes(userA.id) && c.memberIds.includes(userB.id),
    );
    if (existing) return { chat: existing, created: false };
    const chat = {
      id: uuid(),
      type: 'dm',
      title: '',
      avatar: '',
      ownerId: null,
      memberIds: [userA.id, userB.id],
      createdAt: now(),
      lastMessageAt: now(),
      reads: {},
    };
    db.chats.push(chat);
    store.saveSoon();
    return { chat, created: true };
  }

  function requireUser(ws, ctx) {
    if (!ctx.user) {
      wsSend(ws, { type: 'error', message: 'Сначала войдите в аккаунт' });
      return null;
    }
    return ctx.user;
  }

  function memberChat(chatId, userId) {
    const chat = findChat(chatId);
    if (!chat || !chat.memberIds.includes(userId)) return null;
    return chat;
  }

  const handlers = {
    async register(ws, msg, ctx) {
      if (ctx.user) return wsSend(ws, { type: 'error', message: 'Вы уже вошли' });
      const username = clampText(msg.username, 20).toLowerCase();
      const name = clampText(msg.name, 40);
      const email = mailer.normalizeEmail(msg.email);
      const password = String(msg.password || '');
      const deviceId = normalizeDeviceId(msg.deviceId);
      const deviceName = normalizeDeviceName(msg.deviceName);

      if (!/^[a-z0-9_]{3,20}$/.test(username)) {
        return wsSend(ws, { type: 'auth:error', message: 'Ник: 3–20 символов, латиница, цифры и _' });
      }
      if (name.length < 1) return wsSend(ws, { type: 'auth:error', message: 'Введите имя' });
      if (!mailer.validEmail(email)) {
        return wsSend(ws, { type: 'auth:error', message: 'Введите настоящую почту — на неё придёт код.' });
      }
      if (password.length < 6) return wsSend(ws, { type: 'auth:error', message: 'Пароль — минимум 6 символов' });
      if (findUserByName(username)) return wsSend(ws, { type: 'auth:error', message: 'Этот @ник уже занят' });
      if (findUserByEmail(email)) return wsSend(ws, { type: 'auth:error', message: 'Эта почта уже привязана к аккаунту' });

      const pendingSameEmail = (db.challenges || []).find(
        (challenge) =>
          challenge.pendingUser &&
          challenge.expiresAt > now() &&
          mailer.normalizeEmail(challenge.pendingUser.email) === email &&
          challenge.pendingUser.username !== username,
      );
      if (pendingSameEmail) {
        return wsSend(ws, { type: 'auth:error', message: 'На эту почту уже отправлен код. Завершите регистрацию.' });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const pendingUser = {
        id: uuid(),
        username,
        name,
        email,
        salt,
        hash: hubHash(password, salt),
        coins: START_COINS,
        createdAt: now(),
        lastSeen: now(),
        lastBonusAt: 0,
        redeemedPromos: [],
        isAdmin: db.users.length === 0,
      };

      try {
        const { challenge, devCode } = await issueChallenge({
          email,
          purpose: 'register',
          deviceId,
          deviceName,
          pendingUser,
        });
        sendCodeRequired(ws, ctx, challengeState(challenge, devCode));
      } catch (error) {
        wsSend(ws, { type: 'auth:error', message: error.message || 'Не удалось отправить код' });
      }
    },

    async login(ws, msg, ctx) {
      if (ctx.user) return wsSend(ws, { type: 'error', message: 'Вы уже вошли' });
      const login = clampText(msg.username, 120).toLowerCase().replace(/^@/, '');
      const password = String(msg.password || '');
      const deviceId = normalizeDeviceId(msg.deviceId);
      const deviceName = normalizeDeviceName(msg.deviceName);

      if (!login || !password) {
        return wsSend(ws, { type: 'auth:error', message: 'Введите ник или почту и пароль' });
      }
      if (loginBlocked(ws, login)) {
        return wsSend(ws, { type: 'auth:error', message: 'Слишком много попыток. Подождите 10 минут.' });
      }

      const user = login.includes('@') ? findUserByEmail(login) : findUserByName(login);
      if (!user || !safeCompare(user.hash, hubHash(password, user.salt))) {
        const failures = noteLoginFailure(ws, login);
        return wsSend(ws, {
          type: 'auth:error',
          message: failures >= 12 ? 'Слишком много попыток. Подождите 10 минут.' : 'Неверный ник или пароль',
        });
      }
      clearLoginFailures(ws, login);

      if (user.email && user.emailVerified) {
        if (deviceKnown(user, deviceId)) {
          const token = createSession(user, { id: deviceId, name: deviceName });
          wsSend(ws, { type: 'auth:ok', token });
          attachSocket(ws, user, token);
          return;
        }
        try {
          const { challenge, devCode } = await issueChallenge({
            user,
            email: user.email,
            purpose: 'login',
            deviceId,
            deviceName,
          });
          sendCodeRequired(ws, ctx, challengeState(challenge, devCode));
        } catch (error) {
          wsSend(ws, { type: 'auth:error', message: error.message || 'Не удалось отправить код' });
        }
        return;
      }

      // Старые аккаунты без почты: пускаем по паролю и предлагаем добавить почту.
      const token = createSession(user, { id: deviceId, name: deviceName });
      wsSend(ws, { type: 'auth:ok', token, needsEmail: !user.email });
      attachSocket(ws, user, token);
    },

    async 'auth:verify'(ws, msg, ctx) {
      if (ctx.user) return wsSend(ws, { type: 'error', message: 'Вы уже вошли' });
      const challenge = findChallenge(msg.challengeId);
      if (!challenge || !['register', 'login'].includes(challenge.purpose)) {
        return wsSend(ws, { type: 'auth:code_error', message: 'Код устарел. Войдите или зарегистрируйтесь снова.', expired: true });
      }
      const result = checkChallengeCode(challenge, String(msg.code || '').trim());
      if (!result.ok) {
        return wsSend(ws, { type: 'auth:code_error', message: result.error, expired: !!result.expired });
      }

      if (challenge.purpose === 'register') {
        const pending = challenge.pendingUser;
        if (!pending || !pending.username || findUserByName(pending.username) || findUserByEmail(challenge.email)) {
          removeChallenge(challenge.id);
          return wsSend(ws, {
            type: 'auth:code_error',
            message: 'Ник или почта уже заняты. Начните регистрацию заново.',
            expired: true,
          });
        }
        const user = {
          id: pending.id || uuid(),
          username: pending.username,
          name: pending.name,
          email: challenge.email,
          emailVerified: true,
          bio: '',
          avatar: '',
          salt: pending.salt,
          hash: pending.hash,
          coins: Number.isFinite(pending.coins) ? pending.coins : START_COINS,
          createdAt: pending.createdAt || now(),
          lastSeen: now(),
          lastBonusAt: 0,
          redeemedPromos: [],
          devices: [],
          isAdmin: db.users.length === 0,
        };
        db.users.push(user);
        removeChallenge(challenge.id);
        const token = createSession(user, { id: challenge.deviceId, name: challenge.deviceName });
        wsSend(ws, { type: 'auth:ok', token, isNew: true });
        attachSocket(ws, user, token);
        broadcastAll({ type: 'user:new', user: publicUser(user, null) }, user.id);
        return;
      }

      const user = findUserById(challenge.userId);
      if (!user) {
        removeChallenge(challenge.id);
        return wsSend(ws, { type: 'auth:code_error', message: 'Аккаунт не найден. Войдите снова.', expired: true });
      }
      user.email = challenge.email;
      user.emailVerified = true;
      removeChallenge(challenge.id);
      const token = createSession(user, { id: challenge.deviceId, name: challenge.deviceName });
      wsSend(ws, { type: 'auth:ok', token });
      attachSocket(ws, user, token);
    },

    async 'auth:resend'(ws, msg, ctx) {
      if (ctx.user) return wsSend(ws, { type: 'error', message: 'Вы уже вошли' });
      const challenge = findChallenge(msg.challengeId);
      if (!challenge || !['register', 'login'].includes(challenge.purpose)) {
        return wsSend(ws, { type: 'auth:code_error', message: 'Код устарел. Запросите новый при входе.', expired: true });
      }
      const wait = Math.ceil((challenge.sentAt + CODE_RESEND - now()) / 1000);
      if (wait > 0) {
        return wsSend(ws, { type: 'auth:code_error', message: `Новый код можно запросить через ${wait} с.`, retryIn: wait });
      }
      const user = challenge.userId ? findUserById(challenge.userId) : null;
      try {
        const { challenge: next, devCode } = await issueChallenge({
          user,
          email: challenge.email,
          purpose: challenge.purpose,
          deviceId: challenge.deviceId || msg.deviceId,
          deviceName: challenge.deviceName || msg.deviceName,
          pendingUser: challenge.pendingUser,
        });
        sendCodeRequired(ws, ctx, challengeState(next, devCode));
      } catch (error) {
        wsSend(ws, { type: 'auth:code_error', message: error.message || 'Не удалось отправить код' });
      }
    },

    auth(ws, msg, ctx) {
      if (ctx.user) return sendReady(ws, ctx.user);
      const token = String(msg.token || '');
      const session = db.sessions[token];
      if (!session || now() - session.createdAt > SESSION_TTL) {
        return wsSend(ws, { type: 'auth:error', message: 'Сессия истекла. Войдите снова.' });
      }
      const user = findUserById(session.userId);
      if (!user) return wsSend(ws, { type: 'auth:error', message: 'Аккаунт не найден' });
      wsSend(ws, { type: 'auth:ok', token, needsEmail: !user.email });
      attachSocket(ws, user, token);
    },

    async 'email:set'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const email = mailer.normalizeEmail(msg.email);
      if (!mailer.validEmail(email)) {
        return wsSend(ws, { type: 'email:code_error', message: 'Введите настоящую почту.' });
      }
      if (user.email && user.emailVerified && mailer.normalizeEmail(user.email) === email) {
        return wsSend(ws, { type: 'email:code_error', message: 'Эта почта уже подтверждена.' });
      }
      const other = findUserByEmail(email);
      if (other && other.id !== user.id) {
        return wsSend(ws, { type: 'email:code_error', message: 'Эта почта уже привязана к другому аккаунту.' });
      }
      const pending = (db.challenges || []).find(
        (challenge) =>
          challenge.expiresAt > now() &&
          challenge.purpose === 'email' &&
          challenge.userId !== user.id &&
          challenge.email === email,
      );
      if (pending) {
        return wsSend(ws, { type: 'email:code_error', message: 'На эту почту уже отправлен код.' });
      }
      try {
        const { challenge, devCode } = await issueChallenge({
          user,
          email,
          purpose: 'email',
          deviceId: msg.deviceId,
          deviceName: msg.deviceName,
        });
        wsSend(ws, {
          type: 'email:code_sent',
          ...challengeState(challenge, devCode),
        });
      } catch (error) {
        wsSend(ws, { type: 'email:code_error', message: error.message || 'Не удалось отправить код' });
      }
    },

    async 'email:verify'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const challenge = findChallenge(msg.challengeId);
      if (!challenge || challenge.purpose !== 'email' || challenge.userId !== user.id) {
        return wsSend(ws, { type: 'email:code_error', message: 'Код устарел. Запросите новый.', expired: true });
      }
      const result = checkChallengeCode(challenge, String(msg.code || '').trim());
      if (!result.ok) {
        return wsSend(ws, { type: 'email:code_error', message: result.error, expired: !!result.expired });
      }
      const other = findUserByEmail(challenge.email);
      if (other && other.id !== user.id) {
        removeChallenge(challenge.id);
        return wsSend(ws, { type: 'email:code_error', message: 'Эта почта уже занята.', expired: true });
      }
      user.email = challenge.email;
      user.emailVerified = true;
      removeChallenge(challenge.id);
      wsSend(ws, {
        type: 'email:verified',
        email: user.email,
        me: privateUser(user),
      });
      sendToUser(user.id, { type: 'me', me: privateUser(user) });
    },

    logout(ws, msg, ctx) {
      if (ctx.token) delete db.sessions[ctx.token];
      ctx.token = null;
      store.saveSoon();
      detachSocket(ws, true);
      wsSend(ws, { type: 'logout:ok' });
    },

    'user:search'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const q = clampText(msg.q, 40).toLowerCase();
      const results = db.users
        .filter((u) => u.id !== user.id && (!q || u.username.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)))
        .sort((a, b) => Number(isOnline(b.id)) - Number(isOnline(a.id)) || a.name.localeCompare(b.name, 'ru'))
        .slice(0, 40)
        .map((u) => publicUser(u, user.id));
      wsSend(ws, { type: 'user:search:result', users: results, q });
    },

    'me:update'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const name = clampText(msg.name, 40);
      if (name.length < 1) return wsSend(ws, { type: 'error', message: 'Имя не может быть пустым' });
      const bio = clampText(msg.bio, 140);
      const avatarRaw = String(msg.avatar || '');
      if (avatarRaw && !/^\/media\/[A-Za-z0-9._-]+$/.test(avatarRaw)) {
        return wsSend(ws, { type: 'error', message: 'Некорректный аватар' });
      }
      user.name = name;
      user.bio = bio;
      user.avatar = avatarRaw;
      store.saveSoon();
      broadcastAll({ type: 'user:update', user: publicUser(user, null) }, null);
      sendToUser(user.id, { type: 'me', me: privateUser(user) });
    },

    'chat:dm'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const other = findUserById(String(msg.userId || ''));
      if (!other || other.id === user.id) return wsSend(ws, { type: 'error', message: 'Пользователь не найден' });
      const { chat, created } = createDm(user, other);
      if (created) {
        for (const memberId of chat.memberIds) {
          sendToUser(memberId, { type: 'chat:new', chat: chatSummary(chat, memberId) });
        }
      }
      wsSend(ws, { type: 'chat:opened', chat: chatSummary(chat, user.id) });
    },

    'chat:createGroup'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const title = clampText(msg.title, 60);
      if (title.length < 1) return wsSend(ws, { type: 'error', message: 'Введите название группы' });
      const ids = [...new Set((Array.isArray(msg.memberIds) ? msg.memberIds : []).filter((id) => typeof id === 'string'))]
        .filter((id) => id !== user.id)
        .filter((id) => !!findUserById(id))
        .slice(0, 50);
      if (!ids.length) return wsSend(ws, { type: 'error', message: 'Добавьте хотя бы одного участника' });
      const chat = {
        id: uuid(),
        type: 'group',
        title,
        avatar: '',
        ownerId: user.id,
        memberIds: [user.id, ...ids],
        createdAt: now(),
        lastMessageAt: now(),
        reads: { [user.id]: now() },
      };
      db.chats.push(chat);
      store.saveSoon();
      for (const memberId of chat.memberIds) {
        sendToUser(memberId, { type: 'chat:new', chat: chatSummary(chat, memberId) });
      }
      systemMessage(chat, `${user.name} создал(а) группу «${title}»`);
      wsSend(ws, { type: 'chat:opened', chat: chatSummary(chat, user.id) });
    },

    'chat:edit'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const chat = memberChat(String(msg.chatId || ''), user.id);
      if (!chat || chat.type !== 'group') return wsSend(ws, { type: 'error', message: 'Группа не найдена' });
      const title = clampText(msg.title, 60);
      if (title.length < 1) return wsSend(ws, { type: 'error', message: 'Название не может быть пустым' });
      const avatarRaw = String(msg.avatar != null ? msg.avatar : chat.avatar || '');
      if (avatarRaw && !/^\/media\/[A-Za-z0-9._-]+$/.test(avatarRaw)) {
        return wsSend(ws, { type: 'error', message: 'Некорректный аватар группы' });
      }
      chat.title = title;
      chat.avatar = avatarRaw;
      store.saveSoon();
      broadcastChatUpdate(chat);
      systemMessage(chat, `${user.name} обновил(а) информацию о группе`);
    },

    'chat:addMembers'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const chat = memberChat(String(msg.chatId || ''), user.id);
      if (!chat || chat.type !== 'group') return wsSend(ws, { type: 'error', message: 'Группа не найдена' });
      const ids = [...new Set((Array.isArray(msg.memberIds) ? msg.memberIds : []).filter((id) => typeof id === 'string'))]
        .filter((id) => !chat.memberIds.includes(id) && !!findUserById(id))
        .slice(0, 40);
      if (!ids.length) return wsSend(ws, { type: 'error', message: 'Некого добавлять' });
      for (const id of ids) {
        chat.memberIds.push(id);
        chat.reads = chat.reads || {};
        chat.reads[id] = now();
        sendToUser(id, { type: 'chat:new', chat: chatSummary(chat, id) });
      }
      store.saveSoon();
      broadcastChatUpdate(chat);
      const names = ids.map((id) => findUserById(id)?.name || '—').join(', ');
      systemMessage(chat, `${user.name} добавил(а): ${names}`);
    },

    'chat:leave'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const chat = memberChat(String(msg.chatId || ''), user.id);
      if (!chat) return;
      if (chat.type !== 'group') return wsSend(ws, { type: 'error', message: 'Из личного чата нельзя выйти' });
      chat.memberIds = chat.memberIds.filter((id) => id !== user.id);
      if (chat.reads) delete chat.reads[user.id];
      if (!chat.memberIds.length) {
        db.chats = db.chats.filter((c) => c.id !== chat.id);
        db.messages = db.messages.filter((m) => m.chatId !== chat.id);
        db.gifts = db.gifts.filter((g) => g.chatId !== chat.id);
        store.saveSoon();
        wsSend(ws, { type: 'chat:left', chatId: chat.id });
        return;
      }
      if (chat.ownerId === user.id) chat.ownerId = chat.memberIds[0];
      store.saveSoon();
      wsSend(ws, { type: 'chat:left', chatId: chat.id });
      systemMessage(chat, `${user.name} покинул(а) группу`);
      broadcastChatUpdate(chat);
    },

    'messages:load'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const chat = memberChat(String(msg.chatId || ''), user.id);
      if (!chat) return wsSend(ws, { type: 'error', message: 'Чат не найден' });
      const limit = Math.min(Math.max(Number(msg.limit) || 50, 1), 100);
      const all = chatMessages(chat.id);
      let start = Math.max(0, all.length - limit);
      let end = all.length;
      if (msg.beforeId) {
        const idx = all.findIndex((m) => m.id === msg.beforeId);
        if (idx >= 0) {
          end = idx;
          start = Math.max(0, end - limit);
        }
      }
      const items = all.slice(start, end).map(projectMessage);
      wsSend(ws, {
        type: 'messages',
        chatId: chat.id,
        items,
        hasMore: start > 0,
        chat: chatSummary(chat, user.id),
      });
    },

    'message:send'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const chat = memberChat(String(msg.chatId || ''), user.id);
      if (!chat) return wsSend(ws, { type: 'error', message: 'Чат не найден' });
      const text = clampText(msg.text, MAX_MESSAGE);
      const rawAttachments = Array.isArray(msg.attachments) ? msg.attachments : [];
      const attachments = rawAttachments
        .slice(0, MAX_ATTACHMENTS)
        .map((a) => {
          const url = String(a?.path || a?.url || '');
          if (!/^\/media\/[A-Za-z0-9._-]+$/.test(url)) return null;
          const kind = a?.kind === 'image' ? 'image' : 'file';
          return {
            path: url,
            name: escapeName(a?.name || (kind === 'image' ? 'photo.jpg' : 'file')),
            size: Math.max(0, Number(a?.size) || 0),
            mime: clampText(a?.mime, 80),
            kind,
          };
        })
        .filter(Boolean);
      if (!text && !attachments.length) {
        return wsSend(ws, { type: 'error', message: 'Сообщение пустое' });
      }
      let replyToId = null;
      if (msg.replyToId) {
        const reply = findMessage(String(msg.replyToId));
        if (reply && reply.chatId === chat.id) replyToId = reply.id;
      }
      makeMessage(chat, { senderId: user.id, text, attachments, replyToId });
    },

    'message:edit'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const message = findMessage(String(msg.messageId || ''));
      if (!message || message.senderId !== user.id || message.kind === 'gift' || message.kind === 'system' || message.deletedAt) {
        return wsSend(ws, { type: 'error', message: 'Нельзя изменить это сообщение' });
      }
      const text = clampText(msg.text, MAX_MESSAGE);
      if (!text && !(message.attachments || []).length) {
        return wsSend(ws, { type: 'error', message: 'Сообщение не может быть пустым' });
      }
      message.text = text;
      message.editedAt = now();
      store.saveSoon();
      const chat = findChat(message.chatId);
      if (chat) broadcastChat(chat, { type: 'message:update', message: projectMessage(message) });
      if (chat) broadcastChatUpdate(chat);
    },

    'message:delete'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const message = findMessage(String(msg.messageId || ''));
      if (!message) return;
      const chat = memberChat(message.chatId, user.id);
      if (!chat) return wsSend(ws, { type: 'error', message: 'Чат не найден' });
      const canDelete = message.senderId === user.id || (chat.type === 'group' && chat.ownerId === user.id);
      if (!canDelete) return wsSend(ws, { type: 'error', message: 'Нельзя удалить это сообщение' });
      message.deletedAt = now();
      message.text = '';
      message.attachments = [];
      store.saveSoon();
      broadcastChat(chat, { type: 'message:update', message: projectMessage(message) });
      broadcastChatUpdate(chat);
    },

    'reaction:toggle'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const emoji = String(msg.emoji || '');
      if (!ALLOWED_REACTIONS.has(emoji)) return;
      const message = findMessage(String(msg.messageId || ''));
      if (!message || message.deletedAt) return;
      const chat = memberChat(message.chatId, user.id);
      if (!chat) return;
      message.reactions = message.reactions || {};
      const list = Array.isArray(message.reactions[emoji]) ? message.reactions[emoji] : [];
      if (list.includes(user.id)) message.reactions[emoji] = list.filter((id) => id !== user.id);
      else message.reactions[emoji] = [...list, user.id];
      if (!message.reactions[emoji].length) delete message.reactions[emoji];
      store.saveSoon();
      broadcastChat(chat, { type: 'message:update', message: projectMessage(message) });
    },

    'chat:read'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const chat = memberChat(String(msg.chatId || ''), user.id);
      if (!chat) return;
      const at = now();
      chat.reads = chat.reads || {};
      if ((chat.reads[user.id] || 0) >= at) return;
      chat.reads[user.id] = at;
      store.saveSoon();
      broadcastChat(chat, { type: 'read', chatId: chat.id, userId: user.id, at });
      broadcastChatUpdate(chat);
    },

    typing(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const chat = memberChat(String(msg.chatId || ''), user.id);
      if (!chat) return;
      for (const memberId of chat.memberIds) {
        if (memberId === user.id) continue;
        sendToUser(memberId, { type: 'typing', chatId: chat.id, userId: user.id, name: user.name });
      }
    },

    'gift:send'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const chat = memberChat(String(msg.chatId || ''), user.id);
      if (!chat) return wsSend(ws, { type: 'error', message: 'Чат не найден' });
      if (chat.type !== 'dm') return wsSend(ws, { type: 'error', message: 'Подарки отправляются в личных чатах' });
      const recipientId = chat.memberIds.find((id) => id !== user.id);
      const gift = getGift(String(msg.giftId || ''));
      if (!recipientId || !gift) return wsSend(ws, { type: 'error', message: 'Подарок недоступен' });
      if (user.coins < gift.price) {
        return wsSend(ws, { type: 'error', message: 'Не хватает монет. Загляните за ежедневным бонусом!' });
      }
      user.coins -= gift.price;
      const message = makeMessage(chat, {
        senderId: user.id,
        kind: 'gift',
        text: clampText(msg.text, 200),
        giftId: gift.id,
        giftTo: recipientId,
      });
      const record = {
        id: uuid(),
        giftId: gift.id,
        fromUserId: user.id,
        toUserId: recipientId,
        chatId: chat.id,
        messageId: message.id,
        price: gift.price,
        createdAt: now(),
        convertedAt: 0,
      };
      db.gifts.push(record);
      store.saveSoon();
      sendToUser(user.id, { type: 'coins', coins: user.coins, reason: 'gift', amount: -gift.price });
      sendToUser(recipientId, { type: 'gift:new', gift: giftRecordPublic(record) });
    },

    'gift:convert'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const record = db.gifts.find((g) => g.id === String(msg.giftId || ''));
      if (!record || record.toUserId !== user.id) return wsSend(ws, { type: 'error', message: 'Подарок не найден' });
      if (record.convertedAt) return wsSend(ws, { type: 'error', message: 'Подарок уже обменян' });
      const credit = Math.floor(record.price * 0.7);
      record.convertedAt = now();
      user.coins += credit;
      store.saveSoon();
      sendToUser(user.id, { type: 'coins', coins: user.coins, reason: 'convert', amount: credit });
      sendToUser(user.id, { type: 'gift:converted', gift: giftRecordPublic(record), credited: credit });
    },

    'bonus:claim'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const elapsed = now() - (user.lastBonusAt || 0);
      if (elapsed < BONUS_INTERVAL) {
        const wait = Math.ceil((BONUS_INTERVAL - elapsed) / 1000);
        return wsSend(ws, { type: 'error', message: `Бонус будет доступен через ${Math.ceil(wait / 3600)} ч.` });
      }
      user.lastBonusAt = now();
      user.coins += BONUS_AMOUNT;
      store.saveSoon();
      sendToUser(user.id, {
        type: 'coins',
        coins: user.coins,
        reason: 'bonus',
        amount: BONUS_AMOUNT,
        lastBonusAt: user.lastBonusAt,
      });
    },

    'promo:redeem'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const code = String(msg.code || '').trim().toUpperCase();
      if (!PROMOS[code]) return wsSend(ws, { type: 'error', message: 'Промокод не найден' });
      user.redeemedPromos = user.redeemedPromos || [];
      if (user.redeemedPromos.includes(code)) return wsSend(ws, { type: 'error', message: 'Этот промокод уже использован' });
      user.redeemedPromos.push(code);
      user.coins += PROMOS[code];
      store.saveSoon();
      sendToUser(user.id, {
        type: 'coins',
        coins: user.coins,
        reason: 'promo',
        amount: PROMOS[code],
        code,
        redeemedPromos: user.redeemedPromos,
      });
    },

    'call:invite'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const chat = findChat(String(msg.chatId || ''));
      const calleeId = callTarget(chat, user.id);
      if (!calleeId) return wsSend(ws, { type: 'call:error', message: 'Звонки доступны только в личном чате' });
      const callId = clampText(msg.callId, 64) || uuid();
      if (activeCalls.has(callId)) return;
      if (!isOnline(calleeId)) {
        return wsSend(ws, { type: 'call:unavailable', callId, message: 'Пользователь не в сети' });
      }
      for (const [oldId, old] of [...activeCalls]) {
        const mineOld = old.callerId === user.id || old.calleeId === user.id;
        if (!mineOld && (old.callerId === calleeId || old.calleeId === calleeId)) {
          return wsSend(ws, { type: 'call:busy', callId, message: 'Пользователь уже разговаривает' });
        }
      }
      for (const [oldId, old] of [...activeCalls]) {
        if (old.callerId !== user.id && old.calleeId !== user.id) continue;
        activeCalls.delete(oldId);
        if (old.timer) clearTimeout(old.timer);
        const oldPeer = old.callerId === user.id ? old.calleeId : old.callerId;
        sendToUser(oldPeer, { type: 'call:end', callId: oldId, reason: 'ended' });
      }
      const record = {
        callId,
        chatId: chat.id,
        callerId: user.id,
        calleeId,
        video: !!msg.video,
        accepted: false,
        createdAt: now(),
      };
      activeCalls.set(callId, record);
      record.timer = setTimeout(() => {
        if (!activeCalls.has(callId)) return;
        activeCalls.delete(callId);
        sendToUser(record.callerId, { type: 'call:end', callId, reason: 'timeout' });
        sendToUser(record.calleeId, { type: 'call:end', callId, reason: 'timeout' });
      }, 60000);
      if (record.timer.unref) record.timer.unref();
      sendToUser(calleeId, {
        type: 'call:incoming',
        callId,
        chatId: chat.id,
        video: record.video,
        from: publicUser(user, calleeId),
      });
    },

    'call:accept'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const call = activeCalls.get(String(msg.callId || ''));
      if (!call || call.calleeId !== user.id) {
        return wsSend(ws, { type: 'call:end', callId: String(msg.callId || ''), reason: 'missed' });
      }
      call.accepted = true;
      if (call.timer) clearTimeout(call.timer);
      call.timer = setTimeout(() => {
        if (!activeCalls.has(call.callId)) return;
        activeCalls.delete(call.callId);
        sendToUser(call.callerId, { type: 'call:end', callId: call.callId, reason: 'ended' });
        sendToUser(call.calleeId, { type: 'call:end', callId: call.callId, reason: 'ended' });
      }, 60 * 60 * 1000);
      if (call.timer.unref) call.timer.unref();
      sendToUser(call.callerId, { type: 'call:accepted', callId: call.callId });
      sendToUser(call.calleeId, { type: 'call:accepted', callId: call.callId });
    },

    'call:decline'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const call = activeCalls.get(String(msg.callId || ''));
      if (!call || (call.calleeId !== user.id && call.callerId !== user.id)) return;
      activeCalls.delete(call.callId);
      if (call.timer) clearTimeout(call.timer);
      const peerId = call.callerId === user.id ? call.calleeId : call.callerId;
      sendToUser(peerId, {
        type: 'call:declined',
        callId: call.callId,
        reason: call.accepted ? 'ended' : 'declined',
      });
    },

    'call:cancel'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const call = activeCalls.get(String(msg.callId || ''));
      if (!call || call.callerId !== user.id) return;
      activeCalls.delete(call.callId);
      if (call.timer) clearTimeout(call.timer);
      sendToUser(call.calleeId, { type: 'call:cancelled', callId: call.callId });
    },

    'call:end'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const call = activeCalls.get(String(msg.callId || ''));
      if (!call || (call.calleeId !== user.id && call.callerId !== user.id)) return;
      activeCalls.delete(call.callId);
      if (call.timer) clearTimeout(call.timer);
      const peerId = call.callerId === user.id ? call.calleeId : call.callerId;
      sendToUser(peerId, { type: 'call:end', callId: call.callId, reason: 'ended' });
    },

    'call:signal'(ws, msg, ctx) {
      const user = requireUser(ws, ctx);
      if (!user) return;
      const call = activeCalls.get(String(msg.callId || ''));
      if (!call || (call.calleeId !== user.id && call.callerId !== user.id)) return;
      const peerId = call.callerId === user.id ? call.calleeId : call.callerId;
      sendToUser(peerId, {
        type: 'call:signal',
        callId: call.callId,
        fromUserId: user.id,
        data: msg.data && typeof msg.data === 'object' ? msg.data : null,
      });
    },

    ping(ws) {
      wsSend(ws, { type: 'pong', at: now() });
    },
  };

  function armAuthTimeout(ws) {
    if (!ws.ctx) return;
    if (ws.ctx.authTimer) clearTimeout(ws.ctx.authTimer);
    ws.ctx.authTimer = setTimeout(() => {
      if (!ws.ctx.user) ws.close(4001, 'Auth timeout');
    }, AUTH_TIMEOUT);
    if (ws.ctx.authTimer.unref) ws.ctx.authTimer.unref();
  }

  wss.on('connection', (ws, req) => {
    ws.isAlive = true;
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    ws.ctx = {
      ws,
      user: null,
      token: null,
      authTimer: null,
      lastActionAt: 0,
      actionCount: 0,
      ip: forwarded || req.socket.remoteAddress || 'unknown',
    };
    clients.set(ws, ws.ctx);
    armAuthTimeout(ws);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      if (raw.length > 1024 * 1024) return;
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch (_) {
        return wsSend(ws, { type: 'error', message: 'Некорректный запрос' });
      }
      if (!msg || typeof msg.type !== 'string') return;
      const ctx = ws.ctx;
      // Пока идёт вход, продлеваем жизнь сокета: запрос на код может
      // выполняться несколько секунд, и соединение не должно закрыться.
      if (!ctx.user) armAuthTimeout(ws);
      // Очень простой лимит активности: не больше 60 событий в 10 секунд.
      const stamp = Date.now();
      if (stamp - ctx.lastActionAt > 10000) {
        ctx.lastActionAt = stamp;
        ctx.actionCount = 0;
      }
      ctx.actionCount += 1;
      if (ctx.actionCount > 80) return;
      if (['login', 'register', 'auth', 'auth:verify', 'auth:resend'].includes(msg.type) && !ctx.user) {
        // Эти обработчики не требуют авторизации.
      } else if (!ctx.user && msg.type !== 'ping') {
        return wsSend(ws, { type: 'auth:error', message: 'Войдите в аккаунт' });
      }
      const handler = handlers[msg.type];
      if (!handler) return;
      try {
        const result = handler(ws, msg, ctx);
        if (result && typeof result.catch === 'function') {
          result.catch((error) => {
            console.error(`[ws:${msg.type}]`, error);
            wsSend(ws, { type: 'error', message: 'Что-то пошло не так на сервере' });
          });
        }
      } catch (error) {
        console.error(`[ws:${msg.type}]`, error);
        wsSend(ws, { type: 'error', message: 'Что-то пошло не так на сервере' });
      }
    });

    ws.on('close', () => {
      clearTimeout(ws.ctx?.authTimer);
      const userId = ws.ctx?.user?.id || null;
      detachSocket(ws, true);
      clients.delete(ws);
      if (userId && !isOnline(userId)) endCallsForUser(userId, 'offline');
    });

    ws.on('error', (error) => {
      console.error('[ws]', error.message);
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch (_) {
        /* ignore */
      }
    }
  }, 30000);
  heartbeat.unref?.();

  const sessionsCleanup = setInterval(() => {
    let changed = false;
    for (const [token, session] of Object.entries(db.sessions)) {
      if (!session || now() - session.createdAt > SESSION_TTL) {
        delete db.sessions[token];
        changed = true;
      }
    }
    const beforeChallenges = (db.challenges || []).length;
    cleanupChallenges();
    if ((db.challenges || []).length !== beforeChallenges) changed = true;
    if (changed) store.saveSoon();
  }, 60 * 60 * 1000);
  sessionsCleanup.unref?.();

  async function close() {
    clearInterval(heartbeat);
    clearInterval(sessionsCleanup);
    for (const ws of wss.clients) {
      try {
        ws.close(1001, 'Server shutdown');
      } catch (_) {
        /* ignore */
      }
    }
    await new Promise((resolve) => {
      wss.close(() => resolve());
      server.close(() => resolve());
      setTimeout(resolve, 500);
    });
    await store.close();
  }

  // Слушаем порт; если занят — пробуем следующие (для Electron).
  const port = await new Promise((resolve, reject) => {
    let attempt = 0;
    const tryListen = () => {
      const candidate = desiredPort === 0 ? 0 : desiredPort + attempt;
      const onError = (error) => {
        if (error.code === 'EADDRINUSE' && desiredPort !== 0 && attempt < 10) {
          attempt += 1;
          server.removeListener('error', onError);
          setTimeout(tryListen, 50);
        } else {
          reject(error);
        }
      };
      server.once('error', onError);
      server.listen(candidate, host, () => {
        server.removeListener('error', onError);
        resolve(server.address().port);
      });
    };
    tryListen();
  });

  return {
    server,
    wss,
    store,
    media,
    port,
    host,
    dataDir,
    mediaDir,
    webDir,
    downloadsDir,
    storage: store.kind,
    email: mailer.enabled(),
    urls: addresses(port),
    close,
  };
}

if (require.main === module) {
  let running = null;
  startServer()
    .then((info) => {
      running = info;
      console.log('');
      console.log('  🌸  Cocogramm server');
      if (info.storage === 'postgres') {
        console.log(`  Адрес:     ${info.urls[0] || `http://localhost:${info.port}`}`);
      } else {
        console.log(`  Локально:  http://localhost:${info.port}`);
        for (const url of info.urls.filter((u) => !u.includes('localhost'))) {
          console.log(`  В сети:    ${url}`);
        }
      }
      console.log(`  Данные:    ${info.dataDir}`);
      console.log(`  Хранилище: ${info.storage === 'postgres' ? 'Postgres (Neon)' : 'JSON на диске'}`);
      console.log(`  Почта:     ${info.email ? 'Brevo подключён' : 'не настроена (коды в консоли)'}`);
      console.log('  Остановить: Ctrl+C');
      console.log('');
    })
    .catch((error) => {
      console.error('[cocogramm] Не удалось запустить сервер:', error.message);
      process.exit(1);
    });

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    try {
      if (running) await running.close();
    } catch (_) {
      /* ignore */
    }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { startServer, VERSION };

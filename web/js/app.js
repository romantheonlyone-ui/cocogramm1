import { icon, applyIcons } from './icons.js';

/* ============================================================
   Cocogramm — client
   ============================================================ */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const isNative = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());

const KEYS = {
  token: 'cocogramm.token',
  server: 'cocogramm.server',
  device: 'cocogramm.device',
  challenge: 'cocogramm.challenge',
  theme: 'cocogramm.theme',
  sound: 'cocogramm.sound',
  welcomed: 'cocogramm.welcomed',
};

const DEFAULT_NATIVE_SERVER = 'https://cocogramm-pink-2026.onrender.com';

const storage = {
  get(key, fallback = '') {
    try {
      const value = localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch (_) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (_) {
      /* ignore */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch (_) {
      /* ignore */
    }
  },
};

function getDeviceId() {
  let id = storage.get(KEYS.device, '');
  if (!/^[A-Za-z0-9_-]{6,120}$/.test(id)) {
    id = (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, '');
    storage.set(KEYS.device, id);
  }
  return id;
}

function deviceLabel() {
  const ua = navigator.userAgent || '';
  if (isNative) {
    if (/Android/i.test(ua)) return 'Приложение Android';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'Приложение iPhone';
    return 'Приложение Cocogramm';
  }
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
      : /Firefox\//.test(ua) ? 'Firefox'
        : /Chrome\//.test(ua) ? 'Chrome'
          : /Safari\//.test(ua) ? 'Safari'
            : 'Браузер';
  const os = /Windows/i.test(ua) ? 'Windows'
    : /Android/i.test(ua) ? 'Android'
      : /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
        : /Mac OS/i.test(ua) ? 'macOS'
          : /Linux/i.test(ua) ? 'Linux'
            : 'устройство';
  return `${browser} · ${os}`;
}

function validEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  return email.length >= 5 && email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function saveChallenge(challenge) {
  if (!challenge) {
    storage.remove(KEYS.challenge);
    return;
  }
  try {
    storage.set(KEYS.challenge, JSON.stringify(challenge));
  } catch (_) {
    /* ignore */
  }
}

function readSavedChallenge() {
  try {
    const challenge = JSON.parse(storage.get(KEYS.challenge, '') || 'null');
    if (!challenge || !challenge.id || !challenge.email) return null;
    if (challenge.expiresAt && challenge.expiresAt < Date.now()) {
      storage.remove(KEYS.challenge);
      return null;
    }
    return challenge;
  } catch (_) {
    return null;
  }
}

const EMOJIS = [
  '😀', '😁', '😂', '🤣', '😊', '🥰', '😍', '😘',
  '😗', '😙', '😚', '😋', '😛', '😜', '🤪', '😝',
  '🤗', '🤭', '🤫', '🤔', '🥺', '😢', '😭', '😤',
  '😡', '🤬', '🥳', '🤩', '😎', '🤓', '🧐', '😴',
  '💖', '💗', '💓', '💞', '💕', '💘', '💝', '❤️',
  '🌹', '🌸', '🌺', '🌷', '🌻', '🌼', '🍓', '🍒',
  '🌷', '🍫', '🎂', '🧸', '💎', '👑', '🎁', '🎀',
  '✨', '🔥', '👍', '👏', '🙏', '💯', '🎉', '🥂',
];

const REACTION_EMOJIS = ['❤️', '🔥', '😂', '👍', '🥰', '😮', '🎉', '🌸'];

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #ff6aae, #ff9bc8)',
  'linear-gradient(135deg, #ff8f70, #ffc0a6)',
  'linear-gradient(135deg, #b18cff, #e1c8ff)',
  'linear-gradient(135deg, #ffb35c, #ffd89a)',
  'linear-gradient(135deg, #53d2b0, #b7f3e1)',
  'linear-gradient(135deg, #7eb6ff, #c3dcff)',
  'linear-gradient(135deg, #ff7a9e, #ffb6c9)',
  'linear-gradient(135deg, #d18aff, #ffb3e6)',
];

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

const giftWashes = {
  common: ['#ffe9f3', '#ffd3e5'],
  rare: ['#f2e7ff', '#e3d0ff'],
  epic: ['#fff0d8', '#ffdfb0'],
  legendary: ['#ffe3ee', '#ffc0db'],
};

const state = {
  apiBase: '',
  serverInfo: null,
  token: storage.get(KEYS.token, ''),
  me: null,
  users: new Map(),
  chats: new Map(),
  gifts: [],
  catalog: [],
  messages: new Map(),
  hasMore: new Map(),
  loadRequests: new Map(),
  loadingMore: new Set(),
  activeChatId: null,
  sideTab: 'chats',
  search: '',
  typing: new Map(),
  newBelow: new Map(),
  connected: false,
  connecting: false,
  authed: false,
  authMode: 'login',
  authPending: false,
  authChallenge: null,
  codePending: false,
  authNeedsEmail: false,
  emailChallenge: null,
  emailPending: false,
  emailFlow: false,
  reconnectAttempts: 0,
  reconnectTimer: null,
  serverLabelTimer: null,
  pending: { files: [], replyTo: null, edit: null },
  sendBusy: false,
  theme: storage.get(KEYS.theme, 'light') === 'dark' ? 'dark' : 'light',
  sound: storage.get(KEYS.sound, '1') !== '0',
  modal: null,
  shop: { recipientChatId: null, view: 'grid', giftId: null },
  pendingGiftUserId: null,
  typingSentAt: 0,
  socketGeneration: 0,
  online: navigator.onLine,
  push: { config: null, status: null, busy: false },
  call: null,
};

let ws = null;
let audioCtx = null;
let els = {};
let typingTimer = null;
let codeTimer = null;

/* ---------- helpers ---------- */

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function hashString(value) {
  const str = String(value || '');
  let h = 0;
  for (let i = 0; i < str.length; i += 1) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function gradientFor(id) {
  return AVATAR_GRADIENTS[hashString(id) % AVATAR_GRADIENTS.length];
}

function initials(name) {
  const clean = String(name || '?').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return [...parts[0]].slice(0, 2).join('').toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function plural(n, forms) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

function fmtTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function fmtDayLabel(ts) {
  const date = new Date(ts);
  const today = startOfDay(new Date());
  const day = startOfDay(date);
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return `${date.getDate()} ${MONTHS[date.getMonth()]}${sameYear ? '' : ` ${date.getFullYear()}`}`;
}

function fmtListTime(ts) {
  if (!ts) return '';
  const date = new Date(ts);
  const today = startOfDay(new Date());
  const day = startOfDay(date);
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return fmtTime(ts);
  if (diff === 1) return 'Вчера';
  if (diff > 1 && diff < 7) return date.toLocaleDateString('ru-RU', { weekday: 'short' });
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

function fmtDate(ts) {
  if (!ts) return '';
  const date = new Date(ts);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function fmtLastSeen(ts) {
  if (!ts) return 'не в сети';
  const date = new Date(ts);
  const today = startOfDay(new Date());
  const day = startOfDay(date);
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return `не в сети · ${fmtTime(ts)}`;
  if (diff === 1) return `не в сети · вчера`;
  return `не в сети · ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

function fmtBytes(size) {
  const n = Number(size) || 0;
  if (n < 1024) return `${n} Б`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} КБ`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} МБ`;
}

function debounce(fn, wait = 200) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function normalizeServer(input) {
  let value = String(input || '').trim();
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    if (!url.port && url.protocol === 'http:') url.port = '8787';
    url.pathname = url.pathname.replace(/\/+$/, '');
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch (_) {
    return '';
  }
}

function apiUrl(pathname) {
  return `${state.apiBase.replace(/\/$/, '')}${pathname}`;
}

function mediaUrl(pathname) {
  if (!pathname) return '';
  if (/^https?:\/\//i.test(pathname)) return pathname;
  return apiUrl(pathname);
}

function wsUrl() {
  const url = new URL(state.apiBase);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws';
  url.search = '';
  url.hash = '';
  return url.toString();
}

function avatarHtml(entity, cls = 'avatar-md', options = {}) {
  const name = entity?.name || entity?.title || '?';
  const avatar = entity?.avatar || '';
  const online = options.online ?? entity?.online;
  const gradient = gradientFor(entity?.id || name);
  return `<span class="avatar ${cls}${options.ring ? ' avatar-ring' : ''}" style="background:${gradient}">${
    avatar ? `<img src="${esc(mediaUrl(avatar))}" alt="">` : esc(initials(name))
  }${online ? '<span class="online-dot"></span>' : ''}</span>`;
}

function userById(id) {
  return state.users.get(id) || null;
}

function senderName(id) {
  const user = userById(id);
  return user ? user.name : 'Cocogramm';
}

function otherMember(chat) {
  if (!chat || chat.type !== 'dm' || !state.me) return null;
  const id = chat.memberIds.find((memberId) => memberId !== state.me.id);
  return userById(id);
}

function chatTitle(chat) {
  if (!chat) return '';
  if (chat.type === 'dm') {
    const other = otherMember(chat);
    return other ? other.name : chat.title || 'Чат';
  }
  return chat.title || 'Группа';
}

function chatEntity(chat) {
  if (!chat) return { id: 'unknown', name: 'Чат' };
  if (chat.type === 'dm') {
    const other = otherMember(chat);
    return other ? { ...other, id: other.id, name: other.name, avatar: other.avatar } : { id: chat.id, name: chat.title || 'Чат', avatar: chat.avatar };
  }
  return { id: chat.id, name: chat.title || 'Группа', avatar: chat.avatar };
}

function lastPreview(message) {
  if (!message) return { text: 'Нет сообщений', kind: 'none' };
  if (message.kind === 'deleted') return { text: 'Сообщение удалено', kind: 'deleted' };
  if (message.kind === 'gift') return { text: message.text || 'Подарок', kind: 'gift' };
  if (message.kind === 'system') return { text: message.text, kind: 'system' };
  if (message.kind === 'photo' || (message.text || '').startsWith('Фотография')) {
    return { text: message.text || 'Фотография', kind: 'photo' };
  }
  return { text: message.text || 'Сообщение', kind: 'text' };
}

function senderColor(id) {
  const palette = ['#e24387', '#9b62e8', '#e18125', '#2ca58d', '#d151a8', '#4a86db', '#b76a17', '#8a5bd4'];
  return palette[hashString(id) % palette.length];
}

function messagePreviewText(message) {
  if (!message) return '';
  if (message.kind === 'gift') {
    const gift = message.gift || state.catalog.find((g) => g.id === message.giftId);
    return `🎁 ${gift ? gift.name : 'Подарок'}${message.text ? ` · ${message.text}` : ''}`;
  }
  if (message.kind === 'system') return message.text;
  const attachments = message.attachments || [];
  const image = attachments.find((a) => a.kind === 'image');
  const text = message.text || '';
  if (text) return text;
  if (image) return '📷 Фотография';
  if (attachments.length) return `📎 ${attachments[0].name || 'Файл'}`;
  return 'Сообщение';
}

function safeGiftArt(gift) {
  const art = gift?.art || '';
  if (/^assets\/gifts\/[a-z0-9-]+\.svg$/i.test(art)) return art;
  return 'assets/gifts/rose.svg';
}

function giftArt(gift) {
  return safeGiftArt(gift);
}

function setTheme(theme, persist = true) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = state.theme;
  if (persist) storage.set(KEYS.theme, state.theme);
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#160a11' : '#ff4f9a');
}

function setModalOpenClass(open) {
  document.body.classList.toggle('modal-open', open);
}

/* ---------- toasts / sound / confetti ---------- */

function toast(message, type = '', iconName = 'sparkles') {
  if (!message) return;
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.innerHTML = `${icon(iconName, 17)}<span>${esc(message)}</span>`;
  els.toasts.append(node);
  const timer = setTimeout(() => {
    node.style.opacity = '0';
    node.style.transform = 'translateY(6px)';
    setTimeout(() => node.remove(), 220);
  }, 4200);
  node.addEventListener('click', () => {
    clearTimeout(timer);
    node.remove();
  });
}

function ensureAudio() {
  if (!state.sound) return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch (_) {
    return null;
  }
}

function playChime(kind = 'message') {
  if (!state.sound) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = kind === 'gift' ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 880];
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = now + index * 0.085;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(kind === 'gift' ? 0.06 : 0.038, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  } catch (_) {
    /* ignore */
  }
}

function spawnConfetti(count = 60, target = null) {
  const root = target || els.confetti;
  if (!root) return;
  const pieces = ['💖', '🌸', '✨', '🎀', '💗', '🌷', '💫'];
  for (let i = 0; i < count; i += 1) {
    const node = document.createElement('span');
    node.className = 'confetti-piece';
    node.textContent = pieces[Math.floor(Math.random() * pieces.length)];
    node.style.left = `${Math.random() * 100}%`;
    node.style.fontSize = `${12 + Math.random() * 20}px`;
    node.style.animationDuration = `${2.2 + Math.random() * 2}s`;
    node.style.animationDelay = `${Math.random() * 0.6}s`;
    node.style.setProperty('--drift', `${(Math.random() - 0.5) * 240}px`);
    node.style.setProperty('--spin', `${(Math.random() - 0.5) * 720}deg`);
    root.append(node);
    setTimeout(() => node.remove(), 4600);
  }
}

function copyText(text, successMessage = 'Скопировано') {
  const finish = () => toast(successMessage, 'success', 'copy');
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(String(text)).then(finish).catch(() => fallbackCopy(text, finish));
  } else {
    fallbackCopy(text, finish);
  }
}

function fallbackCopy(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = String(text);
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    done();
  } catch (_) {
    toast('Не удалось скопировать', 'error');
  }
}

function scrollToBottom(behavior = 'auto') {
  const scroller = els.messagesScroll;
  if (!scroller) return;
  scroller.scrollTo({ top: scroller.scrollHeight, behavior });
  state.newBelow.set(state.activeChatId, 0);
  updateScrollWidgets();
}

function isNearBottom(threshold = 130) {
  const el = els.messagesScroll;
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight < threshold;
}

function updateTitle() {
  if (!state.me) {
    document.title = 'Cocogramm';
    return;
  }
  const unread = [...state.chats.values()].reduce((sum, chat) => sum + (chat.id === state.activeChatId ? 0 : Number(chat.unread) || 0), 0);
  document.title = unread > 0 ? `(${unread > 99 ? '99+' : unread}) Cocogramm` : 'Cocogramm';
  els.unreadTotal.textContent = unread > 99 ? '99+' : String(unread);
  els.unreadTotal.classList.toggle('hidden', unread === 0);
  const total = unread;
  if (window.cocogrammDesktop?.setBadge) {
    try { window.cocogrammDesktop.setBadge(unread); } catch (_) { /* ignore */ }
  }
  if (els.scrollBadge && state.activeChatId) {
    const below = state.newBelow.get(state.activeChatId) || 0;
    els.scrollBadge.textContent = below > 99 ? '99+' : String(below);
    els.scrollBadge.classList.toggle('hidden', below === 0);
  }
  void total;
}

/* ---------- DOM cache ---------- */

function cacheEls() {
  els = {
    authScreen: $('#auth-screen'),
    authForm: $('#auth-form'),
    authNameField: $('#auth-name-field'),
    authName: $('#auth-name'),
    authEmailField: $('#auth-email-field'),
    authEmail: $('#auth-email'),
    authEmailHint: $('#auth-email-hint'),
    authUsernameLabel: $('#auth-username-label'),
    authUsername: $('#auth-username'),
    authPassword: $('#auth-password'),
    authError: $('#auth-error'),
    authSubmit: $('#auth-submit'),
    authTitle: $('#auth-title'),
    authSubtitle: $('#auth-subtitle'),
    authSwitch: $('#auth-switch'),
    authSwitchBtn: $('#auth-switch-btn'),
    authServerLabel: $('#auth-server-label'),
    authServer: $('.auth-server'),
    passwordToggle: $('#password-toggle'),
    codeScreen: $('#code-screen'),
    codeForm: $('#code-form'),
    codeInput: $('#code-input'),
    codeError: $('#code-error'),
    codeSubmit: $('#code-submit'),
    codeBack: $('#code-back'),
    codeResend: $('#code-resend'),
    codeTimer: $('#code-timer'),
    codeEmail: $('#code-email'),
    codeTitle: $('#code-title'),
    codeSubtitle: $('#code-subtitle'),
    codeDevHint: $('#code-dev-hint'),
    messenger: $('#messenger'),
    sideAvatar: $('#side-avatar'),
    sideName: $('#side-name'),
    sideUsername: $('#side-username'),
    unreadTotal: $('#unread-total'),
    balanceMini: $('#balance-mini'),
    sideSearch: $('#side-search'),
    searchClear: $('#search-clear'),
    sideScroll: $('#side-scroll'),
    chatsList: $('#chats-list'),
    peopleList: $('#people-list'),
    listEmpty: $('#list-empty'),
    sideTabs: $$('.side-tab'),
    emptyChat: $('#empty-chat'),
    activeChat: $('#active-chat'),
    chatAvatar: $('#chat-avatar'),
    chatTitle: $('#chat-title'),
    chatSubtitle: $('#chat-subtitle'),
    chatGiftBtn: $('#chat-gift-btn'),
    chatCallBtn: $('#chat-call-btn'),
    chatVideoBtn: $('#chat-video-btn'),
    callOverlay: $('#call-overlay'),
    callRemoteVideo: $('#call-remote-video'),
    callLocalVideo: $('#call-local-video'),
    callAvatar: $('#call-avatar'),
    callName: $('#call-name'),
    callSubtitle: $('#call-subtitle'),
    callStatus: $('#call-status'),
    callTimer: $('#call-timer'),
    callActions: $('#call-actions'),
    offlineBanner: $('#offline-banner'),
    messagesScroll: $('#messages-scroll'),
    messagesList: $('#messages-list'),
    loadMore: $('#load-more'),
    typingRow: $('#typing-row'),
    typingText: $('#typing-text'),
    scrollBottom: $('#scroll-bottom'),
    scrollBadge: $('#scroll-badge'),
    replyBar: $('#reply-bar'),
    replyName: $('#reply-name'),
    replyText: $('#reply-text'),
    replyCancel: $('#reply-cancel'),
    attachTray: $('#attach-tray'),
    messageInput: $('#message-input'),
    sendBtn: $('#send-btn'),
    fileInput: $('#file-input'),
    emojiPicker: $('#emoji-picker'),
    emojiBtn: $('#emoji-btn'),
    modalRoot: $('#modal-root'),
    toasts: $('#toasts'),
    confetti: $('#confetti'),
    giftOverlay: $('#gift-overlay'),
  };
}

/* ---------- screens ---------- */

function hideAllScreens() {
  els.authScreen.classList.add('hidden');
  els.codeScreen.classList.add('hidden');
  els.messenger.classList.add('hidden');
}

function showAuth() {
  clearCodeTimer();
  hideAllScreens();
  els.authScreen.classList.remove('hidden');
  updateAuthUI();
  updateServerLabel();
}

function showCodeScreen(challenge = state.authChallenge, options = {}) {
  if (!challenge || !challenge.id) {
    showAuth();
    return;
  }
  state.authChallenge = challenge;
  hideAllScreens();
  els.codeScreen.classList.remove('hidden');
  els.codeEmail.textContent = challenge.email || 'почту';
  els.codeTitle.textContent = challenge.purpose === 'register' ? 'Подтвердите почту' : 'Подтвердите вход';
  els.codeError.classList.add('hidden');
  els.codeError.textContent = '';
  els.codeInput.value = '';
  setCodePending(false);
  if (challenge.devCode) {
    els.codeDevHint.textContent = `Тестовый режим: код ${challenge.devCode}`;
    els.codeDevHint.classList.remove('hidden');
  } else {
    els.codeDevHint.classList.add('hidden');
    els.codeDevHint.textContent = '';
  }
  startCodeTimer();
  if (options.focus !== false) setTimeout(() => els.codeInput.focus(), 250);
}

function showMessenger() {
  hideAllScreens();
  clearCodeTimer();
  els.messenger.classList.remove('hidden');
}

/* ---------- connection status ---------- */

function updateServerLabel() {
  if (!els.authServerLabel) return;
  let label = 'Cocogramm';
  if (state.connected) {
    label += state.serverInfo?.users
      ? ` · ${state.serverInfo.users} ${plural(state.serverInfo.users, ['пользователь', 'пользователя', 'пользователей'])}`
      : ' · на связи';
  } else {
    label = 'Подключение к Cocogramm…';
  }
  els.authServerLabel.textContent = label;
  els.authServer?.classList.toggle('offline', !state.connected);
}

function updateAuthUI() {
  if (!els.authSubmit) return;
  const isLogin = state.authMode === 'login';
  const connected = state.connected;
  els.authNameField.classList.toggle('hidden', isLogin);
  els.authEmailField.classList.toggle('hidden', isLogin);
  els.authEmailHint.classList.toggle('hidden', isLogin);
  els.authName.required = !isLogin;
  els.authEmail.required = !isLogin;
  els.authUsername.maxLength = isLogin ? 120 : 20;
  els.authUsername.placeholder = isLogin ? 'pink_love или you@example.com' : 'pink_love';
  els.authUsernameLabel.textContent = isLogin ? 'Ник или почта' : 'Ник';
  els.authPassword.autocomplete = isLogin ? 'current-password' : 'new-password';
  els.authTitle.textContent = isLogin ? 'С возвращением 💕' : 'Давайте знакомиться 🌸';
  els.authSubtitle.textContent = isLogin
    ? 'Войдите по нику или почте. Новое устройство подтвердим кодом из письма.'
    : 'Создайте аккаунт. Пришлём код на почту — как в Telegram, только письмом.';
  els.authSubmit.innerHTML = state.authPending
    ? '<span class="spin-ring"></span> Секундочку…'
    : isLogin
      ? 'Войти'
      : 'Создать аккаунт';
  els.authSubmit.disabled = state.authPending || !connected;
  els.authSwitch.innerHTML = isLogin
    ? 'Нет аккаунта? <button type="button" id="auth-switch-inner">Зарегистрироваться</button>'
    : 'Уже есть аккаунт? <button type="button" id="auth-switch-inner">Войти</button>';
  $$('.auth-tab').forEach((tab) => {
    const active = tab.dataset.authMode === state.authMode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  if (!connected && !state.authPending) {
    els.authSubmit.title = 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
  } else {
    els.authSubmit.removeAttribute('title');
  }
}

function setAuthMode(mode) {
  state.authMode = mode === 'register' ? 'register' : 'login';
  els.authError.classList.add('hidden');
  els.authError.textContent = '';
  updateAuthUI();
}

function showAuthError(message) {
  els.authError.textContent = message || 'Что-то пошло не так';
  els.authError.classList.remove('hidden');
}

function setAuthPending(pending) {
  state.authPending = pending;
  updateAuthUI();
}

function resetAuthPending() {
  if (state.authPending) setAuthPending(false);
}

function updateConnectionUI() {
  if (!els.offlineBanner) return;
  els.offlineBanner.classList.toggle('hidden', !(state.authed && !state.connected));
  if (!state.authed) updateAuthUI();
  updateServerLabel();
  if (!state.connected) {
    setAuthPending(false);
    setCodePending(false);
    resetSendButton();
  }
}

/* ---------- websocket ---------- */

function send(message) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    toast('Нет связи с сервером. Проверяем соединение…', 'error', 'wifi');
    scheduleReconnect(true);
    return false;
  }
  try {
    ws.send(JSON.stringify(message));
    return true;
  } catch (_) {
    toast('Не удалось отправить запрос', 'error');
    return false;
  }
}

function connectSocket() {
  if (!state.apiBase) return;
  clearTimeout(state.reconnectTimer);
  state.reconnectTimer = null;
  const generation = ++state.socketGeneration;
  if (ws) {
    try {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      ws.close();
    } catch (_) {
      /* ignore */
    }
    ws = null;
  }
  state.connecting = true;
  updateAuthUI();
  let socket;
  try {
    socket = new WebSocket(wsUrl());
  } catch (error) {
    state.connecting = false;
    toast('Некорректный адрес сервера', 'error');
    return;
  }
  ws = socket;
  const connectTimeout = setTimeout(() => {
    if (generation === state.socketGeneration && socket.readyState === WebSocket.CONNECTING) {
      try {
        socket.close();
      } catch (_) {
        /* ignore */
      }
    }
  }, 9000);

  socket.onopen = () => {
    clearTimeout(connectTimeout);
    if (generation !== state.socketGeneration) return;
    state.connected = true;
    state.connecting = false;
    state.reconnectAttempts = 0;
    state.online = navigator.onLine;
    updateConnectionUI();
    if (state.token) {
      send({ type: 'auth', token: state.token });
    }
    if (state.authPending) updateAuthUI();
    if (state.me && state.authed && state.activeChatId) {
      // После реконнекта сервер пришлёт ready и мы перезагрузим историю.
    }
  };

  socket.onmessage = (event) => {
    if (generation !== state.socketGeneration) return;
    let message;
    try {
      message = JSON.parse(event.data);
    } catch (_) {
      return;
    }
    handleEvent(message);
  };

  socket.onerror = () => {
    /* onclose сообщит подробности */
  };

  socket.onclose = () => {
    clearTimeout(connectTimeout);
    if (generation !== state.socketGeneration) return;
    const wasPending = state.authPending || state.codePending || state.emailPending;
    state.connected = false;
    state.connecting = false;
    if (state.call) finishCall('Связь с сервером прервалась');
    updateConnectionUI();
    if (wasPending) toast('Связь прервалась. Попробуйте ещё раз.', 'error', 'wifi');
    scheduleReconnect();
  };
}

function scheduleReconnect(immediate = false) {
  if (!state.apiBase || !navigator.onLine) return;
  if (state.reconnectTimer) return;
  const delay = immediate ? 200 : Math.min(1000 * 2 ** Math.min(state.reconnectAttempts, 4), 10000);
  state.reconnectAttempts += 1;
  state.reconnectTimer = setTimeout(() => {
    state.reconnectTimer = null;
    connectSocket();
  }, delay);
}

async function fetchServerInfo() {
  if (!state.apiBase) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(apiUrl('/api/serverinfo'), { signal: controller.signal, cache: 'no-store' });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    if (data && data.name === 'Cocogramm') {
      state.serverInfo = data;
      updateServerLabel();
    }
    return data;
  } catch (_) {
    return null;
  }
}

/* ---------- boot ---------- */

function init() {
  cacheEls();
  applyIcons();
  setTheme(state.theme, false);
  buildEmojiPicker();
  bindEvents();
  if (window.cocogrammDesktop?.onOpenChat) {
    window.cocogrammDesktop.onOpenChat((chatId) => handleNotificationOpen(chatId));
  }

  if (isNative) {
    const configured = normalizeServer(window.COCOGRAMM_SERVER || '');
    const saved = normalizeServer(storage.get(KEYS.server, ''));
    state.apiBase = configured || saved || DEFAULT_NATIVE_SERVER;
    // Старый адрес из локальной версии больше не нужен: сервер теперь в облаке.
    if (saved && saved !== state.apiBase) storage.remove(KEYS.server);
    if (!configured && !saved) storage.set(KEYS.server, state.apiBase);
  } else {
    state.apiBase = location.origin;
    storage.remove(KEYS.server);
  }

  const savedChallenge = readSavedChallenge();
  if (savedChallenge) {
    state.authChallenge = savedChallenge;
    showCodeScreen(savedChallenge, { focus: false });
  } else {
    showAuth();
  }
  updateServerLabel();
  fetchServerInfo();
  connectSocket();
  if (!state.token) setAuthPending(false);
  registerServiceWorker();
}

function registerServiceWorker() {
  if (isNative || !('serviceWorker' in navigator)) return;
  if (!/^https?:$/.test(location.protocol)) return;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'open-chat' && event.data.chatId) {
      handleNotificationOpen(event.data.chatId);
    }
  });
}

/* ---------- web push ---------- */

function isElectronApp() {
  return /Electron/i.test(navigator.userAgent || '');
}

function isIosDevice() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalonePwa() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    navigator.standalone === true;
}

function webPushSupported() {
  if (isNative || isElectronApp()) return false;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function urlBase64ToUint8Array(base64) {
  const clean = String(base64 || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean.padEnd(Math.ceil(clean.length / 4) * 4, '=');
  const raw = atob(padded);
  return Uint8Array.from([...raw].map((ch) => ch.charCodeAt(0)));
}

async function loadPushConfig(force = false) {
  if (!force && state.push.config) return state.push.config;
  try {
    const response = await fetch(apiUrl('/api/push/config'), { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.push.config = await response.json();
  } catch (_) {
    state.push.config = { enabled: false, publicKey: '', error: 'network' };
  }
  return state.push.config;
}

async function serviceWorkerRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.ready;
  } catch (_) {
    return null;
  }
}

async function currentPushSubscription() {
  const registration = await serviceWorkerRegistration();
  if (!registration) return null;
  try {
    return await registration.pushManager.getSubscription();
  } catch (_) {
    return null;
  }
}

async function subscribeToPush({ requestPermission = false } = {}) {
  if (!webPushSupported()) return { state: 'unsupported' };
  const config = await loadPushConfig();
  if (!config?.enabled || !config.publicKey) return { state: 'disabled' };

  let permission = Notification.permission;
  if (permission === 'default') {
    if (!requestPermission) return { state: 'permission' };
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') return { state: 'denied' };

  const registration = await serviceWorkerRegistration();
  if (!registration) return { state: 'unsupported' };
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.publicKey),
    });
  }
  const response = await fetch(apiUrl('/api/push/subscribe'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${state.token}`,
    },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Не удалось сохранить подписку');
  }
  state.push.status = { ...(state.push.status || {}), enabled: true, subscribed: true, subscriptions: 1 };
  return { state: 'subscribed', subscription };
}

async function unsubscribeFromPush(token = state.token) {
  if (!token || !webPushSupported()) return;
  try {
    const subscription = await currentPushSubscription();
    if (!subscription) return;
    await fetch(apiUrl('/api/push/unsubscribe'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
  } catch (_) {
    /* ignore */
  }
}

async function refreshPushStatus() {
  if (!webPushSupported()) {
    state.push.status = { supported: false };
    return state.push.status;
  }
  try {
    const response = await fetch(apiUrl('/api/push/status'), {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${state.token}` },
    });
    if (response.ok) {
      state.push.status = { supported: true, ...(await response.json()) };
      return state.push.status;
    }
  } catch (_) {
    /* ignore */
  }
  state.push.status = { supported: true, enabled: !!state.push.config?.enabled, unknown: true };
  return state.push.status;
}

async function testPushNotification() {
  if (!state.token) return;
  const response = await fetch(apiUrl('/api/push/test'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${state.token}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.sent) throw new Error(data.error || 'Не удалось отправить тестовое уведомление');
  toast('Тестовое уведомление отправлено', 'success', 'bell');
}

function pushStatusText() {
  if (isElectronApp()) return 'Работают, пока Cocogramm открыт или свёрнут в трей';
  if (isNative) {
    if (isIosDevice()) return 'В IPA нужен сайт, установленный на экран «Домой»';
    return 'В APK уведомления работают, пока приложение открыто';
  }
  if (!webPushSupported()) return 'Этот браузер не поддерживает push';
  if (isIosDevice() && !isStandalonePwa()) return 'Установите сайт на экран «Домой» — так работают push в iOS 16.4+';
  if (Notification.permission === 'denied') return 'Запрещены в настройках браузера';
  if (state.push.status?.subscribed) return 'Придут, даже когда Cocogramm закрыт';
  if (Notification.permission === 'granted') return 'Разрешение есть, завершаем подписку…';
  return 'Новые сообщения и подарки, даже когда приложение закрыто';
}

function pushActionHtml() {
  if (isElectronApp()) return '<span class="badge mint">Включены</span>';
  if (isNative || !webPushSupported()) return '<span class="badge">Недоступно</span>';
  if (isIosDevice() && !isStandalonePwa()) {
    return '<button type="button" class="btn btn-soft" style="height:32px;font-size:11px" data-install-help>Как включить</button>';
  }
  if (Notification.permission === 'denied') return '<span class="badge">Запрещены</span>';
  if (state.push.status?.subscribed) {
    return '<button type="button" class="btn btn-soft" style="height:32px;font-size:11px" data-test-push>Проверить</button>';
  }
  return '<button type="button" class="btn btn-soft" style="height:32px;font-size:11px" data-enable-push>Включить</button>';
}

async function refreshPushSettings() {
  if (!state.token || !els.modalRoot) return;
  const hint = $('#push-hint', els.modalRoot);
  const action = $('#push-action', els.modalRoot);
  if (!hint || !action) return;
  await refreshPushStatus();
  hint.textContent = pushStatusText();
  action.innerHTML = pushActionHtml();
  const enable = $('[data-enable-push]', els.modalRoot);
  if (enable) enable.addEventListener('click', enablePushFromSettings);
  const test = $('[data-test-push]', els.modalRoot);
  if (test) test.addEventListener('click', testPushFromSettings);
  const installHelp = $('[data-install-help]', els.modalRoot);
  if (installHelp && action.contains(installHelp)) installHelp.addEventListener('click', () => openInstallHelp());
}

async function enablePushFromSettings(event) {
  const button = event?.currentTarget;
  if (button) button.disabled = true;
  if (state.push.busy) return;
  state.push.busy = true;
  try {
    const result = await subscribeToPush({ requestPermission: true });
    if (result.state === 'subscribed') toast('Push-уведомления включены', 'success', 'bell');
    else if (result.state === 'denied') toast('Уведомления не разрешены. Откройте настройки браузера.', 'error', 'bell-off');
    else if (result.state === 'disabled') toast('Сервер пока не поддерживает push', 'error', 'bell-off');
    else if (result.state === 'unsupported') toast('Этот браузер не поддерживает push', 'error', 'bell-off');
  } catch (error) {
    toast(error.message || 'Не удалось включить уведомления', 'error', 'bell-off');
  } finally {
    state.push.busy = false;
    if (button) button.disabled = false;
    refreshPushSettings();
  }
}

async function testPushFromSettings(event) {
  const button = event?.currentTarget;
  if (button) button.disabled = true;
  try {
    await testPushNotification();
  } catch (error) {
    toast(error.message || 'Не удалось отправить тест', 'error', 'bell-off');
  } finally {
    if (button) button.disabled = false;
  }
}

function handleNotificationOpen(chatId) {
  if (!chatId) return;
  if (!state.authed || !state.chats.has(chatId)) {
    state.pendingChatOpen = chatId;
    return;
  }
  openChat(chatId);
}

function openRequestedChatFromUrl() {
  const requested = state.pendingChatOpen || new URLSearchParams(location.search).get('chat');
  if (!requested) return false;
  state.pendingChatOpen = null;
  if (!state.chats.has(requested)) return false;
  openChat(requested);
  try {
    const url = new URL(location.href);
    url.searchParams.delete('chat');
    history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch (_) {
    /* ignore */
  }
  return true;
}

/* ---------- auth flow ---------- */

function submitAuth(event) {
  event?.preventDefault();
  if (state.authPending) return;
  els.authError.classList.add('hidden');
  if (!state.connected) {
    toast('Сервер ещё не на связи. Подождите пару секунд и попробуйте снова.', 'error', 'wifi');
    scheduleReconnect(true);
    return;
  }
  const isLogin = state.authMode === 'login';
  const loginValue = els.authUsername.value.trim().toLowerCase();
  const password = els.authPassword.value;
  const name = els.authName.value.trim();
  const email = els.authEmail.value.trim().toLowerCase();

  if (isLogin) {
    if (!loginValue) {
      showAuthError('Введите ник или почту.');
      els.authUsername.focus();
      return;
    }
    if (loginValue.includes('@') && !validEmail(loginValue)) {
      showAuthError('Похоже, в почте опечатка.');
      els.authUsername.focus();
      return;
    }
    if (!loginValue.includes('@') && !/^[a-z0-9_]{3,20}$/.test(loginValue)) {
      showAuthError('Ник: 3–20 символов, латиница, цифры и _. Или введите почту.');
      els.authUsername.focus();
      return;
    }
  } else {
    if (!/^[a-z0-9_]{3,20}$/.test(loginValue)) {
      showAuthError('Ник: 3–20 символов, латиница, цифры и _.');
      els.authUsername.focus();
      return;
    }
    if (!validEmail(email)) {
      showAuthError('Введите настоящую почту — на неё придёт код.');
      els.authEmail.focus();
      return;
    }
    if (!name) {
      showAuthError('Напишите, как вас зовут.');
      els.authName.focus();
      return;
    }
  }
  if (password.length < 6) {
    showAuthError('Пароль должен быть не короче 6 символов.');
    els.authPassword.focus();
    return;
  }

  setAuthPending(true);
  const ok = send({
    type: isLogin ? 'login' : 'register',
    username: loginValue,
    password,
    name,
    email: isLogin ? '' : email,
    deviceId: getDeviceId(),
    deviceName: deviceLabel(),
  });
  if (!ok) setAuthPending(false);
}

function finishAuthSuccess(token) {
  if (!token) return;
  state.token = token;
  storage.set(KEYS.token, token);
  state.authChallenge = null;
  saveChallenge(null);
  clearCodeTimer();
  setAuthPending(true);
}

function handleAuthFailure(message) {
  resetAuthPending();
  if (!state.authed) {
    state.authChallenge = null;
    saveChallenge(null);
    clearCodeTimer();
    showAuth();
  }
  if (state.authed) {
    // Сессия больше не действительна.
    storage.remove(KEYS.token);
    state.token = '';
    state.authed = false;
    state.me = null;
    showAuth();
  }
  showAuthError(message || 'Не удалось войти');
}

function logout() {
  const oldToken = state.token;
  if (state.token) send({ type: 'logout' });
  unsubscribeFromPush(oldToken).catch(() => {});
  storage.remove(KEYS.token);
  state.token = '';
  state.authChallenge = null;
  state.codePending = false;
  saveChallenge(null);
  clearCodeTimer();
  state.authed = false;
  state.me = null;
  state.activeChatId = null;
  state.users.clear();
  state.chats.clear();
  state.messages.clear();
  state.hasMore.clear();
  state.loadRequests.clear();
  state.gifts = [];
  state.catalog = [];
  state.typing.clear();
  state.newBelow.clear();
  closeModal();
  hideGiftOverlay();
  els.authUsername.value = '';
  els.authPassword.value = '';
  els.authName.value = '';
  els.authEmail.value = '';
  els.codeInput.value = '';
  els.authError.classList.add('hidden');
  els.codeError.classList.add('hidden');
  els.messenger.classList.remove('chat-open');
  showAuth();
  updateAuthUI();
  updateTitle();
  if (ws) {
    try {
      ws.close();
    } catch (_) {
      /* ignore */
    }
  }
  setTimeout(() => {
    if (!state.connected) connectSocket();
  }, 350);
}

/* ---------- подтверждение почты ---------- */

function clearCodeTimer() {
  if (codeTimer) {
    clearInterval(codeTimer);
    codeTimer = null;
  }
}

function setCodePending(pending) {
  state.codePending = !!pending;
  if (!els.codeSubmit) return;
  els.codeSubmit.disabled = !!pending;
  els.codeSubmit.innerHTML = pending
    ? '<span class="spin-ring"></span> Проверяем…'
    : 'Подтвердить';
  els.codeInput.disabled = !!pending;
}

function updateCodeTimer() {
  if (!els.codeTimer) return;
  const challenge = state.authChallenge;
  if (!challenge) {
    els.codeTimer.textContent = '';
    els.codeResend.disabled = false;
    return;
  }
  const wait = Math.max(0, Math.ceil((challenge.resendAt - Date.now()) / 1000));
  els.codeResend.disabled = wait > 0 || state.codePending;
  els.codeTimer.textContent = wait > 0 ? ` · через ${wait} с` : '';
  if (challenge.expiresAt && challenge.expiresAt < Date.now()) {
    els.codeTimer.textContent = ' · код истёк';
    els.codeResend.disabled = false;
  }
}

function startCodeTimer() {
  clearCodeTimer();
  updateCodeTimer();
  codeTimer = setInterval(updateCodeTimer, 1000);
}

function showCodeError(message) {
  if (!els.codeError) return;
  els.codeError.textContent = message || 'Не удалось подтвердить код';
  els.codeError.classList.remove('hidden');
}

function receiveChallenge(message) {
  const challenge = {
    id: message.challengeId,
    email: message.email || '',
    purpose: message.purpose || 'login',
    devCode: message.devCode || '',
    expiresAt: Date.now() + (Number(message.expiresIn) || 600) * 1000,
    resendAt: Date.now() + (Number(message.resendIn) || 0) * 1000,
  };
  state.authPending = false;
  state.authChallenge = challenge;
  saveChallenge(challenge);
  showCodeScreen(challenge);
  if (challenge.devCode) console.info('[Cocogramm] Тестовый код из письма:', challenge.devCode);
}

function submitCode(event) {
  event?.preventDefault();
  if (state.codePending) return;
  const challenge = state.authChallenge;
  if (!challenge) {
    showAuth();
    return;
  }
  if (!state.connected) {
    toast('Нет связи с сервером. Подождите пару секунд.', 'error', 'wifi');
    scheduleReconnect(true);
    return;
  }
  const code = els.codeInput.value.replace(/\D/g, '').slice(0, 6);
  els.codeInput.value = code;
  if (code.length !== 6) {
    showCodeError('Введите 6 цифр из письма.');
    els.codeInput.focus();
    return;
  }
  els.codeError.classList.add('hidden');
  setCodePending(true);
  const ok = send({
    type: 'auth:verify',
    challengeId: challenge.id,
    code,
    deviceId: getDeviceId(),
    deviceName: deviceLabel(),
  });
  if (!ok) setCodePending(false);
}

function resendCode() {
  const challenge = state.authChallenge;
  if (!challenge || state.codePending) return;
  if (Date.now() < challenge.resendAt) {
    const wait = Math.ceil((challenge.resendAt - Date.now()) / 1000);
    toast(`Новый код можно запросить через ${wait} с.`, 'info', 'mail');
    return;
  }
  if (!state.connected) {
    toast('Нет связи с сервером.', 'error', 'wifi');
    return;
  }
  els.codeError.classList.add('hidden');
  setCodePending(true);
  const ok = send({
    type: 'auth:resend',
    challengeId: challenge.id,
    deviceId: getDeviceId(),
    deviceName: deviceLabel(),
  });
  if (!ok) setCodePending(false);
}

function backToAuth() {
  state.authChallenge = null;
  saveChallenge(null);
  clearCodeTimer();
  showAuth();
  setTimeout(() => els.authUsername.focus(), 200);
}

/* ---------- почта в настройках ---------- */

let emailTimer = null;

function clearEmailTimer() {
  if (emailTimer) {
    clearInterval(emailTimer);
    emailTimer = null;
  }
}

function emailChallengeFrom(message) {
  return {
    id: message.challengeId,
    email: message.email || '',
    purpose: message.purpose || 'email',
    devCode: message.devCode || '',
    expiresAt: Date.now() + (Number(message.expiresIn) || 600) * 1000,
    resendAt: Date.now() + (Number(message.resendIn) || 0) * 1000,
  };
}

function updateEmailTimer() {
  const node = els.modalRoot?.querySelector('[data-email-timer]');
  if (!node) {
    clearEmailTimer();
    return;
  }
  const challenge = state.emailChallenge;
  if (!challenge) {
    node.textContent = '';
    return;
  }
  const wait = Math.max(0, Math.ceil((challenge.resendAt - Date.now()) / 1000));
  node.textContent = wait > 0 ? ` · через ${wait} с` : '';
  const button = els.modalRoot.querySelector('[data-email-resend]');
  if (button) button.disabled = wait > 0 || state.emailPending;
}

function startEmailTimer() {
  clearEmailTimer();
  updateEmailTimer();
  emailTimer = setInterval(updateEmailTimer, 1000);
}

function openEmailSettings() {
  if (!state.me) return;
  clearEmailTimer();
  state.emailChallenge = null;
  state.emailFlow = true;
  const me = state.me;
  const body = `
    <div class="empty-note" style="padding:8px 0 18px">
      <b>${me.email ? 'Почта привязана 💌' : 'Защитите вход 💌'}</b>
      <p>${me.email
        ? 'При входе с нового устройства Cocogramm попросит код, который придёт на эту почту.'
        : 'Добавьте почту — и новый вход будет подтверждаться кодом, как в Telegram. Старые сессии не затрагиваются.'}</p>
    </div>
    ${me.email ? `<div class="server-card">
      <b>${icon('mail', 14)} ${esc(me.email)}</b>
      <div class="server-stats"><span class="badge ${me.emailVerified ? 'mint' : ''}">${me.emailVerified ? 'Подтверждена' : 'Не подтверждена'}</span></div>
    </div>` : ''}
    <form id="email-form" novalidate>
      <label class="field">
        <span>${me.email ? 'Новая почта' : 'Почта'}</span>
        <input id="email-input" type="email" inputmode="email" autocapitalize="none" spellcheck="false" maxlength="120" value="${esc(me.email && !me.emailVerified ? me.email : '')}" placeholder="you@example.com">
      </label>
      <p class="form-hint">На этот адрес придёт код. Никому не показываем почту — только вы видите её в профиле.</p>
      <p class="form-error hidden" id="email-error"></p>
      <button class="btn btn-primary btn-wide" type="submit" id="email-submit">${me.email ? 'Отправить код' : 'Добавить почту'}</button>
    </form>`;
  openModal({
    kind: 'email-settings',
    title: 'Почта и защита',
    sub: 'код при входе с нового устройства',
    size: 'small',
    body,
    foot: `<button type="button" class="btn btn-ghost" data-close>Закрыть</button>`,
  });
  const form = $('#email-form', els.modalRoot);
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (state.emailPending) return;
    const input = $('#email-input', els.modalRoot);
    const error = $('#email-error', els.modalRoot);
    const submit = $('#email-submit', els.modalRoot);
    const email = input.value.trim().toLowerCase();
    if (!validEmail(email)) {
      error.textContent = 'Введите настоящую почту.';
      error.classList.remove('hidden');
      input.focus();
      return;
    }
    if (!state.connected) {
      toast('Нет связи с сервером.', 'error', 'wifi');
      return;
    }
    error.classList.add('hidden');
    state.emailPending = true;
    submit.disabled = true;
    submit.innerHTML = '<span class="spin-ring"></span> Отправляем…';
    const ok = send({
      type: 'email:set',
      email,
      deviceId: getDeviceId(),
      deviceName: deviceLabel(),
    });
    if (!ok) {
      state.emailPending = false;
      submit.disabled = false;
      submit.textContent = 'Отправить код';
    }
  });
}

function openEmailCode(challenge) {
  clearEmailTimer();
  state.emailChallenge = challenge;
  state.emailFlow = true;
  state.emailPending = false;
  const body = `
    <div class="empty-note" style="padding:8px 0 18px">
      <b>Код отправлен 💌</b>
      <p>Проверьте <b>${esc(challenge.email)}</b> и введите 6 цифр. Письмо может попасть в «Спам».</p>
    </div>
    <form id="email-code-form" novalidate>
      <label class="field">
        <span>Код из письма</span>
        <input id="email-code-input" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000">
      </label>
      <p class="form-error hidden" id="email-code-error"></p>
      <button class="btn btn-primary btn-wide" type="submit" id="email-code-submit">Подтвердить</button>
    </form>
    <p class="auth-switch">Не пришло? <button type="button" data-email-resend>Отправить снова</button><span data-email-timer></span></p>
    ${challenge.devCode ? `<p class="form-hint">Тестовый режим: код ${esc(challenge.devCode)}</p>` : ''}`;
  openModal({
    kind: 'email-code',
    title: 'Подтверждение почты',
    sub: 'ещё один шаг — и вход защищён',
    size: 'small',
    body,
    foot: `<button type="button" class="btn btn-ghost" data-close>Закрыть</button>`,
  });
  startEmailTimer();
  setTimeout(() => $('#email-code-input', els.modalRoot)?.focus(), 200);
  const form = $('#email-code-form', els.modalRoot);
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (state.emailPending) return;
    const input = $('#email-code-input', els.modalRoot);
    const error = $('#email-code-error', els.modalRoot);
    const submit = $('#email-code-submit', els.modalRoot);
    const code = input.value.replace(/\D/g, '').slice(0, 6);
    input.value = code;
    if (code.length !== 6) {
      error.textContent = 'Введите 6 цифр из письма.';
      error.classList.remove('hidden');
      input.focus();
      return;
    }
    error.classList.add('hidden');
    state.emailPending = true;
    submit.disabled = true;
    submit.innerHTML = '<span class="spin-ring"></span> Проверяем…';
    const ok = send({
      type: 'email:verify',
      challengeId: challenge.id,
      code,
    });
    if (!ok) {
      state.emailPending = false;
      submit.disabled = false;
      submit.textContent = 'Подтвердить';
    }
  });
  const resend = $('[data-email-resend]', els.modalRoot);
  resend?.addEventListener('click', () => {
    if (state.emailPending) return;
    if (Date.now() < challenge.resendAt) {
      const wait = Math.ceil((challenge.resendAt - Date.now()) / 1000);
      toast(`Новый код можно запросить через ${wait} с.`, 'info', 'mail');
      return;
    }
    state.emailPending = true;
    const ok = send({
      type: 'email:set',
      email: challenge.email,
      deviceId: getDeviceId(),
      deviceName: deviceLabel(),
    });
    if (!ok) state.emailPending = false;
  });
}

/* ---------- event dispatcher ---------- */

function handleEvent(message) {
  switch (message.type) {
    case 'auth:ok':
      state.authNeedsEmail = !!message.needsEmail;
      finishAuthSuccess(message.token);
      break;
    case 'auth:error':
      handleAuthFailure(message.message);
      break;
    case 'auth:code_required':
      receiveChallenge(message);
      break;
    case 'auth:code_error':
      setAuthPending(false);
      setCodePending(false);
      if (message.expired) {
        state.authChallenge = null;
        saveChallenge(null);
        clearCodeTimer();
        showAuth();
        showAuthError(message.message);
      } else {
        showCodeError(message.message);
      }
      break;
    case 'email:code_sent':
      state.emailPending = false;
      openEmailCode(emailChallengeFrom(message));
      break;
    case 'email:code_error': {
      state.emailPending = false;
      const codeError = $('#email-code-error', els.modalRoot);
      const codeSubmit = $('#email-code-submit', els.modalRoot);
      const formError = $('#email-error', els.modalRoot);
      const formSubmit = $('#email-submit', els.modalRoot);
      if (codeError) {
        codeError.textContent = message.message || 'Не удалось подтвердить код';
        codeError.classList.remove('hidden');
      } else if (formError) {
        formError.textContent = message.message || 'Не удалось отправить код';
        formError.classList.remove('hidden');
        if (formSubmit) {
          formSubmit.disabled = false;
          formSubmit.textContent = 'Отправить код';
        }
      }
      if (codeSubmit) {
        codeSubmit.disabled = false;
        codeSubmit.textContent = 'Подтвердить';
      }
      break;
    }
    case 'email:verified':
      state.emailPending = false;
      state.emailFlow = false;
      state.emailChallenge = null;
      clearEmailTimer();
      if (message.me) {
        state.me = { ...state.me, ...message.me };
        if (state.me) state.users.set(state.me.id, { ...(state.users.get(state.me.id) || {}), ...message.me });
      }
      closeModal();
      toast('Почта подтверждена. Новый вход будет с кодом.', 'success', 'shield');
      setTimeout(() => openSettings(), 200);
      break;
    case 'ready':
      onReady(message);
      break;
    case 'me':
      if (message.me) {
        state.me = { ...state.me, ...message.me };
        state.users.set(state.me.id, { ...(state.users.get(state.me.id) || {}), ...message.me });
        updateSelfUI();
        renderSidebar();
        if (isProfileModalOpen() || isEditProfileOpen()) refreshProfileModal();
      }
      break;
    case 'user:new':
    case 'user:update':
      if (message.user) {
        const existing = state.users.get(message.user.id);
        state.users.set(message.user.id, { ...(existing || {}), ...message.user });
        if (message.type === 'user:new' && !existing) {
          state.serverInfo = { ...(state.serverInfo || {}), users: state.users.size };
          updateServerLabel();
        }
        if (state.me && message.user.id === state.me.id) {
          state.me = { ...state.me, ...message.user };
          updateSelfUI();
        }
        renderSidebar();
        renderChatHeader();
        if (isProfileModalOpen(message.user.id) || isUserProfileOpen(message.user.id)) refreshUserProfileModal(message.user.id);
      }
      break;
    case 'user:presence':
      applyPresence(message);
      break;
    case 'chat:new':
    case 'chat:update':
      if (message.chat) {
        const existing = state.chats.get(message.chat.id);
        state.chats.set(message.chat.id, { ...(existing || {}), ...message.chat });
        if (message.chat.id === state.activeChatId) {
          renderChatHeader();
          renderMessages({ mode: 'preserve' });
          if (message.chat.unread === 0) markChatReadLocal(message.chat.id);
        }
        renderSidebar();
        updateTitle();
        if (isGroupInfoOpen(message.chat.id)) refreshGroupInfo(message.chat.id);
      }
      break;
    case 'chat:opened':
      if (message.chat) {
        state.chats.set(message.chat.id, { ...(state.chats.get(message.chat.id) || {}), ...message.chat });
        openChat(message.chat.id);
        if (state.pendingGiftUserId) {
          const chat = state.chats.get(message.chat.id);
          const otherId = chat?.memberIds.find((id) => id !== state.me.id);
          if (otherId && otherId === state.pendingGiftUserId) {
            state.pendingGiftUserId = null;
            setTimeout(() => openShop(message.chat.id), 220);
          }
        }
      }
      break;
    case 'chat:left':
      state.chats.delete(message.chatId);
      if (state.activeChatId === message.chatId) closeChat();
      renderSidebar();
      updateTitle();
      closeModal();
      toast('Вы покинули группу');
      break;
    case 'messages':
      handleMessagesLoaded(message);
      break;
    case 'message:new':
      handleNewMessage(message.message);
      break;
    case 'message:update':
      handleMessageUpdate(message.message);
      break;
    case 'read':
      handleRead(message);
      break;
    case 'typing':
      handleTyping(message);
      break;
    case 'call:incoming':
      handleIncomingCall(message);
      break;
    case 'call:accepted':
      handleCallAccepted(message);
      break;
    case 'call:signal':
      handleCallSignal(message);
      break;
    case 'call:declined':
      finishCall(message.reason === 'declined' ? 'Звонок отклонён' : 'Звонок завершён');
      break;
    case 'call:cancelled':
      finishCall('Звонок отменён');
      break;
    case 'call:end':
      finishCall(message.reason === 'timeout' ? 'Нет ответа' : message.reason === 'offline' ? 'Собеседник вышел из сети' : 'Звонок завершён');
      break;
    case 'call:unavailable':
      finishCall('Пользователь не в сети');
      break;
    case 'call:busy':
      finishCall('Пользователь уже разговаривает');
      break;
    case 'call:error':
      finishCall(message.message || 'Не удалось позвонить');
      break;
    case 'coins':
      handleCoins(message);
      break;
    case 'gift:new':
      handleGiftReceived(message.gift);
      break;
    case 'gift:converted':
      handleGiftConverted(message);
      break;
    case 'logout:ok':
      break;
    case 'error':
      toast(message.message || 'Ошибка на сервере', 'error');
      resetSendButton();
      resetAuthPending();
      break;
    case 'pong':
      break;
    default:
      break;
  }
}

function applyPresence(message) {
  const user = state.users.get(message.userId);
  if (!user) return;
  user.online = !!message.online;
  user.lastSeen = message.lastSeen || user.lastSeen;
  state.users.set(user.id, user);
  renderSidebar();
  renderChatHeader();
  if (state.activeChatId) renderTypingIndicator();
  if (isUserProfileOpen(message.userId)) refreshUserProfileModal(message.userId);
}

function onReady(data) {
  const wasAuthed = state.authed;
  state.me = data.me;
  state.users = new Map((data.users || []).map((user) => {
    if (user.id === data.me.id) return [user.id, { ...user, ...data.me }];
    return [user.id, user];
  }));
  state.chats = new Map((data.chats || []).map((chat) => [chat.id, chat]));
  state.gifts = data.gifts || [];
  state.catalog = data.catalog || [];
  state.serverInfo = { ...(state.serverInfo || {}), ...(data.server || {}) };
  if (state.users.size > 0) state.serverInfo.users = state.users.size;
  state.authed = true;
  state.connected = true;
  state.authPending = false;
  state.messages.clear();
  state.hasMore.clear();
  state.loadRequests.clear();
  state.loadingMore.clear();
  state.reconnectAttempts = 0;
  if (state.me) state.users.set(state.me.id, { ...(state.users.get(state.me.id) || {}), ...state.me });

  showMessenger();
  updateSelfUI();
  renderSidebar();
  updateTitle();
  updateConnectionUI();
  fetchServerInfo();
  if (state.authNeedsEmail) {
    state.authNeedsEmail = false;
    setTimeout(() => toast('Добавьте почту в настройках — вход с нового устройства будет с кодом.', 'info', 'shield'), 900);
  }
  const active = state.activeChatId && state.chats.get(state.activeChatId) ? state.activeChatId : null;
  if (active) {
    state.activeChatId = active;
    els.messenger.classList.add('chat-open');
    showActivePanel();
    renderChatHeader();
    loadMessages(active, { initial: true });
  } else {
    showEmptyPanel();
    els.messenger.classList.remove('chat-open');
  }
  resetSendButton();
  updateAuthUI();

  if (state.authMode === 'register' && data.me && !storage.get(`${KEYS.welcomed}.${data.me.id}`, '')) {
    storage.set(`${KEYS.welcomed}.${data.me.id}`, '1');
    setTimeout(() => openWelcome(), 500);
  }
  if (!wasAuthed) playChime('message');
  setTimeout(() => {
    openRequestedChatFromUrl();
    if (webPushSupported() && Notification.permission === 'granted' && state.token) {
      subscribeToPush().catch(() => {});
    }
  }, 400);
}

/* ---------- chat loading ---------- */

function loadMessages(chatId, { initial = false, beforeId = null } = {}) {
  if (!state.chats.has(chatId)) return;
  if (state.loadingMore.has(chatId)) return;
  const mode = initial || !state.messages.has(chatId) ? 'initial' : 'more';
  state.loadRequests.set(chatId, mode);
  state.loadingMore.add(chatId);
  if (mode === 'initial') {
    state.messages.set(chatId, []);
    renderMessages({ mode: 'bottom', loading: true });
  } else {
    els.loadMore.classList.remove('hidden');
  }
  const ok = send({ type: 'messages:load', chatId, beforeId, limit: mode === 'initial' ? 60 : 50 });
  if (!ok) {
    state.loadingMore.delete(chatId);
    state.loadRequests.delete(chatId);
    els.loadMore.classList.add('hidden');
  }
}

function handleMessagesLoaded(data) {
  const chatId = data.chatId;
  const mode = state.loadRequests.get(chatId) || 'initial';
  state.loadRequests.delete(chatId);
  state.loadingMore.delete(chatId);
  if (data.chat) {
    state.chats.set(chatId, { ...(state.chats.get(chatId) || {}), ...data.chat });
  }
  const incoming = Array.isArray(data.items) ? data.items : [];
  const existing = state.messages.get(chatId) || [];
  let merged;
  if (mode === 'more') {
    const seen = new Set(existing.map((m) => m.id));
    const older = incoming.filter((m) => !seen.has(m.id));
    merged = [...older, ...existing];
  } else {
    const map = new Map();
    [...incoming, ...existing].forEach((m) => map.set(m.id, m));
    merged = [...map.values()].sort((a, b) => a.createdAt - b.createdAt);
  }
  state.messages.set(chatId, merged);
  state.hasMore.set(chatId, !!data.hasMore);
  els.loadMore.classList.add('hidden');
  if (chatId === state.activeChatId) {
    const near = isNearBottom(180);
    renderMessages({ mode: mode === 'more' ? 'preserve-top' : 'bottom' });
    if (mode !== 'more' && near) {
      requestAnimationFrame(() => scrollToBottom());
    }
    if (!document.hidden) markRead(chatId);
  }
  renderSidebar();
  updateTitle();
}

function openChat(chatId) {
  const chat = state.chats.get(chatId);
  if (!chat) return;
  const changed = state.activeChatId !== chatId;
  state.activeChatId = chatId;
  state.newBelow.set(chatId, 0);
  els.messenger.classList.add('chat-open');
  showActivePanel();
  renderChatHeader();
  renderSidebar();
  renderMessages({ mode: 'bottom' });
  if (changed || !state.messages.has(chatId)) loadMessages(chatId, { initial: true });
  else {
    requestAnimationFrame(() => scrollToBottom());
    markRead(chatId);
  }
  updateScrollWidgets();
  if (window.innerWidth > 820) setTimeout(() => els.messageInput.focus(), 120);
}

function closeChat() {
  state.activeChatId = null;
  els.messenger.classList.remove('chat-open');
  showEmptyPanel();
  renderSidebar();
  updateTitle();
}

function showActivePanel() {
  els.emptyChat.classList.add('hidden');
  els.activeChat.classList.remove('hidden');
  els.chatsList.parentElement; // no-op, keeps DOM order explicit for linters
}

function showEmptyPanel() {
  els.activeChat.classList.add('hidden');
  els.emptyChat.classList.remove('hidden');
}

function markChatReadLocal(chatId) {
  const chat = state.chats.get(chatId);
  if (!chat || !state.me) return;
  chat.unread = 0;
  chat.reads = chat.reads || {};
  chat.reads[state.me.id] = Date.now();
  state.chats.set(chatId, chat);
  updateTitle();
  if (chatId === state.activeChatId) renderReadMarks();
}

const lastReadSent = new Map();
const readTimers = new Map();

function markRead(chatId) {
  if (!chatId || !state.me) return;
  markChatReadLocal(chatId);
  if (!state.connected) return;
  const now = Date.now();
  const elapsed = now - (lastReadSent.get(chatId) || 0);
  if (elapsed >= 500) {
    lastReadSent.set(chatId, now);
    send({ type: 'chat:read', chatId });
    return;
  }
  clearTimeout(readTimers.get(chatId));
  readTimers.set(chatId, setTimeout(() => {
    readTimers.delete(chatId);
    lastReadSent.set(chatId, Date.now());
    if (state.connected) send({ type: 'chat:read', chatId });
  }, Math.max(80, 520 - elapsed)));
}

/* ---------- messages ---------- */

function handleNewMessage(message) {
  if (!message) return;
  const chat = state.chats.get(message.chatId);
  if (!chat) return;
  const messages = state.messages.get(message.chatId);
  if (messages) {
    if (!messages.some((m) => m.id === message.id)) {
      messages.push(message);
      messages.sort((a, b) => a.createdAt - b.createdAt);
      state.messages.set(message.chatId, messages);
    }
  }
  const active = state.activeChatId === message.chatId;
  const mine = message.senderId === state.me?.id;
  const wasNear = isNearBottom();

  chat.lastMessageAt = message.createdAt;
  chat.lastMessage = {
    id: message.id,
    senderId: message.senderId,
    kind: message.kind === 'gift' ? 'gift' : (message.attachments || []).some((a) => a.kind === 'image') ? 'photo' : message.kind,
    text: message.kind === 'gift' ? `Подарок: ${message.gift?.name || ''}` : message.text || ((message.attachments || []).some((a) => a.kind === 'image') ? 'Фотография' : ''),
    createdAt: message.createdAt,
  };
  if (!active) {
    if (!mine) chat.unread = (chat.unread || 0) + 1;
    state.chats.set(message.chatId, chat);
    renderSidebar();
    updateTitle();
  } else {
    state.chats.set(message.chatId, chat);
    if (messages) {
      renderMessages({ mode: mine || wasNear ? 'bottom' : 'preserve' });
      if (!mine && (!wasNear || document.hidden)) {
        state.newBelow.set(message.chatId, (state.newBelow.get(message.chatId) || 0) + 1);
        updateTitle();
      }
      if (!mine && !document.hidden) markRead(message.chatId);
    }
    updateScrollWidgets();
    renderSidebar();
  }

  if (!mine) {
    const isFocusedOnChat = active && !document.hidden && document.hasFocus();
    if (!isFocusedOnChat) {
      playChime('message');
      showNotification(message, chat);
    } else if (!document.hidden) {
      // Лёгкий отклик, но без навязчивого звука в открытом чате.
    }
    if (!active) {
      // Ничего дополнительного: бейджи обновит сайдбар.
    }
  }
}

function handleMessageUpdate(message) {
  if (!message) return;
  const list = state.messages.get(message.chatId);
  if (list) {
    const index = list.findIndex((m) => m.id === message.id);
    if (index >= 0) list[index] = message;
    state.messages.set(message.chatId, list);
  }
  const chat = state.chats.get(message.chatId);
  if (chat && chat.lastMessage?.id === message.id) {
    chat.lastMessage.text = message.deletedAt ? 'Сообщение удалено' : (message.kind === 'gift' ? `Подарок: ${message.gift?.name || ''}` : message.text || 'Фотография');
    if (message.deletedAt) chat.lastMessage.kind = 'deleted';
    state.chats.set(chat.id, chat);
  }
  if (state.activeChatId === message.chatId) {
    renderMessages({ mode: 'preserve' });
    if (state.modal?.kind === 'message-menu') closeModal();
  }
  renderSidebar();
}

function handleRead(message) {
  const chat = state.chats.get(message.chatId);
  if (!chat) return;
  chat.reads = chat.reads || {};
  chat.reads[message.userId] = message.at;
  if (message.userId === state.me?.id) chat.unread = 0;
  state.chats.set(chat.id, chat);
  if (state.activeChatId === chat.id) renderReadMarks();
  renderSidebar();
  updateTitle();
}

function handleTyping(message) {
  if (!message.chatId || message.userId === state.me?.id) return;
  if (!state.typing.has(message.chatId)) state.typing.set(message.chatId, new Map());
  state.typing.get(message.chatId).set(message.userId, Date.now() + 4200);
  if (state.activeChatId === message.chatId) {
    renderTypingIndicator();
    renderChatHeader();
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    if (state.activeChatId) {
      renderTypingIndicator();
      renderChatHeader();
    }
  }, 4300);
}

function typingUsers(chatId) {
  const map = state.typing.get(chatId);
  if (!map) return [];
  const now = Date.now();
  const users = [];
  for (const [userId, expires] of map) {
    if (expires > now && userId !== state.me?.id) users.push(userById(userId)?.name || 'Кто-то');
  }
  return users;
}

function handleCoins(message) {
  if (!state.me) return;
  state.me.coins = Number(message.coins) || 0;
  if (message.lastBonusAt) state.me.lastBonusAt = message.lastBonusAt;
  if (message.redeemedPromos) state.me.redeemedPromos = message.redeemedPromos;
  state.users.set(state.me.id, { ...(state.users.get(state.me.id) || {}), ...state.me });
  updateSelfUI();
  syncCoinUI();
  if (message.reason === 'bonus') {
    toast(`Ежедневный бонус: +${message.amount} монет`, 'success', 'coin');
    spawnConfetti(24);
  } else if (message.reason === 'promo') {
    toast(`Промокод активирован: +${message.amount} монет`, 'success', 'gift');
    spawnConfetti(32);
  } else if (message.reason === 'convert') {
    toast(`Подарок обменян на ${message.amount} монет`, 'success', 'coin');
  }
}

function handleGiftReceived(gift) {
  if (!gift) return;
  if (!state.gifts.some((g) => g.id === gift.id)) state.gifts.unshift(gift);
  syncGiftWall();
  if (document.visibilityState !== 'hidden') {
    showGiftOverlay(gift);
  } else {
    toast(`Вам подарок от ${gift.fromUser?.name || 'друга'} 🎁`, 'gift', 'gift');
  }
}

function handleGiftConverted(message) {
  if (!message?.gift) return;
  const gift = state.gifts.find((g) => g.id === message.gift.id);
  if (gift) {
    Object.assign(gift, message.gift);
    if (!gift.convertedAt) gift.convertedAt = Date.now();
  } else {
    state.gifts.unshift(message.gift);
  }
  syncGiftWall();
}

/* ============================================================
   Отрисовка
   ============================================================ */

function fmtCoins(value) {
  return Number(value || 0).toLocaleString('ru-RU');
}

function setAvatar(el, entity, cls = 'avatar-md', options = {}) {
  if (!el) return;
  const name = entity?.name || entity?.title || '?';
  const avatar = entity?.avatar || '';
  const online = options.online ?? entity?.online;
  el.className = `avatar ${cls}${options.ring ? ' avatar-ring' : ''}`;
  el.style.background = gradientFor(entity?.id || name);
  el.innerHTML = `${avatar ? `<img src="${esc(mediaUrl(avatar))}" alt="">` : esc(initials(name))}${
    online ? '<span class="online-dot"></span>' : ''
  }`;
}

function updateSelfUI() {
  if (!state.me) return;
  setAvatar(els.sideAvatar, state.me, 'avatar-md', { ring: true });
  els.sideName.textContent = state.me.name;
  els.sideUsername.textContent = `@${state.me.username}`;
  const balanceEl = $('b', els.balanceMini);
  if (balanceEl) balanceEl.textContent = fmtCoins(state.me.coins);
  updateTitle();
}

function renderSidebar() {
  if (!state.me) return;
  const scrollTop = els.sideScroll.scrollTop;
  updateSelfUI();
  els.sideTabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.sideTab === state.sideTab));
  els.searchClear.classList.toggle('hidden', !state.search);
  renderChatsList();
  renderPeopleList();
  const isChats = state.sideTab === 'chats';
  els.chatsList.classList.toggle('hidden', !isChats);
  els.peopleList.classList.toggle('hidden', isChats);
  const query = state.search.trim().toLowerCase();
  const anyResults = isChats
    ? [...state.chats.values()].some((chat) => matchesChat(chat, query))
    : [...state.users.values()].some((user) => user.id !== state.me.id && matchesUser(user, query));
  els.listEmpty.classList.toggle('hidden', !(query && !anyResults));
  updateTitle();
  requestAnimationFrame(() => {
    els.sideScroll.scrollTop = scrollTop;
  });
}

function matchesChat(chat, query) {
  if (!query) return true;
  const title = chatTitle(chat).toLowerCase();
  const preview = (chat.lastMessage?.text || '').toLowerCase();
  return title.includes(query) || preview.includes(query);
}

function matchesUser(user, query) {
  if (!query) return true;
  return user.name.toLowerCase().includes(query) || user.username.toLowerCase().includes(query);
}

function renderChatsList() {
  const query = state.search.trim().toLowerCase();
  const chats = [...state.chats.values()]
    .filter((chat) => matchesChat(chat, query))
    .sort((a, b) => (b.lastMessageAt || b.createdAt || 0) - (a.lastMessageAt || a.createdAt || 0));

  if (!chats.length) {
    if (query) {
      els.chatsList.innerHTML = '';
      return;
    }
    els.chatsList.innerHTML = `
      <div class="list-empty chat-list-empty">
        ${icon('chat', 38)}
        <b>Пока тихо</b>
        <p>Найдите человека во вкладке «Люди» и начните первую переписку.</p>
        <div class="empty-note-actions">
          <button class="btn btn-primary" data-side-action="people">${icon('users', 16)} Найти людей</button>
          <button class="btn btn-ghost" data-side-action="invite">${icon('plus', 16)} Позвать друга</button>
        </div>
      </div>`;
    return;
  }

  els.chatsList.innerHTML = chats.map((chat) => {
    const entity = chatEntity(chat);
    const title = chatTitle(chat);
    const last = chat.lastMessage;
    const typing = typingUsers(chat.id);
    let preview = '';
    if (typing.length) {
      preview = chat.type === 'group' ? `${typing[0]} печатает…` : 'печатает…';
    } else if (last) {
      let text = last.kind === 'gift'
        ? `🎁 ${String(last.text || 'Подарок').replace(/^Подарок:?\s*/i, '')}`
        : last.kind === 'deleted'
          ? 'Сообщение удалено'
          : last.kind === 'photo'
            ? (last.text && last.text !== 'Фотография' ? `📷 ${last.text}` : '📷 Фотография')
            : last.kind === 'system'
              ? last.text
              : last.text || 'Сообщение';
      let prefix = '';
      if (last.senderId === state.me.id) prefix = 'Вы: ';
      else if (chat.type === 'group' && last.senderId) prefix = `${senderName(last.senderId)}: `;
      preview = `${prefix}${text}`;
    } else {
      preview = 'Нет сообщений';
    }
    const unread = Number(chat.unread) || 0;
    const online = chat.type === 'dm' && !!entity.online;
    return `
      <button class="chat-item ${chat.id === state.activeChatId ? 'active' : ''} ${unread ? 'unread' : ''}" data-chat-id="${esc(chat.id)}">
        ${avatarHtml(entity, 'avatar-md', { online })}
        <span class="chat-main">
          <span class="chat-title-row">
            <span class="chat-name">${esc(title)}</span>
            <span class="chat-time">${last ? fmtListTime(last.createdAt || chat.lastMessageAt) : ''}</span>
          </span>
          <span class="chat-preview-row">
            <span class="chat-preview ${typing.length ? 'typing-preview' : ''}">${esc(preview)}</span>
            ${unread ? `<span class="unread-pill">${unread > 99 ? '99+' : unread}</span>` : ''}
          </span>
        </span>
      </button>`;
  }).join('');
}

function renderPeopleList() {
  const query = state.search.trim().toLowerCase();
  const people = [...state.users.values()]
    .filter((user) => user.id !== state.me.id && matchesUser(user, query))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'ru'));

  if (!people.length) {
    if (query) {
      els.peopleList.innerHTML = '';
      return;
    }
    els.peopleList.innerHTML = `
      <div class="list-empty">
        ${icon('users', 38)}
        <b>Пока вы здесь одни</b>
        <p>Позовите друзей в Cocogramm — и здесь станет теплее.</p>
        <div class="empty-note-actions">
          <button class="btn btn-primary" data-side-action="invite">${icon('plus', 16)} Пригласить</button>
        </div>
      </div>`;
    return;
  }

  const rows = people.map((user) => `
    <button class="person-item" data-person-id="${esc(user.id)}">
      ${avatarHtml(user, 'avatar-md', { online: user.online })}
      <span class="person-info">
        <b>${esc(user.name)} ${user.isAdmin ? `<span class="mini-crown" title="Создатель Cocogramm">${icon('crown', 12)}</span>` : ''}</b>
        <span>@${esc(user.username)}${user.online ? ' · в сети' : ''}${user.bio ? ` · ${esc(user.bio.slice(0, 40))}` : ''}</span>
      </span>
      <span class="person-action">${icon('chat', 16)}</span>
    </button>`).join('');

  const onlineCount = people.filter((u) => u.online).length;
  els.peopleList.innerHTML = `
    <button class="person-item invite-person" data-side-action="invite">
      <span class="avatar avatar-md invite-avatar">${icon('plus', 19)}</span>
      <span class="person-info">
        <b>Позвать друга</b>
        <span>Поделиться ссылкой на Cocogramm</span>
      </span>
      <span class="person-action">${icon('chevron-right', 16)}</span>
    </button>
    <div class="list-section-label">${onlineCount ? `В сети · ${onlineCount}` : 'Все люди в Cocogramm'}</div>
    ${rows}`;
}

function renderChatHeader() {
  const chat = state.activeChatId ? state.chats.get(state.activeChatId) : null;
  if (!chat) return;
  const entity = chatEntity(chat);
  const typing = typingUsers(chat.id);
  let subtitle = '';
  let subtitleClass = '';
  if (typing.length) {
    subtitle = chat.type === 'group'
      ? `${typing[0]} печатает…`
      : 'печатает…';
    subtitleClass = 'typing';
  } else if (chat.type === 'dm') {
    const other = otherMember(chat);
    if (other?.online) {
      subtitle = 'в сети';
      subtitleClass = 'online';
    } else {
      subtitle = fmtLastSeen(other?.lastSeen);
    }
  } else {
    const members = (chat.memberIds || []).map(userById).filter(Boolean);
    const online = members.filter((u) => u.online).length;
    subtitle = `${members.length} ${plural(members.length, ['участник', 'участника', 'участников'])}${online ? ` · ${online} в сети` : ''}`;
  }
  const online = chat.type === 'dm' && !!otherMember(chat)?.online;
  setAvatar(els.chatAvatar, entity, 'avatar-md', { online });
  els.chatTitle.textContent = chatTitle(chat);
  els.chatSubtitle.textContent = subtitle;
  els.chatSubtitle.className = subtitleClass;
  els.chatGiftBtn.classList.toggle('hidden', chat.type !== 'dm');
  const canCall = chat.type === 'dm' && !!(els.chatCallBtn || els.chatVideoBtn);
  if (els.chatCallBtn) els.chatCallBtn.classList.toggle('hidden', !canCall);
  if (els.chatVideoBtn) els.chatVideoBtn.classList.toggle('hidden', !canCall);
}

function linkify(raw) {
  return esc(raw).replace(/(https?:\/\/[^\s<]+)/g, (url) => {
    const clean = url.replace(/[.,;:!?)]+$/g, '');
    const suffix = url.slice(clean.length);
    return `<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>${suffix}`;
  });
}

function readMarksFor(chat, message) {
  if (!chat || !state.me || message.senderId !== state.me.id) return { read: false, html: '' };
  const others = (chat.memberIds || []).filter((id) => id !== state.me.id);
  const read = others.length > 0 && others.every((id) => (chat.reads?.[id] || 0) >= message.createdAt);
  return {
    read,
    html: `<span class="read-marks" data-read-for="${esc(message.id)}" title="${read ? 'Прочитано' : 'Отправлено'}">${icon(read ? 'check-double' : 'check', 14)}</span>`,
  };
}

function attachmentsHtml(message) {
  const attachments = message.attachments || [];
  if (!attachments.length) return '';
  const images = attachments.filter((a) => a.kind === 'image');
  const files = attachments.filter((a) => a.kind !== 'image');
  let html = '';
  if (images.length) {
    html += `<div class="msg-images ${images.length > 1 ? 'multi' : ''}">${images.map((att) => {
      const url = mediaUrl(att.path);
      return `<button type="button" class="image-attachment" data-image="${esc(url)}" aria-label="Открыть фото">
        <img src="${esc(url)}" alt="${esc(att.name || 'Фотография')}" loading="lazy">
      </button>`;
    }).join('')}</div>`;
  }
  if (files.length) {
    html += files.map((att) => `
      <a class="file-attachment" href="${esc(mediaUrl(att.path))}" download="${esc(att.name || 'file')}" target="_blank" rel="noopener noreferrer">
        <span class="file-icon">${icon('file', 18)}</span>
        <span class="file-meta">
          <b>${esc(att.name || 'Файл')}</b>
          <span>${fmtBytes(att.size)} · скачать</span>
        </span>
      </a>`).join('');
  }
  return html;
}

function reactionsHtml(message) {
  const reactions = message.reactions || {};
  const entries = Object.entries(reactions).filter(([, ids]) => Array.isArray(ids) && ids.length);
  if (!entries.length) return '';
  return `<div class="reactions">${entries.map(([emoji, ids]) => {
    const mine = ids.includes(state.me?.id);
    return `<button type="button" class="reaction-chip ${mine ? 'mine' : ''}" data-reaction="${esc(emoji)}" data-message-id="${esc(message.id)}" title="${mine ? 'Убрать реакцию' : 'Такая же реакция'}">${emoji}<b>${ids.length}</b></button>`;
  }).join('')}</div>`;
}

function messageMetaHtml(chat, message, mine) {
  if (!message) return '';
  const marks = mine ? readMarksFor(chat, message) : { html: '' };
  return `<span class="msg-meta">
    ${message.editedAt ? '<span class="edited">изм.</span>' : ''}
    <span>${fmtTime(message.createdAt)}</span>
    ${marks.html}
    ${!message.deletedAt ? `<button type="button" class="msg-more" data-msg-more="${esc(message.id)}" aria-label="Действия с сообщением">${icon('more', 14)}</button>` : ''}
  </span>`;
}

function replyQuoteHtml(message) {
  const reply = message.reply;
  if (!reply) return '';
  return `<button type="button" class="msg-reply-quote" data-reply-target="${esc(reply.id)}">
    <div><b>${esc(reply.senderName || 'Cocogramm')}</b><p>${esc(reply.text || 'Сообщение')}</p></div>
  </button>`;
}

function renderMessageHtml(message, chat, showSender) {
  if (message.kind === 'system') {
    return `<div class="system-message"><span>${esc(message.text || '')}</span></div>`;
  }
  const mine = message.senderId === state.me?.id;
  const sender = message.senderId ? userById(message.senderId) : null;
  const isGift = message.kind === 'gift';
  const senderLabel = showSender && !mine && chat.type === 'group' && sender
    ? `<span class="msg-sender" style="color:${senderColor(sender.id)}">${esc(sender.name)}</span>`
    : '';

  if (isGift) {
    const gift = message.gift || state.catalog.find((g) => g.id === message.giftId) || {};
    const wash = giftWashes[gift.rarity] || giftWashes.common;
    const caption = message.gift?.toUserId === state.me?.id ? 'Для вас' : gift.rarityLabel || 'Подарок';
    return `<div class="msg-row gift-row ${mine ? 'mine' : ''}" data-msg-id="${esc(message.id)}">
      <div class="msg-stack">
        ${senderLabel}
        <div class="gift-card" style="--gift-a:${wash[0]};--gift-b:${wash[1]}">
          <div class="gift-art-wrap"><img src="${esc(giftArt(gift))}" alt="${esc(gift.name || 'Подарок')}"></div>
          <div class="gift-card-info"><b>${esc(gift.name || 'Подарок')}</b><span>${esc(caption)}</span></div>
        </div>
        ${message.text ? `<div class="gift-note">${linkify(message.text)}</div>` : ''}
        ${messageMetaHtml(chat, message, mine)}
        ${reactionsHtml(message)}
      </div>
    </div>`;
  }

  const deleted = !!message.deletedAt;
  const attachments = deleted ? '' : attachmentsHtml(message);
  const text = deleted
    ? `<div class="deleted-text">${icon('trash', 14)} Сообщение удалено</div>`
    : message.text ? `<div class="bubble-text">${linkify(message.text)}</div>` : '';
  const reply = deleted ? '' : replyQuoteHtml(message);
  return `<div class="msg-row ${mine ? 'mine' : ''}" data-msg-id="${esc(message.id)}">
    <div class="msg-stack">
      ${senderLabel}
      <div class="bubble ${deleted ? 'deleted' : ''}">
        ${reply}
        ${attachments}
        ${text}
        ${messageMetaHtml(chat, message, mine)}
        ${deleted ? '' : reactionsHtml(message)}
      </div>
    </div>
  </div>`;
}

function conversationStartHtml(chat) {
  const entity = chatEntity(chat);
  const dm = chat.type === 'dm';
  return `<div class="conversation-start">
    ${avatarHtml(entity, 'avatar-lg', { online: dm && entity.online, ring: true })}
    <h3>${esc(chatTitle(chat))}</h3>
    <p>${dm ? 'Это начало вашей переписки. Первое сообщение всегда особенное 🌸' : 'Здесь начинается история вашей группы. Поздоровайтесь первым!'}</p>
    <div class="quick-chips">
      <button type="button" data-quick-text="Привет! 👋">Привет! 👋</button>
      <button type="button" data-quick-text="Как дела? 🌸">Как дела? 🌸</button>
      ${dm ? `<button type="button" data-quick-gift>${icon('gift', 15)} Подарить</button>` : ''}
    </div>
  </div>`;
}

function renderMessages({ mode = 'preserve', loading = false } = {}) {
  const chat = state.activeChatId ? state.chats.get(state.activeChatId) : null;
  if (!chat) return;
  const scroller = els.messagesScroll;
  const prevHeight = scroller.scrollHeight;
  const prevTop = scroller.scrollTop;
  const wasNear = isNearBottom();
  const items = state.messages.get(chat.id) || [];
  const initialLoading = loading || (state.loadingMore.has(chat.id) && state.loadRequests.get(chat.id) === 'initial' && !items.length);

  if (initialLoading && !items.length) {
    els.messagesList.innerHTML = `<div class="messages-loading"><span class="spin-ring"></span><span>Загружаем сообщения…</span></div>`;
  } else if (!items.length) {
    els.messagesList.innerHTML = conversationStartHtml(chat);
  } else {
    let html = '';
    let prevDay = '';
    let prevSender = '';
    for (const message of items) {
      const day = new Date(message.createdAt).toDateString();
      if (day !== prevDay) {
        html += `<div class="day-divider"><span>${esc(fmtDayLabel(message.createdAt))}</span></div>`;
        prevDay = day;
        prevSender = '';
      }
      const showSender = chat.type === 'group' && message.senderId !== state.me?.id && message.senderId !== prevSender;
      html += renderMessageHtml(message, chat, showSender);
      prevSender = message.senderId || prevSender;
    }
    els.messagesList.innerHTML = html;
  }

  if (mode === 'bottom') {
    requestAnimationFrame(() => scrollToBottom());
  } else if (mode === 'preserve-top') {
    scroller.scrollTop = scroller.scrollHeight - prevHeight + prevTop;
  } else {
    scroller.scrollTop = prevTop;
    if (wasNear && state.newBelow.get(chat.id)) scrollToBottom();
  }
  const showLoadMore = state.loadingMore.has(chat.id) && state.loadRequests.get(chat.id) === 'more';
  els.loadMore.classList.toggle('hidden', !showLoadMore);
  renderTypingIndicator();
  updateScrollWidgets();
}

function renderReadMarks() {
  const chat = state.activeChatId ? state.chats.get(state.activeChatId) : null;
  if (!chat) return;
  const messages = state.messages.get(chat.id) || [];
  const byId = new Map(messages.map((m) => [m.id, m]));
  $$('[data-read-for]', els.messagesList).forEach((node) => {
    const message = byId.get(node.dataset.readFor);
    if (!message) return;
    const marks = readMarksFor(chat, message);
    node.innerHTML = icon(marks.read ? 'check-double' : 'check', 14);
    node.title = marks.read ? 'Прочитано' : 'Отправлено';
  });
}

function renderTypingIndicator() {
  const chat = state.activeChatId ? state.chats.get(state.activeChatId) : null;
  if (!chat) {
    els.typingRow.classList.add('hidden');
    return;
  }
  const names = typingUsers(chat.id);
  if (!names.length) {
    els.typingRow.classList.add('hidden');
    return;
  }
  els.typingRow.classList.remove('hidden');
  els.typingText.textContent = chat.type === 'group'
    ? `${names[0]}${names.length > 1 ? ` и ещё ${names.length - 1}` : ''} печатает…`
    : 'печатает…';
}

function updateScrollWidgets() {
  if (!state.activeChatId) {
    els.scrollBottom.classList.add('hidden');
    return;
  }
  const near = isNearBottom();
  const below = state.newBelow.get(state.activeChatId) || 0;
  els.scrollBottom.classList.toggle('hidden', near && !below);
  if (below > 0) {
    els.scrollBadge.textContent = below > 99 ? '99+' : String(below);
    els.scrollBadge.classList.remove('hidden');
  } else {
    els.scrollBadge.classList.add('hidden');
  }
}

function showNotification(message, chat) {
  if (!message || message.kind === 'system') return;
  const sender = message.senderId ? userById(message.senderId) : null;
  const title = chat.type === 'group'
    ? `${sender?.name || 'Cocogramm'} · ${chatTitle(chat)}`
    : sender?.name || 'Cocogramm';
  let body = messagePreviewText(message);
  if (body.length > 140) body = `${body.slice(0, 137)}…`;

  if (window.cocogrammDesktop?.notify) {
    if (document.visibilityState === 'visible' && document.hasFocus() && state.activeChatId === chat.id) return;
    try { window.cocogrammDesktop.notify({ title, body, chatId: chat.id }); } catch (_) { /* ignore */ }
    return;
  }

  // Когда работает Web Push, системные уведомления показывает service worker.
  // Так не бывает дублей и работает фоновая вкладка на Android.
  if (state.push.status?.subscribed && 'serviceWorker' in navigator) return;

  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && document.hasFocus() && state.activeChatId === chat.id) return;
  try {
    const note = new Notification(title, {
      body,
      icon: 'assets/icon-192.png',
      badge: 'assets/icon-192.png',
      tag: `cocogramm-${chat.id}`,
      renotify: true,
      silent: true,
    });
    note.onclick = () => {
      window.focus();
      if (state.chats.has(chat.id)) openChat(chat.id);
      note.close();
    };
  } catch (_) {
    /* ignore */
  }
}

/* ---------- звонки ---------- */

let callRingTimer = null;
let callHideTimer = null;

const CALL_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  {
    urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443'],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

function callPeer(chatId) {
  const chat = state.chats.get(chatId);
  if (!chat || chat.type !== 'dm') return null;
  return otherMember(chat);
}

function callStateText(call) {
  if (!call) return '';
  if (call.status === 'ringing') {
    return call.direction === 'incoming' ? 'Входящий звонок' : 'Звоним…';
  }
  if (call.status === 'connecting') return 'Соединяем…';
  if (call.status === 'active') return 'Соединено';
  return '';
}

function callActionButton(action, iconName, label, extraClass = '') {
  return `<button type="button" class="call-btn ${extraClass}" data-call-action="${action}" aria-label="${esc(label)}">
    <span class="call-btn-circle">${icon(iconName, 24)}</span>
    <span>${esc(label)}</span>
  </button>`;
}

function renderCallUI() {
  const call = state.call;
  if (!call || !els.callOverlay) return;
  const peer = userById(call.peerId) || call.peer || {};
  setAvatar(els.callAvatar, peer, 'avatar-xl');
  els.callName.textContent = peer.name || 'Собеседник';
  els.callSubtitle.textContent = call.video ? 'Видеозвонок Cocogramm' : 'Аудиозвонок Cocogramm';
  const statusText = call.status === 'ended' ? (call.endText || 'Звонок завершён') : callStateText(call);
  els.callStatus.textContent = statusText;
  els.callStatus.classList.toggle('pulse', call.status === 'ringing' || call.status === 'connecting');
  els.callOverlay.classList.toggle('voice-call', !call.video);
  const showRemote = call.video && call.status === 'active' && !!call.remoteStream;
  els.callOverlay.classList.toggle('video-active', showRemote);
  els.callLocalVideo.classList.toggle('hidden', !(call.video && !!call.localStream));
  els.callTimer.textContent = call.status === 'active' ? formatCallDuration(Date.now() - (call.startedAt || Date.now())) : '';

  let actions = '';
  if (call.status === 'ringing' && call.direction === 'incoming') {
    actions = callActionButton('decline', 'phone-off', 'Отклонить', 'decline') +
      callActionButton('accept', 'phone', 'Ответить', 'accept');
  } else if (call.status === 'ringing') {
    actions = callActionButton('hangup', 'phone-off', 'Отменить', 'decline');
  } else if (call.status === 'connecting') {
    actions = callActionButton('hangup', 'phone-off', 'Завершить', 'decline');
  } else if (call.status === 'active') {
    actions = callActionButton('mute', call.muted ? 'mic-off' : 'mic', call.muted ? 'Вкл. микрофон' : 'Микрофон', call.muted ? 'muted' : '');
    if (call.video) {
      actions += callActionButton('camera', call.cameraOff ? 'video-off' : 'video', call.cameraOff ? 'Вкл. камеру' : 'Камера', call.cameraOff ? 'muted' : '');
    }
    actions += callActionButton('hangup', 'phone-off', 'Завершить', 'decline');
  }
  els.callActions.innerHTML = actions;
}

function formatCallDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}:${String(minutes % 60).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function playCallTone(notes, volume = 0.045) {
  if (!state.sound) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = now + index * 0.16;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  } catch (_) {
    /* ignore */
  }
}

function startCallRing(mode) {
  stopCallRing();
  const ring = () => {
    if (!state.call) return;
    if (mode === 'incoming') {
      playCallTone([880, 660, 880], 0.055);
      try { navigator.vibrate?.([240, 120, 240]); } catch (_) { /* ignore */ }
    } else {
      playCallTone([440, 520], 0.03);
    }
  };
  ring();
  callRingTimer = setInterval(ring, mode === 'incoming' ? 2000 : 3800);
}

function stopCallRing() {
  if (callRingTimer) clearInterval(callRingTimer);
  callRingTimer = null;
}

function stopCallMedia(call) {
  if (!call) return;
  if (call.pc) {
    try {
      call.pc.onicecandidate = null;
      call.pc.ontrack = null;
      call.pc.onconnectionstatechange = null;
      call.pc.close();
    } catch (_) { /* ignore */ }
    call.pc = null;
  }
  for (const track of call.localStream?.getTracks?.() || []) {
    try { track.stop(); } catch (_) { /* ignore */ }
  }
  call.localStream = null;
  call.remoteStream = null;
  call.pendingSignals = [];
  call.pendingCandidates = [];
  if (els.callLocalVideo) els.callLocalVideo.srcObject = null;
  if (els.callRemoteVideo) els.callRemoteVideo.srcObject = null;
}

function hideCallOverlay() {
  if (!els.callOverlay) return;
  els.callOverlay.classList.add('hidden');
  els.callOverlay.classList.remove('video-active', 'voice-call');
  els.callActions.innerHTML = '';
  els.callTimer.textContent = '';
  els.callStatus.textContent = '';
}

function startCall(video = false) {
  if (state.call) {
    toast('Вы уже в звонке', 'info', 'phone');
    return;
  }
  if (!state.activeChatId) return;
  const chat = state.chats.get(state.activeChatId);
  const peer = chat && chat.type === 'dm' ? otherMember(chat) : null;
  if (!chat || chat.type !== 'dm' || !peer) {
    toast('Звонки доступны в личном чате', 'info', 'phone');
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
    toast('Это устройство не поддерживает звонки', 'error', 'phone-off');
    return;
  }
  const callId = (crypto.randomUUID && crypto.randomUUID()) || `call-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  clearTimeout(callHideTimer);
  state.call = {
    id: callId,
    chatId: chat.id,
    peerId: peer.id,
    peer,
    video: !!video,
    direction: 'outgoing',
    status: 'ringing',
    muted: false,
    cameraOff: false,
    localStream: null,
    remoteStream: null,
    pc: null,
    pendingSignals: [],
    pendingCandidates: [],
    prepared: false,
    startedAt: 0,
    timerInterval: null,
    timeoutTimer: setTimeout(() => {
      if (state.call?.id === callId && state.call.status === 'ringing') {
        send({ type: 'call:cancel', callId });
        finishCall('Нет ответа');
      }
    }, 50000),
  };
  els.callOverlay.classList.remove('hidden');
  renderCallUI();
  startCallRing('outgoing');
  send({ type: 'call:invite', chatId: chat.id, callId, video: !!video });
}

function handleIncomingCall(message) {
  if (!message?.callId) return;
  if (state.call) {
    send({ type: 'call:decline', callId: message.callId });
    toast('Уже идёт другой звонок', 'info', 'phone');
    return;
  }
  const peer = message.from || userById(message.fromUserId) || {};
  clearTimeout(callHideTimer);
  state.call = {
    id: message.callId,
    chatId: message.chatId,
    peerId: peer.id,
    peer,
    video: !!message.video,
    direction: 'incoming',
    status: 'ringing',
    muted: false,
    cameraOff: false,
    localStream: null,
    remoteStream: null,
    pc: null,
    pendingSignals: [],
    pendingCandidates: [],
    prepared: false,
    startedAt: 0,
    timerInterval: null,
    timeoutTimer: setTimeout(() => {
      if (state.call?.id === message.callId && state.call.status === 'ringing') {
        send({ type: 'call:decline', callId: message.callId });
        finishCall('Пропущенный звонок');
      }
    }, 55000),
  };
  els.callOverlay.classList.remove('hidden');
  renderCallUI();
  startCallRing('incoming');
  notifyIncomingCall(state.call, peer);
}

function notifyIncomingCall(call, peer) {
  const title = call.video ? 'Входящий видеозвонок' : 'Входящий звонок';
  const body = `${peer.name || 'Собеседник'} звонит в Cocogramm`;
  if (window.cocogrammDesktop?.notify) {
    try { window.cocogrammDesktop.notify({ title, body, chatId: call.chatId }); } catch (_) { /* ignore */ }
    return;
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && document.hasFocus()) return;
  try {
    const note = new Notification(title, {
      body,
      icon: 'assets/icon-192.png',
      badge: 'assets/icon-192.png',
      tag: `cocogramm-call-${call.id}`,
      silent: true,
    });
    note.onclick = () => {
      window.focus();
      if (state.chats.has(call.chatId)) openChat(call.chatId);
      note.close();
    };
  } catch (_) {
    /* ignore */
  }
}

function sendCallSignal(call, data) {
  if (!call || !state.call || state.call.id !== call.id) return;
  send({ type: 'call:signal', callId: call.id, data });
}

function createCallPeerConnection(call) {
  const pc = new RTCPeerConnection({ iceServers: CALL_ICE_SERVERS, bundlePolicy: 'max-bundle' });
  call.pc = pc;
  for (const track of call.localStream?.getTracks?.() || []) {
    pc.addTrack(track, call.localStream);
  }
  pc.onicecandidate = (event) => {
    if (event.candidate) sendCallSignal(call, { candidate: event.candidate.toJSON?.() || event.candidate });
  };
  pc.ontrack = (event) => {
    if (!state.call || state.call.id !== call.id) return;
    const stream = event.streams?.[0];
    if (stream) {
      call.remoteStream = stream;
      els.callRemoteVideo.srcObject = stream;
      els.callRemoteVideo.play?.().catch(() => {});
    }
    if (call.status !== 'active') markCallActive(call);
    renderCallUI();
  };
  pc.onconnectionstatechange = () => {
    if (!state.call || state.call.id !== call.id) return;
    if (pc.connectionState === 'connected') markCallActive(call);
    if (pc.connectionState === 'failed') finishCall('Связь прервалась');
  };
  return pc;
}

async function prepareCallMedia(call) {
  if (call.prepared || !state.call || state.call.id !== call.id) return;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: call.video ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
  });
  if (!state.call || state.call.id !== call.id) {
    stream.getTracks().forEach((track) => track.stop());
    return;
  }
  call.localStream = stream;
  els.callLocalVideo.srcObject = stream;
  createCallPeerConnection(call);
  call.prepared = true;
  const queued = call.pendingSignals.splice(0);
  for (const data of queued) {
    await applyCallSignal(call, data);
  }
  renderCallUI();
}

async function makeCallOffer(call) {
  if (!call.pc || !state.call || state.call.id !== call.id) return;
  const offer = await call.pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: call.video });
  await call.pc.setLocalDescription(offer);
  sendCallSignal(call, { description: call.pc.localDescription });
}

async function flushCallCandidates(call) {
  if (!call.pc || !call.pc.remoteDescription) return;
  const queued = call.pendingCandidates.splice(0);
  for (const candidate of queued) {
    try {
      await call.pc.addIceCandidate(candidate);
    } catch (_) {
      /* ignore */
    }
  }
}

async function applyCallSignal(call, data) {
  if (!data || !call.pc || !state.call || state.call.id !== call.id) return;
  try {
    if (data.description) {
      const description = data.description;
      if (description.type === 'offer') {
        await call.pc.setRemoteDescription(description);
        await flushCallCandidates(call);
        const answer = await call.pc.createAnswer();
        await call.pc.setLocalDescription(answer);
        sendCallSignal(call, { description: call.pc.localDescription });
      } else if (description.type === 'answer') {
        await call.pc.setRemoteDescription(description);
        await flushCallCandidates(call);
      }
    } else if (data.candidate) {
      if (!call.pc.remoteDescription) {
        call.pendingCandidates.push(data.candidate);
        return;
      }
      try {
        await call.pc.addIceCandidate(data.candidate);
      } catch (_) {
        /* поздний ICE — не критично */
      }
    }
  } catch (error) {
    console.warn('[call] signal', error.message);
  }
}

function handleCallSignal(message) {
  const call = state.call;
  if (!call || call.id !== message.callId || !message.data) return;
  if (!call.pc) {
    call.pendingSignals.push(message.data);
    return;
  }
  applyCallSignal(call, message.data);
}

async function acceptCall() {
  const call = state.call;
  if (!call || call.direction !== 'incoming' || call.status !== 'ringing') return;
  call.status = 'connecting';
  renderCallUI();
  stopCallRing();
  send({ type: 'call:accept', callId: call.id });
  try {
    await prepareCallMedia(call);
  } catch (error) {
    send({ type: 'call:end', callId: call.id });
    finishCall(callMediaErrorText(error));
  }
}

async function handleCallAccepted(message) {
  const call = state.call;
  if (!call || call.id !== message.callId || call.direction !== 'outgoing') return;
  call.status = 'connecting';
  renderCallUI();
  stopCallRing();
  try {
    await prepareCallMedia(call);
    await makeCallOffer(call);
  } catch (error) {
    send({ type: 'call:end', callId: call.id });
    finishCall(callMediaErrorText(error));
  }
}

function callMediaErrorText(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Разрешите доступ к микрофону и камере';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'Микрофон или камера не найдены';
  if (name === 'NotReadableError') return 'Микрофон или камера заняты другим приложением';
  if (name === 'OverconstrainedError') return 'Камера не поддерживает нужный формат';
  return 'Не удалось получить доступ к микрофону';
}

function markCallActive(call) {
  if (!call || call.status === 'active' || !state.call || state.call.id !== call.id) return;
  call.status = 'active';
  call.startedAt = Date.now();
  stopCallRing();
  if (call.timerInterval) clearInterval(call.timerInterval);
  call.timerInterval = setInterval(() => {
    if (state.call?.id === call.id) {
      els.callTimer.textContent = formatCallDuration(Date.now() - call.startedAt);
    }
  }, 1000);
  renderCallUI();
}

function toggleCallMute() {
  const call = state.call;
  if (!call?.localStream) return;
  call.muted = !call.muted;
  call.localStream.getAudioTracks().forEach((track) => { track.enabled = !call.muted; });
  renderCallUI();
}

function toggleCallCamera() {
  const call = state.call;
  if (!call?.localStream) return;
  call.cameraOff = !call.cameraOff;
  call.localStream.getVideoTracks().forEach((track) => { track.enabled = !call.cameraOff; });
  els.callLocalVideo.classList.toggle('hidden', call.cameraOff);
  renderCallUI();
}

function hangUpCall() {
  const call = state.call;
  if (!call) return;
  if (call.status === 'ringing' && call.direction === 'outgoing') {
    send({ type: 'call:cancel', callId: call.id });
    finishCall('Звонок отменён');
    return;
  }
  if (call.status === 'ringing' && call.direction === 'incoming') {
    send({ type: 'call:decline', callId: call.id });
    finishCall('Звонок отклонён');
    return;
  }
  send({ type: 'call:end', callId: call.id });
  finishCall('Звонок завершён');
}

function finishCall(text) {
  const call = state.call;
  if (!call) {
    hideCallOverlay();
    return;
  }
  state.call = null;
  clearTimeout(call.timeoutTimer);
  if (call.timerInterval) clearInterval(call.timerInterval);
  stopCallRing();
  stopCallMedia(call);
  clearTimeout(callHideTimer);
  if (els.callOverlay) {
    els.callOverlay.classList.remove('video-active');
    els.callStatus.classList.remove('pulse');
    els.callStatus.textContent = text || 'Звонок завершён';
    els.callTimer.textContent = '';
    els.callActions.innerHTML = '';
  }
  if (text) toast(text, 'info', 'phone-off');
  callHideTimer = setTimeout(hideCallOverlay, 1200);
}

function bindCallEvents() {
  if (!els.callActions) return;
  els.callActions.addEventListener('click', (event) => {
    const button = event.target.closest('[data-call-action]');
    if (!button) return;
    const action = button.dataset.callAction;
    if (action === 'accept') acceptCall();
    else if (action === 'decline' || action === 'hangup') hangUpCall();
    else if (action === 'mute') toggleCallMute();
    else if (action === 'camera') toggleCallCamera();
  });
}

/* ---------- money & gifts UI ---------- */

function bonusState() {
  const last = Number(state.me?.lastBonusAt) || 0;
  const wait = 24 * 60 * 60 * 1000;
  const left = last + wait - Date.now();
  if (left <= 0) return { available: true, label: 'Забрать 250 монет', short: '+250' };
  const hours = Math.ceil(left / 3600000);
  const label = hours >= 2 ? `Бонус через ${hours} ч` : `Бонус через ${Math.max(1, Math.ceil(left / 60000))} мин`;
  return { available: false, label, short: label };
}

function syncCoinUI() {
  if (!state.me) return;
  updateSelfUI();
  $$('[data-balance]').forEach((el) => {
    el.textContent = fmtCoins(state.me.coins);
  });
  const bonus = bonusState();
  $$('[data-bonus-btn]').forEach((btn) => {
    btn.disabled = !bonus.available;
    const label = $('[data-bonus-label]', btn);
    if (label) label.textContent = bonus.label;
  });
  $$('[data-shop-balance]').forEach((el) => {
    el.textContent = fmtCoins(state.me.coins);
  });
}

function giftOfRecord(record) {
  return record?.gift || state.catalog.find((g) => g.id === record?.giftId) || null;
}

function giftWallHtml() {
  if (!state.gifts.length) {
    return `<div class="gift-wall-empty">
      ${icon('gift', 28)}
      <b>Пока ни одного подарка</b>
      <p>Приятно не только получать. Загляните в магазин — там живут розы, мишки и целые короны.</p>
      <button class="btn btn-soft" data-open-shop>${icon('gift', 15)} Открыть магазин</button>
    </div>`;
  }
  return state.gifts.map((record) => {
    const gift = giftOfRecord(record);
    if (!gift) return '';
    const converted = !!record.convertedAt;
    const credit = Math.floor((record.price || gift.price || 0) * 0.7);
    return `<div class="gift-tile ${converted ? 'converted' : ''}">
      <div class="gift-tile-art"><img src="${esc(giftArt(gift))}" alt="${esc(gift.name)}"></div>
      <b>${esc(gift.name)}</b>
      <small>от ${esc(record.fromUser?.name || 'друга')} · ${esc(fmtDate(record.createdAt))}</small>
      ${converted
        ? '<small class="converted-note">Обменян на монеты</small>'
        : `<button type="button" class="convert-btn" data-convert-gift="${esc(record.id)}">${icon('coin', 12)} Обменять +${credit}</button>`}
    </div>`;
  }).join('');
}

function syncGiftWall() {
  $$('[data-gift-wall]').forEach((wall) => {
    wall.innerHTML = giftWallHtml();
  });
  $$('[data-gift-count]').forEach((el) => {
    el.textContent = String(state.gifts.length);
  });
}

/* ---------- emoji ---------- */

function buildEmojiPicker() {
  if (!els.emojiPicker) return;
  els.emojiPicker.innerHTML = EMOJIS.map((emoji) => `<button type="button" data-emoji="${emoji}" aria-label="${emoji}">${emoji}</button>`).join('');
}

function insertEmoji(emoji) {
  const input = els.messageInput;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = `${input.value.slice(0, start)}${emoji}${input.value.slice(end)}`;
  input.selectionStart = input.selectionEnd = start + emoji.length;
  autoResizeInput();
  input.focus();
}

function autoResizeInput() {
  const input = els.messageInput;
  if (!input) return;
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
}

/* ---------- composer ---------- */

function renderReplyBar() {
  const { replyTo, edit } = state.pending;
  const show = !!(replyTo || edit);
  els.replyBar.classList.toggle('hidden', !show);
  if (!show) return;
  if (edit) {
    els.replyName.textContent = 'Редактирование';
    els.replyText.textContent = edit.text || 'Сообщение';
  } else {
    els.replyName.textContent = replyTo.senderId === state.me?.id ? 'Вы' : senderName(replyTo.senderId);
    els.replyText.textContent = messagePreviewText(replyTo);
  }
  syncSendIcon();
}

function syncSendIcon() {
  if (state.sendBusy) return;
  els.sendBtn.innerHTML = icon(state.pending.edit ? 'check' : 'send', 18);
}

function clearReplyAndEdit({ clearInput = false } = {}) {
  state.pending.replyTo = null;
  state.pending.edit = null;
  renderReplyBar();
  if (clearInput) {
    els.messageInput.value = '';
    autoResizeInput();
  }
  syncSendIcon();
}

function setSendBusy(busy) {
  state.sendBusy = busy;
  els.sendBtn.disabled = busy;
  els.sendBtn.innerHTML = busy ? '<span class="spin-ring"></span>' : icon(state.pending.edit ? 'check' : 'send', 18);
}

function resetSendButton() {
  setSendBusy(false);
  syncSendIcon();
}

function renderAttachTray() {
  const files = state.pending.files;
  els.attachTray.classList.toggle('hidden', !files.length);
  els.attachTray.innerHTML = files.map((entry, index) => `
    <div class="attach-item">
      ${entry.preview ? `<img src="${esc(entry.preview)}" alt="">` : icon('file', 19)}
      <span class="name">${esc(entry.file.name || 'файл')}</span>
      <button type="button" data-remove-attach="${index}" aria-label="Убрать файл">${icon('close', 12)}</button>
    </div>`).join('');
}

function clearAttachments() {
  state.pending.files.forEach((entry) => {
    if (entry.preview) URL.revokeObjectURL(entry.preview);
  });
  state.pending.files = [];
  renderAttachTray();
}

function addFiles(fileList) {
  const incoming = [...fileList];
  if (!incoming.length) return;
  let added = 0;
  for (const file of incoming) {
    if (state.pending.files.length >= 6) {
      toast('Можно прикрепить не больше 6 файлов', 'error');
      break;
    }
    if (!file || file.size > 25 * 1024 * 1024) {
      toast(`Файл «${file?.name || 'файл'}» больше 25 МБ`, 'error');
      continue;
    }
    const duplicate = state.pending.files.some((entry) => entry.file.name === file.name && entry.file.size === file.size && entry.file.lastModified === file.lastModified);
    if (duplicate) continue;
    const isImage = /^image\/(jpeg|png|webp|gif)$/i.test(file.type);
    state.pending.files.push({
      file,
      preview: isImage ? URL.createObjectURL(file) : '',
      kind: isImage ? 'image' : 'file',
    });
    added += 1;
  }
  if (added) {
    renderAttachTray();
    toast(added === 1 ? 'Файл прикреплён' : `Прикреплено файлов: ${added}`, 'success', 'paperclip');
  }
}

async function uploadFile(entry) {
  const file = entry.file;
  const kind = entry.kind === 'image' ? 'image' : 'file';
  const url = apiUrl(`/api/upload?kind=${kind}&name=${encodeURIComponent(file.name || 'file')}`);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${state.token}`,
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Ошибка загрузки файла');
  return {
    path: data.path,
    name: data.name || file.name,
    size: data.size || file.size,
    mime: data.mime || file.type,
    kind: data.kind === 'image' ? 'image' : 'file',
  };
}

async function sendCurrentMessage() {
  if (!state.activeChatId || state.sendBusy) return;
  if (!state.connected) {
    toast('Нет связи с сервером', 'error', 'wifi');
    return;
  }
  if (state.pending.edit) {
    const text = els.messageInput.value.trim();
    if (!text) {
      toast('Сообщение не может быть пустым', 'error');
      return;
    }
    const ok = send({ type: 'message:edit', messageId: state.pending.edit.id, text });
    if (ok) {
      clearReplyAndEdit({ clearInput: true });
      els.messageInput.focus();
    }
    return;
  }

  const text = els.messageInput.value.trim();
  const files = [...state.pending.files];
  if (!text && !files.length) return;
  setSendBusy(true);
  try {
    const attachments = [];
    for (const entry of files) {
      attachments.push(await uploadFile(entry));
    }
    const replyId = state.pending.replyTo?.id || null;
    const ok = send({
      type: 'message:send',
      chatId: state.activeChatId,
      text,
      attachments,
      replyToId: replyId,
    });
    if (!ok) throw new Error('Нет соединения');
    els.messageInput.value = '';
    autoResizeInput();
    clearAttachments();
    clearReplyAndEdit();
  } catch (error) {
    toast(error.message || 'Не удалось отправить сообщение', 'error');
  } finally {
    setSendBusy(false);
  }
}

function handleTypingDraft() {
  if (!state.activeChatId || !state.connected) return;
  const text = els.messageInput.value;
  if (!text.trim()) return;
  const now = Date.now();
  if (now - state.typingSentAt < 2200) return;
  state.typingSentAt = now;
  send({ type: 'typing', chatId: state.activeChatId });
}

/* ---------- basic actions ---------- */

function openDmWithUser(userId) {
  if (!userId) return;
  send({ type: 'chat:dm', userId });
}

function openChatFromSidebar(chatId) {
  openChat(chatId);
}

function setSideTab(tab) {
  state.sideTab = tab === 'people' ? 'people' : 'chats';
  renderSidebar();
}

function showLightbox(src) {
  const overlay = document.createElement('div');
  overlay.className = 'lightbox';
  overlay.innerHTML = `<button type="button" class="lightbox-close" aria-label="Закрыть">${icon('close', 22)}</button><img src="${esc(src)}" alt="">`;
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay || event.target.closest('.lightbox-close')) overlay.remove();
  });
  document.body.append(overlay);
}

function scrollToMessage(messageId) {
  const node = $(`[data-msg-id="${CSS.escape(messageId)}"]`, els.messagesList);
  if (!node) {
    toast('Это сообщение выше в истории');
    return;
  }
  node.scrollIntoView({ behavior: 'smooth', block: 'center' });
  node.classList.add('highlight');
  setTimeout(() => node.classList.remove('highlight'), 1600);
}

function replyToMessage(messageId) {
  const messages = state.messages.get(state.activeChatId) || [];
  const message = messages.find((m) => m.id === messageId);
  if (!message) return;
  state.pending.replyTo = message;
  state.pending.edit = null;
  renderReplyBar();
  els.messageInput.focus();
}

function startEditingMessage(messageId) {
  const messages = state.messages.get(state.activeChatId) || [];
  const message = messages.find((m) => m.id === messageId);
  if (!message) return;
  if (message.senderId !== state.me?.id || message.kind !== 'text') {
    toast('Это сообщение нельзя изменить', 'error');
    return;
  }
  state.pending.edit = message;
  state.pending.replyTo = null;
  clearAttachments();
  els.messageInput.value = message.text || '';
  autoResizeInput();
  renderReplyBar();
  els.messageInput.focus();
  els.messageInput.setSelectionRange(els.messageInput.value.length, els.messageInput.value.length);
}

function sendQuickText(text) {
  if (!state.activeChatId || !state.connected) return;
  send({ type: 'message:send', chatId: state.activeChatId, text, attachments: [] });
}

/* ---------- gift overlay ---------- */

let giftOverlayTimer = null;

function showGiftOverlay(record) {
  const gift = giftOfRecord(record);
  if (!gift || !els.giftOverlay) return;
  clearTimeout(giftOverlayTimer);
  const from = record.fromUser?.name || 'друг';
  els.giftOverlay.innerHTML = `
    <div class="gift-confetti" data-gift-confetti aria-hidden="true"></div>
    <div class="gift-pop">
      <div class="gift-pop-art"><img src="${esc(giftArt(gift))}" alt="${esc(gift.name)}"></div>
      <span class="gift-pop-kicker">${icon('sparkles', 12)} вам подарок</span>
      <h2>${esc(gift.name)}</h2>
      <p><b>${esc(from)}</b> отправил(а) вам подарок в Cocogramm</p>
      ${record.note ? `<p class="gift-pop-message">«${esc(record.note)}»</p>` : ''}
      <div class="gift-pop-actions">
        <button type="button" class="btn btn-primary" data-gift-thanks>${icon('heart', 16)} Сказать спасибо</button>
        <button type="button" class="btn btn-ghost" data-gift-close>Закрыть</button>
      </div>
    </div>`;
  els.giftOverlay.classList.remove('hidden');
  spawnConfetti(72, $('[data-gift-confetti]', els.giftOverlay));
  playChime('gift');
  const thanks = $('[data-gift-thanks]', els.giftOverlay);
  if (thanks) {
    thanks.addEventListener('click', () => {
      if (state.connected && record.chatId) {
        send({ type: 'message:send', chatId: record.chatId, text: `Спасибо за ${gift.name.toLowerCase()}! 💕`, attachments: [] });
        if (state.chats.has(record.chatId)) openChat(record.chatId);
      }
      hideGiftOverlay();
    });
  }
  const close = $('[data-gift-close]', els.giftOverlay);
  if (close) close.addEventListener('click', hideGiftOverlay);
  els.giftOverlay.onclick = (event) => {
    if (event.target === els.giftOverlay) hideGiftOverlay();
  };
  giftOverlayTimer = setTimeout(() => {
    if (!els.giftOverlay.classList.contains('hidden')) hideGiftOverlay();
  }, 12000);
}

function hideGiftOverlay() {
  clearTimeout(giftOverlayTimer);
  if (!els.giftOverlay) return;
  els.giftOverlay.classList.add('hidden');
  els.giftOverlay.innerHTML = '';
}

/* ---------- events ---------- */

function bindEvents() {
  els.authForm.addEventListener('submit', submitAuth);
  els.codeForm.addEventListener('submit', submitCode);
  els.codeBack.addEventListener('click', backToAuth);
  els.codeResend.addEventListener('click', resendCode);
  els.codeInput.addEventListener('input', () => {
    const digits = els.codeInput.value.replace(/\D/g, '').slice(0, 6);
    if (els.codeInput.value !== digits) els.codeInput.value = digits;
  });
  $$('.auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => setAuthMode(tab.dataset.authMode));
  });
  els.authSwitch.addEventListener('click', (event) => {
    if (event.target.closest('#auth-switch-inner')) {
      setAuthMode(state.authMode === 'login' ? 'register' : 'login');
    }
  });
  els.passwordToggle.addEventListener('click', () => {
    const visible = els.authPassword.type === 'text';
    els.authPassword.type = visible ? 'password' : 'text';
    els.passwordToggle.innerHTML = icon(visible ? 'eye' : 'eye-off', 18);
  });

  els.sideTabs.forEach((tab) => tab.addEventListener('click', () => setSideTab(tab.dataset.sideTab)));
  els.sideSearch.addEventListener('input', () => {
    state.search = els.sideSearch.value;
    renderSidebar();
  });
  els.searchClear.addEventListener('click', () => {
    state.search = '';
    els.sideSearch.value = '';
    renderSidebar();
    els.sideSearch.focus();
  });

  els.chatsList.addEventListener('click', (event) => {
    const action = event.target.closest('[data-side-action]');
    if (action) {
      handleSideAction(action.dataset.sideAction);
      return;
    }
    const item = event.target.closest('[data-chat-id]');
    if (item) openChatFromSidebar(item.dataset.chatId);
  });
  els.peopleList.addEventListener('click', (event) => {
    const action = event.target.closest('[data-side-action]');
    if (action) {
      handleSideAction(action.dataset.sideAction);
      return;
    }
    const person = event.target.closest('[data-person-id]');
    if (person) openDmWithUser(person.dataset.personId);
  });

  $('#new-group-btn').addEventListener('click', createGroupFlow);
  $('#my-profile-btn').addEventListener('click', openMyProfile);
  $('#open-shop-btn').addEventListener('click', () => openShop());
  $('#open-settings-btn').addEventListener('click', openSettings);
  $('#empty-find-btn').addEventListener('click', () => setSideTab('people'));
  $('#empty-shop-btn').addEventListener('click', () => openShop());

  $('#back-btn').addEventListener('click', closeChat);
  $('#chat-peer-btn').addEventListener('click', openChatInfo);
  $('#chat-info-btn').addEventListener('click', openChatInfo);
  $('#chat-gift-btn').addEventListener('click', () => openShop(state.activeChatId));
  $('#chat-call-btn').addEventListener('click', () => startCall(false));
  $('#chat-video-btn').addEventListener('click', () => startCall(true));
  bindCallEvents();

  els.sendBtn.addEventListener('click', sendCurrentMessage);
  els.messageInput.addEventListener('input', () => {
    autoResizeInput();
    handleTypingDraft();
  });
  els.messageInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && window.innerWidth > 820) {
      event.preventDefault();
      sendCurrentMessage();
    }
  });
  els.messageInput.addEventListener('paste', (event) => {
    const files = [...(event.clipboardData?.files || [])];
    if (files.length) {
      event.preventDefault();
      addFiles(files);
    }
  });
  els.replyCancel.addEventListener('click', () => {
    const wasEditing = !!state.pending.edit;
    clearReplyAndEdit({ clearInput: wasEditing });
  });

  $('#attach-btn').addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', () => {
    addFiles(els.fileInput.files || []);
    els.fileInput.value = '';
  });
  els.attachTray.addEventListener('click', (event) => {
    const remove = event.target.closest('[data-remove-attach]');
    if (!remove) return;
    const index = Number(remove.dataset.removeAttach);
    const [entry] = state.pending.files.splice(index, 1);
    if (entry?.preview) URL.revokeObjectURL(entry.preview);
    renderAttachTray();
  });

  els.emojiBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    els.emojiPicker.classList.toggle('hidden');
  });
  els.emojiPicker.addEventListener('click', (event) => {
    const button = event.target.closest('[data-emoji]');
    if (!button) return;
    insertEmoji(button.dataset.emoji);
  });

  els.messagesScroll.addEventListener('scroll', () => {
    if (!state.activeChatId) return;
    updateScrollWidgets();
    if (isNearBottom()) {
      state.newBelow.set(state.activeChatId, 0);
      updateScrollWidgets();
      markRead(state.activeChatId);
    }
    if (els.messagesScroll.scrollTop < 80) {
      const messages = state.messages.get(state.activeChatId) || [];
      if (messages.length && state.hasMore.get(state.activeChatId) && !state.loadingMore.has(state.activeChatId)) {
        loadMessages(state.activeChatId, { beforeId: messages[0].id });
      }
    }
  });
  els.scrollBottom.addEventListener('click', () => {
    scrollToBottom('smooth');
    if (state.activeChatId) markRead(state.activeChatId);
  });

  els.messagesList.addEventListener('click', (event) => {
    const more = event.target.closest('[data-msg-more]');
    if (more) {
      openMessageMenu(more.dataset.msgMore);
      return;
    }
    const reaction = event.target.closest('[data-reaction]');
    if (reaction) {
      toggleReaction(reaction.dataset.messageId, reaction.dataset.reaction);
      return;
    }
    const reply = event.target.closest('[data-reply-target]');
    if (reply) {
      scrollToMessage(reply.dataset.replyTarget);
      return;
    }
    const image = event.target.closest('[data-image]');
    if (image) {
      showLightbox(image.dataset.image);
      return;
    }
    const quick = event.target.closest('[data-quick-text]');
    if (quick) {
      sendQuickText(quick.dataset.quickText);
      return;
    }
    if (event.target.closest('[data-quick-gift]')) {
      openShop(state.activeChatId);
    }
  });

  els.modalRoot.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) {
      closeModal();
    }
  });

  document.addEventListener('click', (event) => {
    if (!els.emojiPicker.classList.contains('hidden') && !event.target.closest('#emoji-picker') && !event.target.closest('#emoji-btn')) {
      els.emojiPicker.classList.add('hidden');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!els.giftOverlay.classList.contains('hidden')) {
        hideGiftOverlay();
        return;
      }
      if (!els.emojiPicker.classList.contains('hidden')) {
        els.emojiPicker.classList.add('hidden');
        return;
      }
      if (state.modal) {
        closeModal();
        return;
      }
      if (window.innerWidth <= 820 && state.activeChatId) closeChat();
    }
  });

  document.addEventListener('pointerdown', () => ensureAudio(), { once: true });

  window.addEventListener('online', () => {
    state.online = true;
    toast('Соединение вернулось', 'success', 'wifi');
    if (!state.connected) scheduleReconnect(true);
  });
  window.addEventListener('offline', () => {
    state.online = false;
    toast('Нет интернета', 'error', 'wifi');
    updateConnectionUI();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (state.activeChatId && state.connected) markRead(state.activeChatId);
      if (!state.connected) scheduleReconnect(true);
    }
  });
}

function handleSideAction(action) {
  if (action === 'people') {
    setSideTab('people');
  } else if (action === 'invite') {
    openInvite();
  }
}

/* ============================================================
   Модальные окна
   ============================================================ */

function modalMarkup({ title = '', sub = '', size = '', body = '', foot = '', footClass = '', noPad = false, hideHead = false }) {
  return `<div class="modal-overlay" data-modal-overlay>
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title || 'Cocogramm')}">
      ${hideHead ? '' : `<div class="modal-head">
        <h3>${esc(title)}${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</h3>
        <button type="button" class="modal-close" data-close aria-label="Закрыть">${icon('close', 18)}</button>
      </div>`}
      <div class="modal-body${noPad ? ' no-pad' : ''}">${body}</div>
      ${foot ? `<div class="modal-foot${footClass ? ` ${footClass}` : ''}">${foot}</div>` : ''}
    </div>
  </div>`;
}

function openModal(config) {
  state.modal = { kind: config.kind || 'default', ...(config.data || {}) };
  els.modalRoot.innerHTML = modalMarkup(config);
  setModalOpenClass(true);
  requestAnimationFrame(() => {
    const focusable = $('[data-autofocus]', els.modalRoot);
    if (focusable) {
      focusable.focus();
      if (typeof focusable.select === 'function' && focusable.tagName === 'INPUT') focusable.select();
    }
  });
}

function closeModal() {
  state.modal = null;
  els.modalRoot.innerHTML = '';
  setModalOpenClass(false);
  if (typeof clearEmailTimer === 'function') clearEmailTimer();
}

function modalBodyScroll() {
  return $('.modal-body', els.modalRoot)?.scrollTop || 0;
}

function restoreModalScroll(top) {
  const body = $('.modal-body', els.modalRoot);
  if (body) body.scrollTop = top;
}

function isProfileModalOpen() {
  return state.modal?.kind === 'profile';
}

function isEditProfileOpen() {
  return state.modal?.kind === 'edit-profile';
}

function refreshProfileModal() {
  if (!isProfileModalOpen()) return;
  openMyProfile({ keepScroll: true });
}

function isUserProfileOpen(userId) {
  return state.modal?.kind === 'user-profile' && (!userId || state.modal.userId === userId);
}

function refreshUserProfileModal(userId) {
  if (!isUserProfileOpen(userId)) return;
  openUserProfile(state.modal.userId, { keepScroll: true });
}

function isGroupInfoOpen(chatId) {
  return state.modal?.kind === 'group-info' && (!chatId || state.modal.chatId === chatId);
}

/* ---------- мой профиль ---------- */

function profileBadges(user) {
  const items = [];
  if (user.isAdmin) items.push(`<span class="badge">${icon('crown', 12)} создатель Cocogramm</span>`);
  if (user.online) items.push(`<span class="badge mint">${icon('wifi', 12)} в сети</span>`);
  return items.join('');
}

function openMyProfile({ keepScroll = false } = {}) {
  if (!state.me) return;
  const scroll = keepScroll ? modalBodyScroll() : 0;
  const me = state.me;
  const bonus = bonusState();
  const giftCount = state.gifts.length;
  const body = `
    <div class="profile-hero"></div>
    <div class="profile-main">
      <div class="profile-avatar">
        ${avatarHtml(me, 'avatar-xl', { ring: true })}
      </div>
      <div class="profile-name-row">
        <h3>${esc(me.name)}</h3>
        ${me.isAdmin ? `<span class="badge">${icon('crown', 12)}</span>` : ''}
      </div>
      <p class="profile-handle">@${esc(me.username)}</p>
      <p class="profile-bio">${me.bio ? esc(me.bio) : 'Пара тёплых слов о себе — и профиль станет уютнее.'}</p>
      <div class="profile-badges">
        <span class="badge">${icon('gift', 12)} ${giftCount} ${plural(giftCount, ['подарок', 'подарка', 'подарков'])}</span>
        <span class="badge mint">${icon('coin', 12)} ${fmtCoins(me.coins)} монет</span>
      </div>
      <div class="profile-actions">
        <button type="button" class="btn btn-primary" data-edit-profile>${icon('edit', 16)} Изменить профиль</button>
        <button type="button" class="btn btn-ghost" data-open-shop>${icon('gift', 16)} Магазин</button>
      </div>

      <div class="profile-section">
        <h4>Кошелёк</h4>
        <div class="wallet-card">
          <span class="wallet-coin">${icon('coin', 24)}</span>
          <div><b data-balance>${fmtCoins(me.coins)}</b><span>монет на счету</span></div>
          <button type="button" class="btn btn-soft" data-open-shop>Подарить</button>
        </div>
        <button type="button" class="bonus-btn" style="width:100%;margin-top:8px;display:flex;align-items:center;justify-content:space-between" data-bonus-btn ${bonus.available ? '' : 'disabled'}>
          <b>${icon('sparkles', 15)} <span data-bonus-label>${esc(bonus.label)}</span></b>
          <span>каждые 24 часа</span>
        </button>
        <form class="promo-row" data-promo-form>
          <input data-promo-input placeholder="Промокод" maxlength="24" autocomplete="off" spellcheck="false">
          <button type="submit" class="btn btn-primary">Активировать</button>
        </form>
        <p class="shop-hint">Подарки можно обменивать на монеты — 70% стоимости вернётся в кошелёк.</p>
      </div>

      <div class="profile-section">
        <h4>Мои подарки</h4>
        <div class="gift-wall" data-gift-wall></div>
      </div>
    </div>`;
  const foot = `<button type="button" class="btn btn-ghost" data-open-invite>${icon('users', 16)} Позвать друга</button>
    <button type="button" class="btn btn-danger" data-logout>${icon('logout', 16)} Выйти</button>`;
  openModal({ kind: 'profile', title: 'Мой профиль', sub: 'так вас видят другие', size: 'medium', body, foot, footClass: 'between', noPad: true });

  syncGiftWall();
  syncCoinUI();
  restoreModalScroll(scroll);

  const bind = (selector, event, handler) => {
    const node = $(selector, els.modalRoot);
    if (node) node.addEventListener(event, handler);
  };
  bind('[data-edit-profile]', 'click', () => openEditProfile());
  bind('[data-open-shop]', 'click', () => openShop());
  bind('[data-open-invite]', 'click', () => openInvite());
  bind('[data-logout]', 'click', () => {
    closeModal();
    logout();
  });
  bind('[data-bonus-btn]', 'click', () => {
    if (!bonusState().available) return;
    send({ type: 'bonus:claim' });
  });
  const promoForm = $('[data-promo-form]', els.modalRoot);
  if (promoForm) {
    promoForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = $('[data-promo-input]', promoForm);
      const code = input.value.trim().toUpperCase();
      if (!code) {
        toast('Введите промокод', 'error');
        input.focus();
        return;
      }
      send({ type: 'promo:redeem', code });
      input.value = '';
    });
  }
  els.modalRoot.querySelectorAll('[data-convert-gift]').forEach((button) => {
    button.addEventListener('click', () => {
      const record = state.gifts.find((gift) => gift.id === button.dataset.convertGift);
      if (!record) return;
      const gift = giftOfRecord(record);
      openConfirm({
        title: 'Обменять подарок?',
        message: `«${gift?.name || 'Подарок'}» исчезнет из коллекции, а на счёт вернётся ${fmtCoins(Math.floor((record.price || 0) * 0.7))} монет.`,
        confirmLabel: 'Обменять',
        onConfirm: () => send({ type: 'gift:convert', giftId: record.id }),
      });
    });
  });
}

function openEditProfile() {
  if (!state.me) return;
  const me = state.me;
  let avatarPath = me.avatar || '';
  let uploading = false;
  const body = `
    <form id="edit-profile-form" novalidate>
      <div class="avatar-upload-wrap">
        <div class="profile-avatar">
          <span id="edit-avatar-preview">${avatarHtml(me, 'avatar-xl', { ring: true })}</span>
          <button type="button" class="profile-avatar-btn" data-pick-avatar aria-label="Сменить фото">${icon('camera', 15)}</button>
        </div>
        <div class="avatar-upload-actions">
          <button type="button" class="btn btn-soft" data-pick-avatar>${icon('camera', 15)} Сменить фото</button>
          ${me.avatar ? `<button type="button" class="btn btn-ghost" data-remove-avatar>Убрать</button>` : ''}
          <span>JPG, PNG или WEBP · до 5 МБ</span>
        </div>
      </div>
      <label class="field">
        <span>Ваше имя</span>
        <input id="edit-name" name="name" maxlength="40" value="${esc(me.name)}" placeholder="Как вас зовут?" required>
      </label>
      <label class="field">
        <span>О себе</span>
        <textarea id="edit-bio" name="bio" maxlength="140" rows="3" placeholder="Пара тёплых слов…">${esc(me.bio || '')}</textarea>
      </label>
      <input type="file" id="avatar-input" accept="image/jpeg,image/png,image/webp" hidden>
      <p class="form-hint">Фото и имя увидят все люди в Cocogramm.</p>
    </form>`;
  const foot = `<button type="button" class="btn btn-ghost" data-close>Отмена</button>
    <button type="submit" form="edit-profile-form" class="btn btn-primary" id="edit-profile-save">Сохранить</button>`;
  openModal({ kind: 'edit-profile', title: 'Изменить профиль', sub: 'имя, фото и пара слов', size: 'small', body, foot });

  const form = $('#edit-profile-form', els.modalRoot);
  const input = $('#avatar-input', els.modalRoot);
  const preview = $('#edit-avatar-preview', els.modalRoot);
  const saveBtn = $('#edit-profile-save', els.modalRoot);

  const setPreview = () => {
    if (!preview) return;
    preview.innerHTML = avatarPath
      ? `<span class="avatar avatar-xl avatar-ring"><img src="${esc(mediaUrl(avatarPath))}" alt=""></span>`
      : avatarHtml({ id: me.id, name: $('#edit-name', els.modalRoot)?.value.trim() || me.name }, 'avatar-xl', { ring: true });
  };

  els.modalRoot.querySelectorAll('[data-pick-avatar]').forEach((button) => {
    button.addEventListener('click', () => input.click());
  });
  const remove = $('[data-remove-avatar]', els.modalRoot);
  if (remove) {
    remove.addEventListener('click', () => {
      avatarPath = '';
      remove.remove();
      setPreview();
    });
  }
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      toast('Подойдёт JPG, PNG или WEBP', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast('Фото больше 5 МБ', 'error');
      return;
    }
    if (uploading) return;
    uploading = true;
    const previewUrl = URL.createObjectURL(file);
    if (preview) preview.innerHTML = `<span class="avatar avatar-xl avatar-ring"><img src="${esc(previewUrl)}" alt=""></span>`;
    try {
      const res = await fetch(apiUrl(`/api/upload?kind=avatar&name=${encodeURIComponent(file.name || 'avatar.jpg')}`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${state.token}`, 'Content-Type': file.type || 'image/jpeg' },
        body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Не удалось загрузить фото');
      avatarPath = data.path;
      toast('Фото обновлено', 'success', 'camera');
    } catch (error) {
      toast(error.message || 'Не удалось загрузить фото', 'error');
      setPreview();
    } finally {
      URL.revokeObjectURL(previewUrl);
      uploading = false;
    }
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (uploading) {
      toast('Фото ещё загружается…', 'error');
      return;
    }
    const name = $('#edit-name', els.modalRoot).value.trim();
    if (!name) {
      toast('Имя не может быть пустым', 'error');
      $('#edit-name', els.modalRoot).focus();
      return;
    }
    const bio = $('#edit-bio', els.modalRoot).value.trim();
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span class="spin-ring"></span> Сохраняем…';
    send({ type: 'me:update', name, bio, avatar: avatarPath });
    closeModal();
    setTimeout(() => openMyProfile(), 80);
  });
}

/* ---------- профиль другого человека ---------- */

function openUserProfile(userId, { keepScroll = false } = {}) {
  const user = userById(userId);
  if (!user) return;
  if (state.me && user.id === state.me.id) {
    openMyProfile();
    return;
  }
  const scroll = keepScroll ? modalBodyScroll() : 0;
  const sharedChats = [...state.chats.values()].filter((chat) => chat.type === 'group' && (chat.memberIds || []).includes(user.id));
  const body = `
    <div class="profile-hero"></div>
    <div class="profile-main">
      <div class="profile-avatar">${avatarHtml(user, 'avatar-xl', { ring: true })}</div>
      <div class="profile-name-row">
        <h3>${esc(user.name)}</h3>
        ${user.isAdmin ? `<span class="badge" title="Создатель Cocogramm">${icon('crown', 12)}</span>` : ''}
      </div>
      <p class="profile-handle">@${esc(user.username)}</p>
      <p class="profile-bio">${user.bio ? esc(user.bio) : 'Этот человек пока не рассказал о себе.'}</p>
      <div class="profile-badges">
        ${user.online
          ? `<span class="badge mint">${icon('wifi', 12)} в сети</span>`
          : `<span class="badge">${icon('clock', 12)} ${esc(fmtLastSeen(user.lastSeen))}</span>`}
        ${user.createdAt ? `<span class="badge">${icon('sparkles', 12)} с ${esc(fmtDate(user.createdAt))}</span>` : ''}
        ${sharedChats.length ? `<span class="badge">${icon('users', 12)} ${sharedChats.length} ${plural(sharedChats.length, ['общая группа', 'общие группы', 'общих групп'])}</span>` : ''}
      </div>
      <div class="profile-actions">
        <button type="button" class="btn btn-primary" data-user-message>${icon('chat', 16)} Написать</button>
        <button type="button" class="btn btn-ghost" data-user-gift>${icon('gift', 16)} Подарить</button>
      </div>
      ${sharedChats.length ? `<div class="profile-section">
        <h4>Общие группы</h4>
        <div class="member-list">
          ${sharedChats.slice(0, 6).map((chat) => `
            <button type="button" class="member-row" data-group-open="${esc(chat.id)}">
              ${avatarHtml(chatEntity(chat), 'avatar-sm')}
              <span class="member-row-info"><b>${esc(chatTitle(chat))}</b><span>${(chat.memberIds || []).length} ${plural((chat.memberIds || []).length, ['участник', 'участника', 'участников'])}</span></span>
              ${icon('chevron-right', 15)}
            </button>`).join('')}
        </div>
      </div>` : ''}
    </div>`;
  openModal({ kind: 'user-profile', title: user.name, size: 'medium', body, noPad: true, data: { userId: user.id } });
  restoreModalScroll(scroll);

  const messageBtn = $('[data-user-message]', els.modalRoot);
  if (messageBtn) {
    messageBtn.addEventListener('click', () => {
      closeModal();
      openDmWithUser(user.id);
    });
  }
  const giftBtn = $('[data-user-gift]', els.modalRoot);
  if (giftBtn) {
    giftBtn.addEventListener('click', () => {
      closeModal();
      state.pendingGiftUserId = user.id;
      send({ type: 'chat:dm', userId: user.id });
    });
  }
  els.modalRoot.querySelectorAll('[data-group-open]').forEach((button) => {
    button.addEventListener('click', () => {
      const chat = state.chats.get(button.dataset.groupOpen);
      if (!chat) return;
      closeModal();
      openChat(chat.id);
    });
  });
}

/* ---------- настройки ---------- */

function notificationInfo() {
  if (!('Notification' in window)) {
    return { state: 'unavailable', label: 'Недоступно', hint: 'В этом приложении системные уведомления недоступны' };
  }
  if (Notification.permission === 'granted') return { state: 'granted', label: 'Включены', hint: 'Уведомления о новых сообщениях' };
  if (Notification.permission === 'denied') return { state: 'denied', label: 'Запрещены', hint: 'Разрешите уведомления в настройках браузера' };
  return { state: 'default', label: 'Выключены', hint: 'Нажмите, чтобы разрешить' };
}

function openSettings() {
  if (!state.me) return;
  const me = state.me;
  const notify = notificationInfo();
  const body = `
    <div class="settings-list">
      <button type="button" class="setting-row" data-edit-profile>
        ${avatarHtml(me, 'avatar-sm', { online: true })}
        <span class="setting-info"><b>${esc(me.name)}</b><span>@${esc(me.username)} · изменить профиль</span></span>
        ${icon('chevron-right', 16)}
      </button>
      <button type="button" class="setting-row" data-email-settings>
        <span class="setting-icon">${icon('mail', 19)}</span>
        <span class="setting-info"><b>${me.email ? esc(me.email) : 'Почта не добавлена'}</b><span>${me.email
          ? (me.emailVerified ? 'Подтверждена · код при входе с нового устройства' : 'Не подтверждена · введите код из письма')
          : 'Добавьте почту для защиты входа'}</span></span>
        ${icon('chevron-right', 16)}
      </button>
      <div class="setting-row">
        <span class="setting-icon">${icon('moon', 19)}</span>
        <span class="setting-info"><b>Тёмная тема</b><span>Розовая ночь вместо розового дня</span></span>
        <button type="button" class="switch ${state.theme === 'dark' ? 'on' : ''}" data-toggle-theme role="switch" aria-checked="${state.theme === 'dark'}" aria-label="Тёмная тема"></button>
      </div>
      <div class="setting-row">
        <span class="setting-icon">${icon('bell', 19)}</span>
        <span class="setting-info"><b>Push-уведомления</b><span id="push-hint">${esc(notify.hint)}</span></span>
        <span id="push-action">${notify.state === 'default'
          ? '<button type="button" class="btn btn-soft" style="height:32px;font-size:11px" data-request-notifications>Включить</button>'
          : `<span class="badge ${notify.state === 'granted' ? 'mint' : ''}">${esc(notify.label)}</span>`}</span>
      </div>
      <div class="setting-row">
        <span class="setting-icon">${icon('sparkles', 19)}</span>
        <span class="setting-info"><b>Звуки</b><span>Тихий перезвон на новые сообщения</span></span>
        <button type="button" class="switch ${state.sound ? 'on' : ''}" data-toggle-sound role="switch" aria-checked="${state.sound}" aria-label="Звуки"></button>
      </div>
      <button type="button" class="setting-row" data-open-invite>
        <span class="setting-icon">${icon('users', 19)}</span>
        <span class="setting-info"><b>Позвать друга</b><span>Поделитесь ссылкой на Cocogramm</span></span>
        ${icon('chevron-right', 16)}
      </button>
    </div>

    <div class="profile-section">
      <h4>О Cocogramm</h4>
      <div class="server-card">
        <b>${icon('heart', 14)} Cocogramm · ${esc(state.serverInfo?.version || '1.2.0')}</b>
        <div class="server-stats">
          <span><b>${state.serverInfo?.users ?? state.users.size}</b> ${plural(state.serverInfo?.users ?? state.users.size, ['человек', 'человека', 'человек'])}</span>
          <span><b>${state.serverInfo?.online ?? [...state.users.values()].filter((u) => u.online).length}</b> в сети</span>
          <span><b>${state.catalog.length}</b> подарков</span>
        </div>
        <p class="form-hint">Cocogramm работает в облаке — просто отправьте друзьям ссылку.</p>
      </div>
      <div class="settings-list">
        <button type="button" class="setting-row" data-open-invite>
          <span class="setting-icon">${icon('copy', 19)}</span>
          <span class="setting-info"><b>Скопировать приглашение</b><span>Ссылка и тёплые слова</span></span>
          ${icon('chevron-right', 16)}
        </button>
      </div>
    </div>

    <div class="profile-section">
      <h4>Приложение</h4>
      <div class="settings-list">
        <button type="button" class="setting-row" data-install-help>
          <span class="setting-icon">${icon('download', 19)}</span>
          <span class="setting-info"><b>Установить Cocogramm</b><span>На iPhone, Android или компьютер</span></span>
          ${icon('chevron-right', 16)}
        </button>
        <div class="setting-row">
          <span class="setting-icon">${icon('shield', 19)}</span>
          <span class="setting-info"><b>Ваши данные</b><span>Сообщения и подарки хранятся на защищённом сервере</span></span>
        </div>
      </div>
    </div>`;
  const foot = `<button type="button" class="btn btn-ghost" data-open-profile>${icon('user', 16)} Профиль</button>
    <button type="button" class="btn btn-danger" data-logout>${icon('logout', 16)} Выйти</button>`;
  openModal({ kind: 'settings', title: 'Настройки', sub: 'всё под вашим контролем', size: 'medium', body, foot, footClass: 'between' });

  const bind = (selector, event, handler) => {
    const node = $(selector, els.modalRoot);
    if (node) node.addEventListener(event, handler);
  };
  bind('[data-edit-profile]', 'click', () => openEditProfile());
  bind('[data-open-profile]', 'click', () => openMyProfile());
  bind('[data-open-invite]', 'click', () => openInvite());
  bind('[data-email-settings]', 'click', () => openEmailSettings());
  bind('[data-install-help]', 'click', () => openInstallHelp());
  bind('[data-logout]', 'click', () => {
    closeModal();
    logout();
  });
  bind('[data-toggle-theme]', 'click', (event) => {
    const button = event.currentTarget;
    setTheme(state.theme === 'dark' ? 'light' : 'dark');
    button.classList.toggle('on', state.theme === 'dark');
    button.setAttribute('aria-checked', state.theme === 'dark' ? 'true' : 'false');
  });
  bind('[data-toggle-sound]', 'click', (event) => {
    state.sound = !state.sound;
    storage.set(KEYS.sound, state.sound ? '1' : '0');
    event.currentTarget.classList.toggle('on', state.sound);
    event.currentTarget.setAttribute('aria-checked', state.sound ? 'true' : 'false');
    if (state.sound) {
      ensureAudio();
      playChime('message');
    }
    toast(state.sound ? 'Звуки включены' : 'Звуки выключены', 'success', state.sound ? 'bell' : 'bell-off');
  });
  bind('[data-request-notifications]', 'click', (event) => enablePushFromSettings(event));
  bind('[data-open-invite]', 'click', () => openInvite());
  els.modalRoot.querySelectorAll('[data-copy]').forEach((button) => {
    button.addEventListener('click', () => copyText(button.dataset.copy, 'Адрес скопирован'));
  });
  if (state.token) refreshPushSettings();
}

function openInstallHelp() {
  const base = state.apiBase || location.origin;
  const download = (file) => `${base}/downloads/${file}`;
  const body = `
    <div class="settings-list">
      <a class="setting-row" href="${esc(download('Cocogramm.exe'))}" download>
        <span class="setting-icon">${icon('download', 19)}</span>
        <span class="setting-info"><b>Windows · EXE</b><span>Приложение для Windows. Сервер уже в облаке — просто войдите.</span></span>
        ${icon('chevron-right', 16)}
      </a>
      <a class="setting-row" href="${esc(download('Cocogramm.apk'))}" download>
        <span class="setting-icon">${icon('sparkles', 19)}</span>
        <span class="setting-info"><b>Android · APK</b><span>Открывается через Chrome: push-уведомления, звонки и подарки.</span></span>
        ${icon('chevron-right', 16)}
      </a>
      <a class="setting-row" href="${esc(download('Cocogramm-unsigned.ipa'))}" download>
        <span class="setting-icon">${icon('heart', 19)}</span>
        <span class="setting-info"><b>iPhone · IPA</b><span>Unsigned IPA для чатов и звонков. Для push добавьте сайт на экран «Домой».</span></span>
        ${icon('chevron-right', 16)}
      </a>
      <div class="setting-row">
        <span class="setting-icon">${icon('server', 19)}</span>
        <span class="setting-info"><b>Или просто сайт</b><span>В Safari: «Поделиться» → «На экран Домой». Push работают на iOS 16.4+.</span></span>
      </div>
      <div class="setting-row">
        <span class="setting-icon">${icon('phone', 19)}</span>
        <span class="setting-info"><b>Звонки</b><span>Откройте личный чат и нажмите телефон или камеру. Разрешите микрофон и камеру.</span></span>
      </div>
      <div class="setting-row">
        <span class="setting-icon">${icon('shield', 19)}</span>
        <span class="setting-info"><b>Вход по коду</b><span>На новом устройстве Cocogramm пришлёт код на вашу почту. Это защищает аккаунт.</span></span>
      </div>
    </div>
    <p class="shop-hint"><b>Совет.</b> Все файлы и страница установки доступны по адресу <code>${esc(base)}/site/</code>.</p>`;
  openModal({
    kind: 'install-help',
    title: 'Как установить',
    sub: 'Cocogramm всегда под рукой',
    size: 'small',
    body,
    foot: `<button type="button" class="btn btn-primary" data-close>Понятно</button>`,
  });
}

/* ---------- приглашение ---------- */

function inviteText() {
  const url = state.apiBase || location.origin;
  return `Присоединяйся ко мне в Cocogramm — розовом мессенджере с подарками: ${url}`;
}

function openInvite() {
  const primary = state.apiBase || location.origin;
  const body = `
    <div class="empty-note" style="padding:8px 0 18px">
      <b>Теплее вместе 🌸</b>
      <p>Отправьте другу ссылку на Cocogramm. Ему достаточно открыть её в браузере или установить приложение.</p>
    </div>
    <div class="server-card">
      <b>${icon('heart', 14)} Ссылка на Cocogramm</b>
      <div class="server-url-row"><code>${esc(primary)}</code><button type="button" class="icon-btn small" data-copy="${esc(primary)}" aria-label="Скопировать">${icon('copy', 14)}</button></div>
      <p class="form-hint">Сервер работает в облаке. Другу достаточно открыть ссылку — компьютер и Wi-Fi не нужны.</p>
    </div>
    <label class="field">
      <span>Приглашение</span>
      <textarea readonly rows="3" data-invite-text>${esc(inviteText())}</textarea>
    </label>
    <div class="profile-actions" style="margin-top:0">
      <button type="button" class="btn btn-primary" data-copy-invite>${icon('copy', 16)} Скопировать приглашение</button>
      ${typeof navigator.share === 'function' ? `<button type="button" class="btn btn-ghost" data-share-invite>${icon('send', 16)} Поделиться</button>` : ''}
    </div>`;
  openModal({
    kind: 'invite',
    title: 'Позвать друга',
    sub: 'в облачный Cocogramm',
    size: 'small',
    body,
    foot: `<button type="button" class="btn btn-primary" data-close>Готово</button>`,
  });
  els.modalRoot.querySelectorAll('[data-copy]').forEach((button) => {
    button.addEventListener('click', () => copyText(button.dataset.copy, 'Адрес скопирован'));
  });
  const copyBtn = $('[data-copy-invite]', els.modalRoot);
  if (copyBtn) copyBtn.addEventListener('click', () => copyText(inviteText(), 'Приглашение скопировано'));
  const shareBtn = $('[data-share-invite]', els.modalRoot);
  if (shareBtn) {
    shareBtn.addEventListener('click', async () => {
      try {
        await navigator.share({ title: 'Cocogramm', text: inviteText(), url: primary });
      } catch (_) {
        /* пользователь отменил — это нормально */
      }
    });
  }
}

/* ---------- приветствие ---------- */

function openWelcome() {
  if (!state.me) return;
  const body = `
    <div class="gift-detail" style="padding-top:4px">
      <div class="gift-detail-art" style="--gift-wash:linear-gradient(135deg,#ffe3ee,#ffc9e1)">
        <img src="assets/logo.png" alt="">
      </div>
      <h3 style="margin-top:4px">Привет, ${esc(state.me.name)}!</h3>
      <p class="gift-desc">Добро пожаловать в Cocogramm — ваш личный розовый мессенджер. Здесь только настоящие люди и очень тёплые подарки.</p>
      <div class="profile-badges" style="justify-content:center">
        <span class="badge mint">${icon('coin', 12)} 2 000 монет на счёт</span>
        <span class="badge">${icon('gift', 12)} 12 подарков</span>
        <span class="badge">${icon('shield', 12)} только живые люди</span>
      </div>
      <div class="server-card" style="width:100%;text-align:left;margin-top:16px">
        <b>${icon('sparkles', 14)} Подарок на новоселье</b>
        <p class="form-hint">Введите промокод <code>COCO2026</code> в профиле — и получите ещё 5 000 монет. А раз в сутки забирайте бонус +250.</p>
      </div>
    </div>`;
  openModal({
    kind: 'welcome',
    title: 'Добро пожаловать 💕',
    size: 'small',
    body,
    foot: `<button type="button" class="btn btn-ghost" data-close>Осмотреться</button>
      <button type="button" class="btn btn-primary" data-open-shop>${icon('gift', 16)} К подаркам</button>`,
  });
  spawnConfetti(48);
  const shop = $('[data-open-shop]', els.modalRoot);
  if (shop) {
    shop.addEventListener('click', () => {
      closeModal();
      openShop();
    });
  }
}

/* ---------- подтверждение ---------- */

function openConfirm({ title, message, confirmLabel = 'Подтвердить', danger = false, onConfirm }) {
  const body = `<p class="profile-bio" style="margin:4px 0 8px">${esc(message)}</p>`;
  const foot = `<button type="button" class="btn btn-ghost" data-close>Отмена</button>
    <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${esc(confirmLabel)}</button>`;
  openModal({ kind: 'confirm', title, size: 'small', body, foot });
  state.modal.onConfirm = onConfirm;
  const button = $('[data-confirm]', els.modalRoot);
  if (button) {
    button.addEventListener('click', () => {
      const action = state.modal?.onConfirm;
      closeModal();
      if (typeof action === 'function') action();
    });
  }
}

/* ============================================================
   Магазин подарков
   ============================================================ */

function dmChats() {
  return [...state.chats.values()]
    .filter((chat) => chat.type === 'dm' && !!otherMember(chat))
    .sort((a, b) => (b.lastMessageAt || b.createdAt || 0) - (a.lastMessageAt || a.createdAt || 0));
}

function resolveShopRecipient(chatId) {
  const explicit = chatId ? state.chats.get(chatId) : null;
  if (explicit && explicit.type === 'dm' && otherMember(explicit)) return explicit.id;
  const previous = state.shop.recipientChatId ? state.chats.get(state.shop.recipientChatId) : null;
  if (previous && previous.type === 'dm' && otherMember(previous)) return previous.id;
  const active = state.activeChatId ? state.chats.get(state.activeChatId) : null;
  if (active && active.type === 'dm' && otherMember(active)) return active.id;
  return dmChats()[0]?.id || null;
}

function recipientChipHtml(chat, active) {
  const entity = chatEntity(chat);
  return `<button type="button" class="recipient-chip ${active ? 'active' : ''}" data-shop-recipient="${esc(chat.id)}">
    ${avatarHtml(entity, 'mini-avatar')}
    <span>${esc(chatTitle(chat))}</span>
  </button>`;
}

function openShop(chatId) {
  if (!state.me) return;
  const recipientId = resolveShopRecipient(chatId);
  state.shop.recipientChatId = recipientId;
  const dms = dmChats();
  const recipientChat = recipientId ? state.chats.get(recipientId) : null;
  const recipient = recipientChat ? otherMember(recipientChat) : null;
  const bonus = bonusState();

  const chips = dms.length ? `<div class="recipient-chips">${dms.map((chat) => recipientChipHtml(chat, chat.id === recipientId)).join('')}</div>` : '';
  const recipientLine = recipient
    ? `<div class="shop-recipient" style="margin-top:0">
        ${avatarHtml(recipient, 'mini-avatar', { online: recipient.online })}
        <span>для <b>${esc(recipient.name)}</b></span>
        <button type="button" data-pick-recipient>сменить</button>
      </div>`
    : `<div class="shop-hint">Подарки отправляются в личных чатах. <b>Найдите человека</b> во вкладке «Люди» — и возвращайтесь за подарком.</div>`;

  const grid = state.catalog.map((gift) => `
    <button type="button" class="gift-card-shop" data-shop-gift="${esc(gift.id)}">
      <span class="rarity" style="--rarity-color:${esc(gift.rarityColor || '#ff8fbc')}">${esc(gift.rarityLabel || '')}</span>
      <span class="shop-art"><img src="${esc(giftArt(gift))}" alt="${esc(gift.name)}" loading="lazy"></span>
      <b>${esc(gift.name)}</b>
      <span class="shop-price">${icon('coin', 13)} ${fmtCoins(gift.price)}</span>
    </button>`).join('');

  const body = `
    <div class="shop-top">
      <div class="wallet-hero">
        <span class="coin-big">${icon('coin', 24)}</span>
        <div><b data-shop-balance>${fmtCoins(state.me.coins)}</b><span>монет · ваш кошелёк</span></div>
      </div>
      <button type="button" class="bonus-btn" data-bonus-btn ${bonus.available ? '' : 'disabled'}>
        <b>${icon('sparkles', 14)} <span data-bonus-label>${esc(bonus.label)}</span></b>
        <span>ежедневный бонус</span>
      </button>
    </div>
    ${recipientLine}
    ${chips ? `<div class="list-section-label" style="padding:0 20px 8px">Кому подарить</div>${chips}` : ''}
    <div class="shop-grid">${grid}</div>
    <form class="promo-row" data-promo-form>
      <input data-promo-input placeholder="Промокод" maxlength="24" autocomplete="off" spellcheck="false">
      <button type="submit" class="btn btn-primary">Активировать</button>
    </form>
    <p class="shop-hint">Подарок появится в чате и в коллекции получателя. Обменять подарок на монеты можно в профиле — вернётся 70% стоимости.</p>`;

  openModal({
    kind: 'shop',
    title: 'Магазин подарков',
    sub: recipient ? `для ${recipient.name}` : 'выберите получателя',
    size: 'wide',
    body,
    foot: `<button type="button" class="btn btn-ghost" data-open-profile>${icon('gift', 16)} Мои подарки</button>
      <button type="button" class="btn btn-primary" data-close>Закрыть</button>`,
    footClass: 'between',
    noPad: true,
  });

  els.modalRoot.querySelectorAll('[data-shop-recipient]').forEach((button) => {
    button.addEventListener('click', () => openShop(button.dataset.shopRecipient));
  });
  els.modalRoot.querySelectorAll('[data-shop-gift]').forEach((button) => {
    button.addEventListener('click', () => openGiftDetail(button.dataset.shopGift));
  });
  const pick = $('[data-pick-recipient]', els.modalRoot);
  if (pick) pick.addEventListener('click', () => openShop());
  const bonusBtn = $('[data-bonus-btn]', els.modalRoot);
  if (bonusBtn) {
    bonusBtn.addEventListener('click', () => {
      if (!bonusState().available) return;
      send({ type: 'bonus:claim' });
    });
  }
  const promoForm = $('[data-promo-form]', els.modalRoot);
  if (promoForm) {
    promoForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = $('[data-promo-input]', promoForm);
      const code = input.value.trim().toUpperCase();
      if (!code) {
        toast('Введите промокод', 'error');
        input.focus();
        return;
      }
      send({ type: 'promo:redeem', code });
      input.value = '';
    });
  }
  const profileBtn = $('[data-open-profile]', els.modalRoot);
  if (profileBtn) profileBtn.addEventListener('click', () => openMyProfile());
  syncCoinUI();
}

function giftRecipient() {
  const chat = state.shop.recipientChatId ? state.chats.get(state.shop.recipientChatId) : null;
  if (!chat || chat.type !== 'dm') return { chat: null, user: null };
  return { chat, user: otherMember(chat) };
}

function openGiftDetail(giftId) {
  const gift = state.catalog.find((g) => g.id === giftId);
  if (!gift) return;
  const { user: recipient } = giftRecipient();
  const wash = giftWashes[gift.rarity] || giftWashes.common;
  const enough = state.me ? state.me.coins >= gift.price : false;
  const body = `
    <div class="gift-detail" style="--gift-wash:linear-gradient(135deg,${wash[0]},${wash[1]})">
      <div class="gift-detail-art">
        <img src="${esc(giftArt(gift))}" alt="${esc(gift.name)}">
      </div>
      <span class="badge">${esc(gift.rarityLabel || '')}</span>
      <h3>${esc(gift.name)}</h3>
      <p class="gift-desc">${esc(gift.description || '')}</p>
      <div class="price-big">${icon('coin', 16)} ${fmtCoins(gift.price)}</div>
      ${recipient
        ? `<div class="shop-recipient" style="margin:8px 0 16px;width:100%">
            ${avatarHtml(recipient, 'mini-avatar', { online: recipient.online })}
            <span>для <b>${esc(recipient.name)}</b></span>
            <button type="button" data-change-recipient>сменить</button>
          </div>`
        : `<div class="shop-hint" style="margin:8px 0 16px;width:100%">Подарки отправляются только в личных чатах. Сначала найдите человека во вкладке «Люди».</div>`}
      <label class="field">
        <span>Записка к подарку</span>
        <textarea data-gift-note maxlength="200" rows="3" placeholder="Несколько тёплых слов…"></textarea>
      </label>
      ${enough ? '' : `<p class="form-error" style="display:block">Не хватает ${fmtCoins(gift.price - (state.me?.coins || 0))} монет. Заберите бонус или активируйте промокод в профиле.</p>`}
    </div>`;
  const canSend = !!recipient && enough;
  const foot = `<button type="button" class="btn btn-ghost" data-close>Отмена</button>
    <button type="button" class="btn btn-primary" data-send-gift ${canSend ? '' : 'disabled'}>${icon('gift', 16)} Подарить за ${fmtCoins(gift.price)}</button>`;
  openModal({ kind: 'gift-detail', title: 'Подарок', size: 'small', body, foot, noPad: true });

  const change = $('[data-change-recipient]', els.modalRoot);
  if (change) change.addEventListener('click', () => openShop());
  const sendBtn = $('[data-send-gift]', els.modalRoot);
  if (sendBtn) {
    sendBtn.addEventListener('click', () => {
      const { chat } = giftRecipient();
      if (!chat) {
        toast('Сначала выберите личный чат', 'error');
        return;
      }
      if ((state.me?.coins || 0) < gift.price) {
        toast('Не хватает монет', 'error');
        return;
      }
      const note = $('[data-gift-note]', els.modalRoot)?.value.trim() || '';
      send({ type: 'gift:send', chatId: chat.id, giftId: gift.id, text: note });
      closeModal();
      toast(`«${gift.name}» отправлен${recipient ? ` для ${recipient.name}` : ''}`, 'success', 'gift');
      spawnConfetti(28);
    });
  }
}

/* ============================================================
   Группы
   ============================================================ */

function openGroupInfo(chatId, { keepScroll = false } = {}) {
  const chat = state.chats.get(chatId);
  if (!chat || chat.type !== 'group') return;
  const scroll = keepScroll ? modalBodyScroll() : 0;
  const members = (chat.memberIds || [])
    .map(userById)
    .filter(Boolean)
    .sort((a, b) => Number(b.id === chat.ownerId) - Number(a.id === chat.ownerId) || Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'ru'));
  const isOwner = chat.ownerId === state.me?.id;
  const body = `
    <div class="profile-hero"></div>
    <div class="profile-main">
      <div class="profile-avatar">${avatarHtml(chatEntity(chat), 'avatar-xl', { ring: true })}</div>
      <div class="profile-name-row">
        <h3>${esc(chatTitle(chat))}</h3>
        <span class="badge">${icon('users', 12)} группа</span>
      </div>
      <p class="profile-handle">${members.length} ${plural(members.length, ['участник', 'участника', 'участников'])}${chat.createdAt ? ` · с ${esc(fmtDate(chat.createdAt))}` : ''}</p>
      <p class="profile-bio">Тёплое место для ${members.length > 2 ? 'нескольких людей' : 'двоих'}, где можно болтать и делиться хорошим.</p>
      <div class="profile-actions">
        <button type="button" class="btn btn-primary" data-add-members>${icon('plus', 16)} Добавить людей</button>
        ${isOwner ? `<button type="button" class="btn btn-ghost" data-rename-group>${icon('edit', 16)} Название</button>` : ''}
        <button type="button" class="btn btn-ghost" data-leave-group>${icon('logout', 16)} Покинуть</button>
      </div>
      <div class="profile-section">
        <h4>Участники · ${members.length}</h4>
        <div class="member-list">
          ${members.map((user) => `
            <button type="button" class="member-row" data-member-profile="${esc(user.id)}" style="width:100%;text-align:left">
              ${avatarHtml(user, 'avatar-sm', { online: user.online })}
              <span class="member-row-info">
                <b>${esc(user.name)}${user.id === chat.ownerId ? ` <span class="badge" style="font-size:9px">${icon('crown', 10)} создатель</span>` : ''}</b>
                <span>@${esc(user.username)}${user.online ? ' · в сети' : ''}</span>
              </span>
              ${icon('chevron-right', 15)}
            </button>`).join('')}
        </div>
      </div>
    </div>`;
  openModal({
    kind: 'group-info',
    title: 'О группе',
    sub: 'участники и настройки',
    size: 'medium',
    body,
    foot: `<button type="button" class="btn btn-primary" data-close>Готово</button>`,
    noPad: true,
    data: { chatId },
  });
  restoreModalScroll(scroll);

  const bind = (selector, handler) => {
    const node = $(selector, els.modalRoot);
    if (node) node.addEventListener('click', handler);
  };
  bind('[data-add-members]', () => openAddMembers(chatId));
  bind('[data-rename-group]', () => openRenameGroup(chatId));
  bind('[data-leave-group]', () => {
    openConfirm({
      title: 'Покинуть группу?',
      message: 'Вы больше не будете получать сообщения этой группы. Вернуться сможет только тот, кто вас пригласит.',
      confirmLabel: 'Покинуть',
      danger: true,
      onConfirm: () => send({ type: 'chat:leave', chatId }),
    });
  });
  els.modalRoot.querySelectorAll('[data-member-profile]').forEach((button) => {
    button.addEventListener('click', () => {
      const userId = button.dataset.memberProfile;
      if (userId === state.me?.id) openMyProfile();
      else openUserProfile(userId);
    });
  });
}

function refreshGroupInfo(chatId) {
  if (!isGroupInfoOpen(chatId)) return;
  openGroupInfo(chatId, { keepScroll: true });
}

function openRenameGroup(chatId) {
  const chat = state.chats.get(chatId);
  if (!chat) return;
  const body = `<label class="field">
    <span>Название группы</span>
    <input data-autofocus data-group-title maxlength="60" value="${esc(chat.title || '')}" placeholder="Например, «Тёплый круг»">
  </label>
  <p class="form-hint">Название увидят все участники группы.</p>`;
  const foot = `<button type="button" class="btn btn-ghost" data-close>Отмена</button>
    <button type="button" class="btn btn-primary" data-rename-save>Сохранить</button>`;
  openModal({ kind: 'rename-group', title: 'Название группы', size: 'small', body, foot });
  const save = $('[data-rename-save]', els.modalRoot);
  if (save) {
    save.addEventListener('click', () => {
      const title = $('[data-group-title]', els.modalRoot).value.trim();
      if (!title) {
        toast('Название не может быть пустым', 'error');
        return;
      }
      send({ type: 'chat:edit', chatId, title });
      closeModal();
      openGroupInfo(chatId);
    });
  }
}

function openAddMembers(chatId) {
  const chat = state.chats.get(chatId);
  if (!chat) return;
  const selected = new Set();
  const candidates = [...state.users.values()]
    .filter((user) => user.id !== state.me?.id && !(chat.memberIds || []).includes(user.id))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'ru'));

  const list = candidates.length
    ? `<div class="member-pick-list">${candidates.map((user) => `
        <button type="button" class="member-pick" data-candidate="${esc(user.id)}" style="width:100%;text-align:left">
          ${avatarHtml(user, 'avatar-sm', { online: user.online })}
          <span class="member-pick-info"><b>${esc(user.name)}</b><span>@${esc(user.username)}${user.online ? ' · в сети' : ''}</span></span>
          <span class="check-circle">${icon('check', 12)}</span>
        </button>`).join('')}</div>`
    : `<div class="empty-note"><b>Все уже здесь</b><p>В Cocogramm пока нет людей, которых можно добавить. Позовите друга по ссылке.</p></div>`;

  const body = `<p class="profile-bio" style="margin:2px 0 12px">Выберите, кого добавить в «${esc(chatTitle(chat))}».</p>${list}
    ${candidates.length ? '' : `<button type="button" class="btn btn-soft btn-wide" data-open-invite>${icon('users', 16)} Позвать друга</button>`}`;
  openModal({
    kind: 'add-members',
    title: 'Добавить людей',
    sub: chatTitle(chat),
    size: 'small',
    body,
    foot: `<button type="button" class="btn btn-ghost" data-close>Отмена</button>
      <button type="button" class="btn btn-primary" data-add-save disabled>Добавить</button>`,
  });

  const save = $('[data-add-save]', els.modalRoot);
  const update = () => {
    if (!save) return;
    save.disabled = selected.size === 0;
    save.textContent = selected.size ? `Добавить · ${selected.size}` : 'Добавить';
  };
  els.modalRoot.querySelectorAll('[data-candidate]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.candidate;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      button.classList.toggle('active', selected.has(id));
      update();
    });
  });
  const invite = $('[data-open-invite]', els.modalRoot);
  if (invite) invite.addEventListener('click', () => openInvite());
  if (save) {
    save.addEventListener('click', () => {
      if (!selected.size) return;
      send({ type: 'chat:addMembers', chatId, memberIds: [...selected] });
      closeModal();
      toast('Люди добавлены в группу', 'success', 'users');
      setTimeout(() => openGroupInfo(chatId), 420);
    });
  }
}

/* ---------- информация о чате ---------- */

function openChatInfo() {
  const chat = state.activeChatId ? state.chats.get(state.activeChatId) : null;
  if (!chat) return;
  if (chat.type === 'dm') {
    const other = otherMember(chat);
    if (other) openUserProfile(other.id);
    else toast('Пользователь не найден', 'error');
    return;
  }
  openGroupInfo(chat.id);
}

/* ---------- создание группы ---------- */

function createGroupFlow() {
  if (!state.me) return;
  const selected = new Set();
  const candidates = [...state.users.values()]
    .filter((user) => user.id !== state.me.id)
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'ru'));

  const list = candidates.length
    ? `<div class="member-pick-list">${candidates.map((user) => `
        <button type="button" class="member-pick" data-candidate="${esc(user.id)}" style="width:100%;text-align:left">
          ${avatarHtml(user, 'avatar-sm', { online: user.online })}
          <span class="member-pick-info"><b>${esc(user.name)}</b><span>@${esc(user.username)}${user.online ? ' · в сети' : ''}</span></span>
          <span class="check-circle">${icon('check', 12)}</span>
        </button>`).join('')}</div>`
    : `<div class="empty-note"><b>Пока никого нет</b><p>Чтобы создать группу, нужен хотя бы один человек в Cocogramm. Позовите друга по ссылке.</p></div>`;

  const body = `<label class="field">
      <span>Название группы</span>
      <input data-autofocus data-group-title maxlength="60" placeholder="Например, «Тёплый круг»">
    </label>
    <p class="form-hint" style="margin-bottom:10px">Выберите хотя бы одного человека:</p>
    ${list}`;
  openModal({
    kind: 'create-group',
    title: 'Новая группа',
    sub: 'собрать любимых людей',
    size: 'small',
    body,
    foot: `<button type="button" class="btn btn-ghost" data-close>Отмена</button>
      <button type="button" class="btn btn-primary" data-create-group disabled>Создать</button>`,
  });

  const titleInput = $('[data-group-title]', els.modalRoot);
  const create = $('[data-create-group]', els.modalRoot);
  const update = () => {
    const ready = !!titleInput.value.trim() && selected.size > 0;
    create.disabled = !ready;
    create.textContent = selected.size ? `Создать · ${selected.size}` : 'Создать';
  };
  titleInput.addEventListener('input', update);
  els.modalRoot.querySelectorAll('[data-candidate]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.candidate;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      button.classList.toggle('active', selected.has(id));
      update();
    });
  });
  create.addEventListener('click', () => {
    const title = titleInput.value.trim();
    if (!title || !selected.size) return;
    send({ type: 'chat:createGroup', title, memberIds: [...selected] });
    closeModal();
    toast('Группа создана', 'success', 'users');
  });
}

/* ============================================================
   Меню сообщения и реакции
   ============================================================ */

function toggleReaction(messageId, emoji) {
  if (!messageId || !emoji || !state.connected) return;
  send({ type: 'reaction:toggle', messageId, emoji });
}

function openMessageMenu(messageId) {
  const messages = state.messages.get(state.activeChatId) || [];
  const message = messages.find((m) => m.id === messageId);
  if (!message) return;
  const mine = message.senderId === state.me?.id;
  const canEdit = mine && message.kind !== 'gift' && !message.deletedAt;
  const canDelete = mine && message.kind !== 'gift' && !message.deletedAt;
  const sender = userById(message.senderId);
  const reactions = REACTION_EMOJIS.map((emoji) => `<button type="button" data-menu-reaction="${emoji}" aria-label="Реакция ${emoji}">${emoji}</button>`).join('');
  const actions = [
    `<button type="button" class="menu-action" data-menu-reply>${icon('reply', 18)} Ответить</button>`,
    `<button type="button" class="menu-action" data-menu-copy>${icon('copy', 18)} Скопировать текст</button>`,
    canEdit ? `<button type="button" class="menu-action" data-menu-edit>${icon('edit', 18)} Изменить</button>` : '',
    canDelete ? `<button type="button" class="menu-action danger" data-menu-delete>${icon('trash', 18)} Удалить</button>` : '',
  ].join('');
  const body = `<div class="reaction-picker">${reactions}</div><div class="menu-list">${actions}</div>`;
  openModal({
    kind: 'message-menu',
    title: sender ? sender.name : 'Сообщение',
    sub: fmtTime(message.createdAt),
    size: 'small',
    body,
    noPad: true,
  });

  els.modalRoot.querySelectorAll('[data-menu-reaction]').forEach((button) => {
    button.addEventListener('click', () => {
      toggleReaction(message.id, button.dataset.menuReaction);
      closeModal();
    });
  });
  const bind = (selector, handler) => {
    const node = $(selector, els.modalRoot);
    if (node) node.addEventListener('click', handler);
  };
  bind('[data-menu-reply]', () => {
    closeModal();
    replyToMessage(message.id);
  });
  bind('[data-menu-copy]', () => {
    copyText(messagePreviewText(message), 'Текст скопирован');
    closeModal();
  });
  bind('[data-menu-edit]', () => {
    closeModal();
    startEditingMessage(message.id);
  });
  bind('[data-menu-delete]', () => {
    openConfirm({
      title: 'Удалить сообщение?',
      message: 'Оно исчезнет у вас и у всех собеседников. Это действие нельзя отменить.',
      confirmLabel: 'Удалить',
      danger: true,
      onConfirm: () => send({ type: 'message:delete', messageId: message.id }),
    });
  });
}

/* ---------- запуск ---------- */

init();


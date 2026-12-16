'use strict';

/**
 * Cocogramm для Windows — облачный клиент.
 *
 * Сервер уже работает на Render, поэтому приложение не запускает Node.js
 * и не хранит базу на компьютере. Окно просто открывает облачный Cocogramm.
 */

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  shell,
  clipboard,
  dialog,
  nativeImage,
  Notification,
  ipcMain,
} = require('electron');
const path = require('path');
const fs = require('fs');

const APP_ID = 'com.cocogramm.app';
const FALLBACK_SERVER = 'https://cocogramm-pink-2026.onrender.com';

let mainWindow = null;
let tray = null;
let quitting = false;
let closeHintShown = false;

function resolveServerUrl() {
  const fromEnv = String(process.env.COCOGRAMM_SERVER || '').trim();
  if (/^https?:\/\//i.test(fromEnv)) return fromEnv.replace(/\/+$/, '');
  try {
    const config = fs.readFileSync(path.join(__dirname, '..', 'web', 'js', 'config.js'), 'utf8');
    const match = config.match(/COCOGRAMM_SERVER\s*=\s*'([^']+)'/);
    if (match && /^https?:\/\//i.test(match[1])) return match[1].replace(/\/+$/, '');
  } catch (_) {
    /* ignore */
  }
  return FALLBACK_SERVER;
}

const SERVER_URL = resolveServerUrl();
const SERVER_ORIGIN = new URL(SERVER_URL).origin;

app.setAppUserModelId(APP_ID);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow();
  });

  app.whenReady().then(boot).catch((error) => {
    dialog.showErrorBox('Cocogramm не запустился', String(error && error.message ? error.message : error));
    app.quit();
  });
}

function trayImage() {
  try {
    const file = path.join(__dirname, 'tray.png');
    const image = nativeImage.createFromBuffer(fs.readFileSync(file));
    return image.resize({ width: 16, height: 16 });
  } catch (_) {
    return nativeImage.createEmpty();
  }
}

function boot() {
  Menu.setApplicationMenu(null);
  createWindow();
  createTray();
  registerIpc();
  greetFirstRun();
}

function registerIpc() {
  ipcMain.on('cocogramm:notify', (_event, payload) => {
    if (!Notification.isSupported()) return;
    const data = payload && typeof payload === 'object' ? payload : {};
    const note = new Notification({
      title: data.title || 'Cocogramm',
      body: data.body || 'Новое сообщение',
      icon: trayImage(),
      silent: false,
    });
    note.on('click', () => {
      showWindow();
      if (data.chatId && mainWindow) {
        mainWindow.webContents.send('cocogramm:open-chat', data.chatId);
      }
    });
    note.show();
  });

  ipcMain.on('cocogramm:badge', (_event, count) => {
    const value = Math.max(0, Math.min(99, Number(count) || 0));
    if (app.setBadgeCount) app.setBadgeCount(value);
    if (tray) {
      tray.setToolTip(value > 0
        ? `Cocogramm · ${value} ${value === 1 ? 'новое сообщение' : 'новых сообщений'}`
        : 'Cocogramm · облачный мессенджер');
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    show: false,
    title: 'Cocogramm',
    backgroundColor: '#fff1f8',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false,
    },
  });

  mainWindow.loadURL(`${SERVER_URL}/`);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    mainWindow.hide();
    if (!closeHintShown) {
      closeHintShown = true;
      if (Notification.isSupported()) {
        new Notification({
          title: 'Cocogramm работает',
          body: 'Свернулись в трей. Сервер в облаке продолжает работать.',
          icon: trayImage(),
        }).show();
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const target = new URL(url);
      if (target.origin !== SERVER_ORIGIN) {
        event.preventDefault();
        if (/^https?:/i.test(url)) shell.openExternal(url);
      }
    } catch (_) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('did-fail-load', (event, code, description) => {
    if (code === -3) return;
    const retry = SERVER_URL.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    mainWindow.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(
        `<body style="font-family:Segoe UI,Arial;background:#fff1f8;color:#3c1b2c;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
          <div style="text-align:center;max-width:460px;padding:32px">
            <div style="font-size:48px">🌸</div>
            <h1 style="font-size:22px">Cocogramm просыпается…</h1>
            <p style="color:#a2738a;line-height:1.5">Бесплатный сервер засыпает после простоя. Первый запуск может занять до минуты.</p>
            <p style="color:#c58aa1;font-size:12px">${description || 'Нет соединения'} (${code})</p>
            <button onclick="location.href='${retry}/'" style="border:0;background:#ff4f9a;color:#fff;padding:12px 22px;border-radius:999px;font-size:15px;cursor:pointer">Попробовать снова</button>
          </div>
        </body>`
      )}`
    );
  });
}

function createTray() {
  try {
    tray = new Tray(trayImage());
  } catch (_) {
    return;
  }
  tray.setToolTip('Cocogramm · облачный мессенджер');
  tray.on('click', () => showWindow());
  tray.on('double-click', () => showWindow());
  rebuildTrayMenu();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: 'Открыть Cocogramm',
      click: () => showWindow(),
    },
    {
      label: `Ссылка: ${SERVER_URL.replace(/^https?:\/\//, '')}`,
      click: () => {
        clipboard.writeText(`${SERVER_URL}/`);
        if (Notification.isSupported()) {
          new Notification({ title: 'Ссылка скопирована', body: `${SERVER_URL}/\nОтправьте её другу.`, icon: trayImage() }).show();
        }
      },
    },
    {
      label: 'Скопировать приглашение',
      click: () => {
        clipboard.writeText(`Присоединяйся ко мне в Cocogramm — розовом мессенджере с подарками: ${SERVER_URL}/`);
        if (Notification.isSupported()) {
          new Notification({ title: 'Приглашение скопировано', body: 'Осталось отправить его другу 💕', icon: trayImage() }).show();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Сайт и установка на телефон',
      click: () => shell.openExternal(`${SERVER_URL}/site/`),
    },
    {
      label: 'О Cocogramm',
      click: showAbout,
    },
    { type: 'separator' },
    {
      label: 'Выход',
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function showAbout() {
  dialog.showMessageBox({
    type: 'info',
    title: 'Cocogramm',
    message: 'Облачный Cocogramm',
    detail:
      `Сервер: ${SERVER_URL}\n` +
      'Статус: работает в облаке\n\n' +
      'Регистрация как в Telegram: почта, код из письма и пароль. ' +
      'Вход с нового устройства подтверждается кодом.\n\n' +
      'Приложение можно свернуть в трей — мессенджер продолжит работать.',
    buttons: ['Хорошо', 'Открыть сайт'],
    defaultId: 0,
    cancelId: 0,
  }).then((result) => {
    if (result.response === 1) shell.openExternal(`${SERVER_URL}/site/`);
  });
}

function showWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function greetFirstRun() {
  const flag = path.join(app.getPath('userData'), 'greeted-v2');
  if (fs.existsSync(flag)) return;
  try {
    fs.writeFileSync(flag, new Date().toISOString());
  } catch (_) {
    /* ignore */
  }
  setTimeout(() => {
    if (!Notification.isSupported()) return;
    new Notification({
      title: 'Cocogramm запущен 💕',
      body: 'Сервер уже работает в облаке. Войдите или создайте аккаунт.',
      icon: trayImage(),
    }).show();
  }, 1200);
}

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
  else showWindow();
});

app.on('window-all-closed', () => {
  // Приложение живёт в трее, пока пользователь не выберет «Выход».
});

app.on('before-quit', () => {
  quitting = true;
});

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cocogrammDesktop', {
  notify(payload) {
    const data = payload && typeof payload === 'object' ? payload : {};
    ipcRenderer.send('cocogramm:notify', {
      title: String(data.title || 'Cocogramm').slice(0, 120),
      body: String(data.body || '').slice(0, 240),
      chatId: data.chatId ? String(data.chatId) : null,
    });
  },
  setBadge(count) {
    const value = Math.max(0, Math.min(99, Number(count) || 0));
    ipcRenderer.send('cocogramm:badge', value);
  },
  onOpenChat(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, chatId) => callback(String(chatId || ''));
    ipcRenderer.on('cocogramm:open-chat', listener);
    return () => ipcRenderer.removeListener('cocogramm:open-chat', listener);
  },
  platform: process.platform,
});

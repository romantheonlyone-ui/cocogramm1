'use strict';

(function () {
  const note = document.getElementById('download-note');

  function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} ГБ`;
    if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} КБ`;
    return `${bytes} Б`;
  }

  async function fileSize(name) {
    try {
      const response = await fetch(`../downloads/${encodeURIComponent(name)}`, { method: 'HEAD', cache: 'no-store' });
      if (!response.ok) return null;
      return Number(response.headers.get('content-length')) || 0;
    } catch (_) {
      return null;
    }
  }

  async function checkDownloads() {
    let files = [];
    try {
      const response = await fetch('../downloads', { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json();
        files = Array.isArray(data.files) ? data.files : [];
      }
    } catch (_) {
      /* офлайн — просто оставим ссылки */
    }

    const rows = Array.from(document.querySelectorAll('[data-download]'));
    let missing = 0;
    await Promise.all(
      rows.map(async (link) => {
        const name = link.getAttribute('data-download');
        if (!name) return;
        if (!files.length) return;
        const present = files.includes(name);
        if (!present) {
          missing += 1;
          link.setAttribute('aria-disabled', 'true');
          link.removeAttribute('href');
          link.textContent = 'Скоро появится';
          const meta = document.querySelector(`[data-meta="${name}"]`);
          if (meta) meta.textContent = 'Файл ещё собирается';
          return;
        }
        const size = await fileSize(name);
        const meta = document.querySelector(`[data-meta="${name}"]`);
        if (meta && size) {
          const base = name.endsWith('.apk') ? 'APK' : name.endsWith('.exe') ? 'EXE · portable' : 'IPA · unsigned';
          meta.textContent = `${base} · ${formatSize(size)}`;
        }
      })
    );

    if (note) {
      note.textContent = missing
        ? 'Часть файлов ещё собирается — они появятся здесь автоматически. Веб-версия уже доступна.'
        : 'Все файлы готовы. Для iPhone подпишите IPA своим Apple ID через Sideloadly или AltStore.';
    }
  }

  checkDownloads();

  const copy = document.getElementById('copy-address');
  if (copy) {
    copy.addEventListener('click', async () => {
      const url = new URL('../', location.href).href;
      try {
        await navigator.clipboard.writeText(url);
        const old = copy.textContent;
        copy.textContent = 'Адрес скопирован ✓';
        setTimeout(() => {
          copy.textContent = old;
        }, 1800);
      } catch (_) {
        window.prompt('Скопируйте адрес Cocogramm:', url);
      }
    });
  }
})();

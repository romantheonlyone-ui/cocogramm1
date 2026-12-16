'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

/**
 * Cocogramm storage.
 *
 * Локально (npm start / старый EXE) данные лежат в db.json рядом с папкой media.
 * На хостинге (Render + Neon) — в Postgres: состояние в JSONB, файлы в bytea.
 * Наружу отдаётся один и тот же объект db, поэтому остальной сервер не знает,
 * где именно хранятся данные.
 */

function defaults() {
  return {
    version: 2,
    createdAt: Date.now(),
    users: [],
    chats: [],
    messages: [],
    gifts: [],
    sessions: {},
    challenges: [],
    pushSubscriptions: [],
    vapid: null,
  };
}

function normalizeDb(parsed) {
  const db = Object.assign(defaults(), parsed && typeof parsed === 'object' ? parsed : {});
  for (const key of ['users', 'chats', 'messages', 'gifts', 'challenges', 'pushSubscriptions']) {
    if (!Array.isArray(db[key])) db[key] = [];
  }
  if (!db.sessions || typeof db.sessions !== 'object' || Array.isArray(db.sessions)) db.sessions = {};
  if (!db.vapid || typeof db.vapid !== 'object') db.vapid = null;
  db.version = Math.max(3, Number(db.version) || 3);
  return db;
}

function mediaName(ext) {
  return `${Date.now().toString(36)}-${crypto.randomBytes(7).toString('hex')}${ext}`;
}

/* ------------------------------------------------------------------ */
/* JSON + диск (локальный режим)                                       */
/* ------------------------------------------------------------------ */

class Store {
  constructor(file) {
    this.file = file;
    this.dir = path.dirname(file);
    this.tmpFile = `${file}.tmp`;
    this.timer = null;
    this.db = null;
    this.kind = 'json';
    this.closed = false;

    fs.mkdirSync(this.dir, { recursive: true });
    this.db = this.load();
    this.backup();
  }

  defaults() {
    return defaults();
  }

  load() {
    if (!fs.existsSync(this.file)) return defaults();

    const candidates = [this.file, `${this.file}.bak`];
    for (const candidate of candidates) {
      if (!fs.existsSync(candidate)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (!parsed || typeof parsed !== 'object') throw new Error('bad root');
        return normalizeDb(parsed);
      } catch (error) {
        console.error(`[store] Не удалось прочитать ${candidate}: ${error.message}`);
        const broken = `${candidate}.broken-${Date.now()}`;
        try {
          fs.copyFileSync(candidate, broken);
          console.error(`[store] Повреждённый файл сохранён как ${broken}`);
        } catch (_) {
          /* ignore */
        }
      }
    }

    console.error('[store] Все файлы данных повреждены, создаю новую базу.');
    return defaults();
  }

  backup() {
    if (!fs.existsSync(this.file)) return;
    try {
      const dir = path.join(this.dir, 'backups');
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      fs.copyFileSync(this.file, path.join(dir, `cocogramm-${stamp}.json`));
      const files = fs
        .readdirSync(dir)
        .filter((name) => name.startsWith('cocogramm-') && name.endsWith('.json'))
        .sort();
      for (const old of files.slice(0, Math.max(0, files.length - 20))) {
        fs.unlinkSync(path.join(dir, old));
      }
    } catch (error) {
      console.error(`[store] Резервная копия не создана: ${error.message}`);
    }
  }

  saveSoon() {
    if (this.closed) return;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, 150);
    if (this.timer.unref) this.timer.unref();
  }

  close() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.flush();
    this.closed = true;
  }

  flush() {
    if (this.closed === 'flushed') return;
    try {
      const json = JSON.stringify(this.db);
      fs.writeFileSync(this.tmpFile, json, 'utf8');
      fs.renameSync(this.tmpFile, this.file);
      try {
        fs.copyFileSync(this.file, `${this.file}.bak`);
      } catch (_) {
        /* ignore */
      }
    } catch (error) {
      console.error(`[store] Ошибка сохранения: ${error.message}`);
    }
  }
}

class DiskMediaStore {
  constructor(dir) {
    this.dir = dir;
    this.kind = 'disk';
    fs.mkdirSync(this.dir, { recursive: true });
  }

  async put(buffer, ext) {
    const name = mediaName(ext);
    await fsp.writeFile(path.join(this.dir, name), buffer);
    return { name, size: buffer.length };
  }

  async get(name) {
    if (!/^[A-Za-z0-9._-]+$/.test(name)) return null;
    const file = path.join(this.dir, name);
    try {
      const stat = await fsp.stat(file);
      if (!stat.isFile()) return null;
      return { buffer: await fsp.readFile(file), size: stat.size };
    } catch (_) {
      return null;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Postgres (Neon / Render)                                            */
/* ------------------------------------------------------------------ */

class PostgresStore {
  static async open(connectionString) {
    const { Pool } = require('pg');
    const needsSsl =
      process.env.PGSSL === '1' ||
      /sslmode=require|neon\.tech|supabase\.co|render\.com|railway\.app|aws\.neon/i.test(connectionString);
    const pool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX || 5),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });

    await pool.query(`
      CREATE TABLE IF NOT EXISTS cocogramm_state (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS cocogramm_media (
        name TEXT PRIMARY KEY,
        mime TEXT NOT NULL,
        size INTEGER NOT NULL,
        data BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    const result = await pool.query('SELECT data FROM cocogramm_state WHERE id = 1');
    let db;
    if (result.rows.length) {
      db = normalizeDb(result.rows[0].data);
    } else {
      db = defaults();
      await pool.query('INSERT INTO cocogramm_state (id, data) VALUES (1, $1::jsonb)', [JSON.stringify(db)]);
    }

    return new PostgresStore(pool, db);
  }

  constructor(pool, db) {
    this.pool = pool;
    this.db = db;
    this.kind = 'postgres';
    this.timer = null;
    this.writing = null;
    this.dirty = false;
    this.closed = false;
    this.closing = false;
  }

  saveSoon() {
    if (this.closed || this.closing) return;
    this.dirty = true;
    if (this.timer || this.writing) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush().catch((error) => console.error(`[store] Ошибка сохранения в Postgres: ${error.message}`));
    }, 150);
    if (this.timer.unref) this.timer.unref();
  }

  async flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.dirty = true;
    if (this.writing) return this.writing;
    this.writing = (async () => {
      while (this.dirty && !this.closed) {
        this.dirty = false;
        const json = JSON.stringify(this.db);
        await this.pool.query(
          `INSERT INTO cocogramm_state (id, data, updated_at)
           VALUES (1, $1::jsonb, now())
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
          [json],
        );
      }
    })()
      .catch((error) => {
        this.dirty = true;
        throw error;
      })
      .finally(() => {
        this.writing = null;
        if (this.dirty && !this.closed) this.saveSoon();
      });
    return this.writing;
  }

  async close() {
    this.closing = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      if (this.writing) await this.writing;
      this.dirty = true;
      await this.flush();
    } catch (error) {
      console.error(`[store] Финальное сохранение не удалось: ${error.message}`);
    }
    this.closed = true;
    await this.pool.end().catch(() => {});
  }
}

class PostgresMediaStore {
  constructor(pool) {
    this.pool = pool;
    this.kind = 'postgres';
  }

  async put(buffer, ext, mime) {
    const name = mediaName(ext);
    await this.pool.query(
      'INSERT INTO cocogramm_media (name, mime, size, data) VALUES ($1, $2, $3, $4)',
      [name, mime || 'application/octet-stream', buffer.length, buffer],
    );
    return { name, size: buffer.length };
  }

  async get(name) {
    if (!/^[A-Za-z0-9._-]+$/.test(name)) return null;
    const result = await this.pool.query('SELECT mime, size, data FROM cocogramm_media WHERE name = $1', [name]);
    if (!result.rows.length) return null;
    const row = result.rows[0];
    return { buffer: row.data, size: row.size, mime: row.mime };
  }
}

/* ------------------------------------------------------------------ */

async function openStorage({ dataDir, connectionString } = {}) {
  const databaseUrl = connectionString || process.env.DATABASE_URL || '';
  if (databaseUrl) {
    const store = await PostgresStore.open(databaseUrl);
    const media = new PostgresMediaStore(store.pool);
    return { store, media };
  }

  const dir = dataDir || process.env.COCOGRAMM_DATA || path.join(__dirname, '..', 'data');
  const store = new Store(path.join(dir, 'db.json'));
  const media = new DiskMediaStore(path.join(dir, 'media'));
  return { store, media };
}

module.exports = {
  Store,
  PostgresStore,
  DiskMediaStore,
  PostgresMediaStore,
  openStorage,
  defaults,
  normalizeDb,
};

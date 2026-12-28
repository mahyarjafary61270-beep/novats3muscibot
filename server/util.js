'use strict';

// Small dependency-free helpers shared by the NOVA backend.

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clampInt(value, min, max, fallback) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback === undefined ? min : fallback;
  return Math.min(max, Math.max(min, n));
}

function toInt(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

function isHttpUrl(value) {
  if (!value || typeof value !== 'string') return false;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

function normalizeUrl(value) {
  try {
    const u = new URL(String(value).trim());
    u.hash = '';
    return u.toString();
  } catch (_) {
    return String(value || '').trim();
  }
}

function base64UrlEncode(value) {
  return Buffer.from(String(value), 'utf8').toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(value) {
  let s = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Buffer.from(s, 'base64').toString('utf8');
}

// Resource ids handed to the TS3AudioBot plugin:
//   "u:<base64url(url)>"  -> any track / stream URL
//   "radio:<slug>"        -> a NOVA radio station (never expires)
function encodeUrlId(url) {
  return 'u:' + base64UrlEncode(String(url).trim());
}

function decodeUrlId(id) {
  if (typeof id !== 'string' || !id.startsWith('u:')) return null;
  try {
    const url = base64UrlDecode(id.slice(2));
    return isHttpUrl(url) ? url : null;
  } catch (_) {
    return null;
  }
}

function normText(value) {
  if (!value) return '';
  return String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Sørensen–Dice coefficient over character bigrams (0..1).
function similarity(a, b) {
  const x = normText(a).replace(/\s+/g, '');
  const y = normText(b).replace(/\s+/g, '');
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return x === y ? 1 : 0;
  const grams = new Map();
  for (let i = 0; i < x.length - 1; i++) {
    const g = x.slice(i, i + 2);
    grams.set(g, (grams.get(g) || 0) + 1);
  }
  let hit = 0;
  for (let i = 0; i < y.length - 1; i++) {
    const g = y.slice(i, i + 2);
    const c = grams.get(g) || 0;
    if (c > 0) {
      grams.set(g, c - 1);
      hit++;
    }
  }
  return (2 * hit) / (x.length - 1 + y.length - 1);
}

function slugify(value, fallback) {
  const s = String(value || '').trim().toLowerCase()
    .replace(/[^a-z0-9_\-\s]/g, '')
    .replace(/\s+/g, '')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '');
  if (s) return s.slice(0, 24);
  return fallback || '';
}

function randomSlug(len = 6) {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function formatError(err) {
  if (!err) return 'خطای ناشناخته';
  if (typeof err === 'string') return err;
  return err.userMessage || err.message || String(err);
}

// Best thumbnail from a yt-dlp info dict.
function pickThumbnail(info) {
  if (!info) return '';
  if (typeof info.thumbnail === 'string' && info.thumbnail) return info.thumbnail;
  const thumbs = Array.isArray(info.thumbnails) ? info.thumbnails : [];
  for (let i = thumbs.length - 1; i >= 0; i--) {
    const t = thumbs[i];
    if (t && typeof t.url === 'string' && /^https?:\/\//.test(t.url)) return t.url;
  }
  return '';
}

// Turns a yt-dlp error into a short Persian user-facing message.
function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

// Simple async TTL cache with in-flight de-duplication.
// wrap(key, fn): returns cached value, joins a pending call or starts fn().
function ttlCache(ttlMs, maxEntries = 500) {
  const map = new Map();

  function purge() {
    if (map.size <= maxEntries) return;
    const now = Date.now();
    for (const [k, v] of map) {
      if (v.expires <= now || !v.pending) map.delete(k);
      if (map.size <= maxEntries) break;
    }
    while (map.size > maxEntries) {
      const first = map.keys().next().value;
      if (first === undefined) break;
      map.delete(first);
    }
  }

  return {
    get(key) {
      const e = map.get(key);
      if (!e) return undefined;
      if (!e.pending && e.expires <= Date.now()) {
        map.delete(key);
        return undefined;
      }
      return e.value;
    },
    set(key, value, ttl = ttlMs) {
      map.delete(key);
      map.set(key, { value, expires: Date.now() + ttl, pending: null });
      purge();
    },
    delete(key) {
      map.delete(key);
    },
    async wrap(key, fn, ttl = ttlMs) {
      const now = Date.now();
      const e = map.get(key);
      if (e) {
        if (e.pending) return e.pending;
        if (e.expires > now) return e.value;
        map.delete(key);
      }
      const p = (async () => fn())();
      map.set(key, { value: undefined, expires: now + ttl, pending: p });
      try {
        const value = await p;
        map.set(key, { value, expires: Date.now() + ttl, pending: null });
        purge();
        return value;
      } catch (err) {
        map.delete(key);
        throw err;
      }
    },
    clear() {
      map.clear();
    },
  };
}

module.exports = {
  sleep,
  clampInt,
  toInt,
  isHttpUrl,
  normalizeUrl,
  base64UrlEncode,
  base64UrlDecode,
  encodeUrlId,
  decodeUrlId,
  normText,
  similarity,
  slugify,
  randomSlug,
  formatError,
  pickThumbnail,
  userError,
  ttlCache,
};

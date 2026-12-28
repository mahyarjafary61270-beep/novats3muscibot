'use strict';

// File-backed JSON store for the NOVA panel (settings, playlists, likes,
// history, stats and caches). Writes are atomic (tmp + rename); frequent
// updates are debounced, structural changes call saveNow().

const fs = require('fs');
const path = require('path');
const { DATA_DIR, ensureDir } = require('./config');

const STORE_FILE = path.join(DATA_DIR, 'nova-store.json');
const MAX_HISTORY = 120;
const MAX_CACHE_TRACKS = 2500;

function defaultStore() {
  return {
    version: 1,
    settings: {
      tsHost: '',
      tsPort: 9987,
      serverPassword: '',
      adminUid: '',
      botName: 'Nova',
      defaultChannel: '',
      channelPassword: '',
      comeMode: 'admin', // everyone | admin | off
      volumeDefault: 50,
      spotifyClientId: '',
      spotifyClientSecret: '',
      spotifyPlaylistLimit: 100,
      playlistLimit: 100,
      searchLimit: 12,
    },
    stateless: {},
    likes: [],
    history: [],
    playlists: [],
    radios: [],
    stats: {
      tracksPlayed: 0,
      listenSeconds: 0,
      bySource: {},
      firstStartedAt: Date.now(),
    },
    cache: {
      tracks: {},
      scClientId: '',
      scClientIdAt: 0,
    },
  };
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function mergeDefaults(target, defs) {
  for (const key of Object.keys(defs)) {
    if (target[key] === undefined || target[key] === null) {
      target[key] = isPlainObject(defs[key]) ? mergeDefaults({}, defs[key]) : defs[key];
    } else if (isPlainObject(defs[key]) && isPlainObject(target[key])) {
      mergeDefaults(target[key], defs[key]);
    }
  }
  return target;
}

let data = defaultStore();
let saveTimer = null;

function normalizeLoaded(raw) {
  const base = defaultStore();
  if (!isPlainObject(raw)) return base;
  mergeDefaults(raw, base);
  // Never keep panel password or session secrets inside the store.
  delete raw.panelPassword;
  if (!raw.cache || !isPlainObject(raw.cache.tracks)) raw.cache = base.cache;
  if (!Array.isArray(raw.likes)) raw.likes = [];
  if (!Array.isArray(raw.history)) raw.history = [];
  if (!Array.isArray(raw.playlists)) raw.playlists = [];
  if (!Array.isArray(raw.radios)) raw.radios = [];
  raw.likes = raw.likes.filter((x) => x && typeof x === 'object');
  return raw;
}

function applyEnvDefaults() {
  const s = data.settings;
  const env = process.env;
  const hadHost = !!s.tsHost;

  let envHost = (env.TS_SERVER_ADDRESS || env.TS_SERVER_HOST || '').trim();
  let envPort = (env.TS_SERVER_PORT || '').trim();
  if (envHost.includes(':') && !/^\[/.test(envHost) === false) {
    // IPv6 literal, leave as is
  } else if (envHost.includes(':')) {
    const idx = envHost.lastIndexOf(':');
    const maybePort = envHost.slice(idx + 1);
    if (/^\d+$/.test(maybePort)) {
      if (!envPort) envPort = maybePort;
      envHost = envHost.slice(0, idx);
    }
  }

  // Environment variables only seed values that are still empty / at their
  // factory default. Once a value is saved from the panel, the panel wins.
  // (PANEL_PASSWORD is the one exception: it always overrides, see auth.js.)
  if (!s.tsHost && envHost) s.tsHost = envHost;
  if ((!s.tsPort || s.tsPort === 9987) && envPort && /^\d+$/.test(envPort)) s.tsPort = parseInt(envPort, 10);
  if (!s.serverPassword && env.TS_SERVER_PASSWORD) s.serverPassword = env.TS_SERVER_PASSWORD;
  if (!s.adminUid && env.TS_ADMIN_UID) s.adminUid = env.TS_ADMIN_UID.trim();
  if (env.TS_BOT_NAME && (!s.botName || s.botName === 'Nova')) s.botName = String(env.TS_BOT_NAME).trim().slice(0, 60) || s.botName;
  if (!s.defaultChannel && env.TS_DEFAULT_CHANNEL) s.defaultChannel = env.TS_DEFAULT_CHANNEL;
  if (!s.channelPassword && env.TS_CHANNEL_PASSWORD) s.channelPassword = env.TS_CHANNEL_PASSWORD;
  if (env.COME_MODE && ['everyone', 'admin', 'off'].includes(env.COME_MODE) && (!s.comeMode || s.comeMode === 'admin')) s.comeMode = env.COME_MODE;
  if (!s.spotifyClientId && env.SPOTIFY_CLIENT_ID) s.spotifyClientId = env.SPOTIFY_CLIENT_ID.trim();
  if (!s.spotifyClientSecret && env.SPOTIFY_CLIENT_SECRET) s.spotifyClientSecret = env.SPOTIFY_CLIENT_SECRET.trim();
  if (env.SPOTIFY_PLAYLIST_LIMIT && /^\d+$/.test(env.SPOTIFY_PLAYLIST_LIMIT) && (!s.spotifyPlaylistLimit || s.spotifyPlaylistLimit === 100)) {
    s.spotifyPlaylistLimit = clampInt(env.SPOTIFY_PLAYLIST_LIMIT, 1, 200, 100);
  }

  // First boot with TS env configuration = already onboarded, connect directly.
  if (!hadHost && s.tsHost) {
    data.stateless.setupDone = true;
  }
}

function clampInt(v, min, max, fallback) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function load() {
  ensureDir(DATA_DIR);
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
      data = normalizeLoaded(raw);
    } else {
      data = defaultStore();
    }
  } catch (err) {
    // Keep the broken file for inspection instead of silently overwriting it.
    try {
      const bak = `${STORE_FILE}.broken-${Date.now()}`;
      fs.copyFileSync(STORE_FILE, bak);
      console.error(`[nova] store.json was invalid, backed up to ${bak}: ${err.message}`);
    } catch (_) { /* ignore */ }
    data = defaultStore();
  }
  applyEnvDefaults();
  saveNow();
  return data;
}

function saveNow() {
  try {
    ensureDir(DATA_DIR);
    const tmp = `${STORE_FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1), 'utf8');
    fs.renameSync(tmp, STORE_FILE);
  } catch (err) {
    console.error('[nova] failed to save store:', err.message);
  }
}

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 400);
  if (saveTimer.unref) saveTimer.unref();
}

function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveNow();
}

function get() {
  return data;
}

// ---------------------------------------------------------------------------
//  Track metadata cache
// ---------------------------------------------------------------------------

function normalizeCacheKey(url) {
  if (!url) return '';
  try {
    const u = new URL(String(url));
    u.hash = '';
    return u.toString();
  } catch (_) {
    return String(url).trim();
  }
}

function cacheTrack(meta, urlOverride) {
  if (!meta) return;
  const url = normalizeCacheKey(urlOverride || meta.url);
  if (!url) return;
  const prev = data.cache.tracks[url] || {};
  data.cache.tracks[url] = {
    title: meta.title || prev.title || '',
    artist: meta.artist || prev.artist || '',
    art: meta.art || prev.art || '',
    duration: Number(meta.duration || prev.duration || 0),
    url,
    source: meta.source || prev.source || '',
    radioSlug: meta.radioSlug || prev.radioSlug || '',
    updatedAt: Date.now(),
  };
  const keys = Object.keys(data.cache.tracks);
  if (keys.length > MAX_CACHE_TRACKS) {
    // Object key order is insertion order: drop the oldest entries first.
    for (const k of keys.slice(0, keys.length - MAX_CACHE_TRACKS)) delete data.cache.tracks[k];
  }
  save();
}

function getTrackMeta(url) {
  const key = normalizeCacheKey(url);
  if (!key) return null;
  return data.cache.tracks[key] || null;
}

function findTrackMetaByTitle(title) {
  if (!title) return null;
  const needle = String(title).trim().toLowerCase();
  if (!needle) return null;
  let found = null;
  for (const meta of Object.values(data.cache.tracks)) {
    if (meta && meta.title && String(meta.title).trim().toLowerCase() === needle) found = meta;
  }
  return found;
}

// ---------------------------------------------------------------------------
//  Likes / history helpers
// ---------------------------------------------------------------------------

function sameTrack(a, b) {
  if (!a || !b) return false;
  if (a.url && b.url && normalizeCacheKey(a.url) === normalizeCacheKey(b.url)) return true;
  return String(a.title || '').toLowerCase() === String(b.title || '').toLowerCase()
    && String(a.artist || '').toLowerCase() === String(b.artist || '').toLowerCase()
    && !!(a.title || a.artist);
}

module.exports = {
  STORE_FILE,
  load,
  get,
  save,
  saveNow,
  flush,
  normalizeCacheKey,
  cacheTrack,
  getTrackMeta,
  findTrackMetaByTitle,
  sameTrack,
  clampInt,
  MAX_HISTORY,
};

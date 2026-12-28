'use strict';

// Aggregates the live state shown in the panel: bot connection, playback,
// queue, listeners, radio metadata and listening statistics. Also detects
// track changes to fill history and stats.

const store = require('../store');
const logbus = require('../logbus');
const ts3api = require('./ts3api');
const { supervisor } = require('./manager');
const radiox = require('../providers/radiox');

const log = logbus.makeLogger('status');

const LOOP_NAMES = ['off', 'one', 'all'];
const MAX_UPCOMING = 20;

let inflight = null;
let lastSongKey = '';
let lastTrackMeta = null;
let lastTickAt = Date.now();
let lastHistoryKey = '';
let lastHistoryAt = 0;

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

async function safeCall(fn, fallback) {
  try { return await fn(); } catch (_) { return fallback; }
}

// Raw calls against the local TS3AudioBot API.
async function collectRaw() {
  const snap = supervisor.snapshot();
  const settings = store.get().settings;
  const raw = {
    snap,
    apiOk: false,
    ping: null,
    entry: null,
    entries: [],
    song: null,
    volume: null,
    repeat: null,
    random: null,
    ts: null,
    queueInfo: null,
    errors: [],
  };

  if (snap.phase === 'not_configured') return raw;

  const started = process.hrtime.bigint();
  let list;
  try {
    list = await ts3api.botList(4500);
  } catch (err) {
    raw.errors.push('api');
    return raw;
  }
  raw.ping = Math.round(Number(process.hrtime.bigint() - started) / 1e6);
  raw.apiOk = true;
  raw.entries = list;

  let entry = null;
  if (snap.botId !== null && snap.botId !== undefined) entry = list.find((b) => b && b.Id === snap.botId) || null;
  if (!entry) entry = list.find((b) => b && (b.Status === 1 || b.Status === 2)) || null;
  if (!entry) entry = list.find((b) => b && b.Name === 'nova') || list[0] || null;
  raw.entry = entry;

  if (!entry || typeof entry.Id !== 'number' || entry.Status === 0) {
    // Bot offline / manual disconnect: nothing else to ask.
    return raw;
  }

  const id = entry.Id;
  const opts = { timeoutMs: 4500 };
  const [songRes, volumeRes, repeatRes, randomRes, tsRes] = await Promise.all([
    safeCall(() => ts3api.botUse(id, ['song'], opts), undefined),
    safeCall(() => ts3api.botUse(id, ['volume'], opts), undefined),
    safeCall(() => ts3api.botUse(id, ['repeat'], opts), undefined),
    safeCall(() => ts3api.botUse(id, ['random'], opts), undefined),
    safeCall(() => ts3api.botUse(id, ['novastatus'], opts), undefined),
  ]);

  raw.song = songRes && typeof songRes === 'object' ? songRes : null;
  raw.volume = typeof volumeRes === 'number' ? volumeRes : (volumeRes && typeof volumeRes.Value === 'number' ? volumeRes.Value : null);
  raw.repeat = typeof repeatRes === 'number' ? repeatRes : (repeatRes && typeof repeatRes.Value === 'number' ? repeatRes.Value : null);
  raw.random = typeof randomRes === 'boolean' ? randomRes : (randomRes && typeof randomRes.Value === 'boolean' ? randomRes.Value : null);
  raw.ts = tsRes && typeof tsRes === 'object' ? tsRes : null;
  raw.queueInfo = await collectQueue(id, raw.song && raw.song.Link ? String(raw.song.Link) : '');
  return raw;
}

// The queue lives in TS3AudioBot's ".mix" playlist and `list show` returns at
// most 20 items per call. Page through it until the currently playing track
// (and 20 items after it) is found, so the panel shows the right upcoming
// songs even when the user skipped deep into a long playlist.
const MAX_QUEUE_PAGES = 15;
const PAGE_SIZE = 20;

async function collectQueue(botId, currentKey) {
  const opts = { timeoutMs: 4500 };
  const all = [];
  let total = 0;
  let offset = 0;
  let foundIndex = -1;
  let first = true;
  for (let page = 0; page < MAX_QUEUE_PAGES; page++) {
    const info = await safeCall(
      () => ts3api.botUse(botId, ['list', 'show', '.mix', String(offset), String(PAGE_SIZE)], opts),
      undefined
    );
    if (!info || typeof info !== 'object') break;
    if (first) {
      total = typeof info.SongCount === 'number' ? info.SongCount : 0;
      first = false;
    }
    const items = Array.isArray(info.Items) ? info.Items : [];
    if (!items.length) break;
    all.push(...items);
    if (foundIndex < 0 && currentKey) foundIndex = all.findIndex((x) => x && x.Link === currentKey);
    offset += items.length;
    const enoughAfter = foundIndex >= 0 && (all.length - foundIndex - 1) >= MAX_UPCOMING;
    if (offset >= total) break;
    if (enoughAfter) break;
  }
  return { total: total || all.length, items: all, foundIndex };
}

function findMeta(link, title) {
  if (link) {
    const byUrl = store.getTrackMeta(link);
    if (byUrl) return byUrl;
  }
  if (title) {
    const byTitle = store.findTrackMetaByTitle(title);
    if (byTitle) return byTitle;
  }
  return null;
}

function sourceLabel(source) {
  switch (source) {
    case 'soundcloud': return 'ساندکلاد';
    case 'youtube': return 'یوتیوب';
    case 'spotify': return 'اسپاتیفای';
    case 'radio': return 'رادیو';
    case 'direct': return 'لینک مستقیم';
    default: return source || '';
  }
}

function buildTrack(song) {
  if (!song || !song.Title) return null;
  const link = song.Link || '';
  const meta = findMeta(link, song.Title);
  const source = (meta && meta.source) || (song.AudioType && song.AudioType !== 'nova' ? song.AudioType : '') || '';
  const radioSlug = (meta && meta.radioSlug) || '';
  let duration = clampNum(song.Length, 0, 24 * 3600, 0);
  if (!duration && meta && meta.duration) duration = Number(meta.duration) || 0;
  let position = clampNum(song.Position, 0, 24 * 3600, 0);
  if (duration > 0 && position > duration) position = duration;
  return {
    key: link || song.Title,
    title: (meta && meta.title) || song.Title,
    artist: (meta && meta.artist) || '',
    art: (meta && meta.art) || '',
    url: link || (meta && meta.url) || '',
    source,
    sourceLabel: sourceLabel(source),
    radioSlug,
    live: source === 'radio' || duration <= 0,
    duration,
    position,
    paused: !!song.Paused,
    meta,
  };
}

function recordTrackStart(track) {
  const now = Date.now();
  if (!track || track.radioSlug || track.source === 'radio') return;
  if (track.key === lastHistoryKey && now - lastHistoryAt < 30000) return;
  lastHistoryKey = track.key;
  lastHistoryAt = now;

  const s = store.get();
  if (!Array.isArray(s.history)) s.history = [];
  // Avoid duplicate consecutive history entries after a process restart.
  const top = s.history[0];
  if (top && top.url && track.url && store.sameTrack(top, { url: track.url, title: track.title, artist: track.artist })) {
    // Same track as the last recorded one; don't count it twice.
  } else {
    s.history.unshift({
      title: track.title,
      artist: track.artist,
      art: track.art,
      url: track.url,
      source: track.source || '',
      duration: track.duration || 0,
      at: now,
    });
    if (s.history.length > store.MAX_HISTORY) s.history.length = store.MAX_HISTORY;
  }
  const st = s.stats;
  st.tracksPlayed = (st.tracksPlayed || 0) + 1;
  const src = track.source || 'other';
  st.bySource[src] = (st.bySource[src] || 0) + 1;
  store.save();
}

function accumulateListenTime(playing) {
  const now = Date.now();
  const delta = Math.min(10, Math.max(0, (now - lastTickAt) / 1000));
  lastTickAt = now;
  if (!playing) return;
  const st = store.get().stats;
  st.listenSeconds = Math.round(((st.listenSeconds || 0) + delta) * 10) / 10;
  store.save();
}

function decorateQueueItem(it, currentKey) {
  const link = it && it.Link ? String(it.Link) : '';
  const meta = link ? store.getTrackMeta(link) : null;
  let title = (meta && meta.title) || (it && it.Title) || 'Track';
  let artist = (meta && meta.artist) || '';
  // Try to parse "Artist - Title" from YouTube-ish titles when no meta exists.
  if (!meta && !artist) {
    const m = /^(.{2,60}?)\s+-\s+(.{2,120})$/.exec(title);
    if (m && !/topic$/i.test(m[1])) {
      artist = m[1].trim();
      title = m[2].trim();
    }
  }
  return {
    title,
    artist,
    art: (meta && meta.art) || '',
    url: link,
    duration: (meta && meta.duration) || 0,
    source: (meta && meta.source) || '',
    isCurrent: !!currentKey && link === currentKey,
  };
}

function buildPlayback(raw, track) {
  const settings = store.get().settings;
  const volume = raw.volume !== null && raw.volume !== undefined ? Math.round(raw.volume) : (settings.volumeDefault || 50);
  const repeat = LOOP_NAMES[raw.repeat] || 'off';
  const random = !!raw.random;
  if (!track) {
    return {
      playing: false,
      paused: false,
      title: '',
      artist: '',
      art: '',
      url: '',
      source: '',
      sourceLabel: '',
      radioSlug: '',
      live: false,
      duration: 0,
      position: 0,
      volume,
      repeat,
      random,
      nowText: '',
      listeners: 0,
      stationName: '',
    };
  }

  const playback = {
    playing: true,
    paused: track.paused,
    title: track.title,
    artist: track.artist,
    art: track.art,
    url: track.url,
    source: track.source,
    sourceLabel: track.sourceLabel,
    radioSlug: track.radioSlug,
    live: track.live,
    duration: track.duration,
    position: Math.round(track.position * 10) / 10,
    volume,
    repeat,
    random,
    nowText: '',
    listeners: 0,
    stationName: '',
  };

  if (track.radioSlug || track.source === 'radio') {
    radiox.refresh();
    const stations = radiox.listStationViews();
    let st = track.radioSlug ? stations.find((x) => x.slug === track.radioSlug) : null;
    if (!st && track.url) {
      const slug = radiox.extractRadioxSlug(track.url);
      if (slug) st = stations.find((x) => x.slug === slug);
    }
    if (st) {
      playback.radioSlug = st.slug;
      playback.title = st.name;
      playback.artist = st.label || 'پخش زنده';
      playback.stationName = st.name;
      playback.live = true;
      playback.listeners = st.listeners || 0;
      if (st.now) {
        playback.art = st.now.art || playback.art;
        playback.nowText = st.now.text || [st.now.artist, st.now.title].filter(Boolean).join(' - ');
        playback.nowTitle = st.now.title || '';
        playback.nowArtist = st.now.artist || '';
      } else {
        playback.nowText = 'اطلاعات زنده رادیو در دسترس نیست';
      }
    }
  }
  return playback;
}

async function compute() {
  const raw = await collectRaw();
  const snap = raw.snap;
  const settings = store.get().settings;
  const entry = raw.entry;
  const track = buildTrack(raw.song);

  // --- statistics & history ---
  if (track) {
    if (track.key !== lastSongKey) {
      lastSongKey = track.key;
      lastTrackMeta = track;
      recordTrackStart(track);
    }
    accumulateListenTime(!track.paused);
  } else {
    if (lastSongKey !== '') lastSongKey = '';
    lastTrackMeta = null;
    accumulateListenTime(false);
  }

  const playback = buildPlayback(raw, track);

  // --- queue ---
  let upcoming = [];
  let queueTotal = 0;
  const qinfo = raw.queueInfo;
  if (qinfo && Array.isArray(qinfo.items)) {
    const items = qinfo.items.filter((x) => x && (x.Link || x.Title));
    queueTotal = typeof qinfo.total === 'number' ? qinfo.total : items.length;
    const idx = typeof qinfo.foundIndex === 'number' ? qinfo.foundIndex : -1;
    const after = idx >= 0 ? qinfo.items.slice(idx + 1) : qinfo.items;
    upcoming = after
      .filter((x) => x && (x.Link || x.Title))
      .slice(0, MAX_UPCOMING)
      .map((it) => decorateQueueItem(it, ''));
  }

  // --- bot / connection ---
  const statusCode = entry && typeof entry.Status === 'number' ? entry.Status : 0;
  const ts = raw.ts || {};
  const connected = statusCode === 2 && ts.connected !== false;
  const bot = {
    phase: snap.phase,
    configured: !!(String(settings.tsHost || '').trim() && String(settings.adminUid || '').trim()),
    apiOk: raw.apiOk,
    ping: raw.ping,
    status: statusCode,
    connected,
    connecting: statusCode === 1,
    botName: ts.botName || (connected ? String(settings.botName || 'Nova') : '') || '',
    server: String(settings.tsHost || ''),
    port: parseInt(settings.tsPort, 10) || 9987,
    channel: ts.channelName || '',
    channelId: ts.channelId || 0,
    listeners: Array.isArray(ts.listeners) ? ts.listeners : [],
    pluginsReady: !!snap.pluginsReady,
    manualOffline: !!snap.manualOffline,
    restarts: snap.restarts || 0,
    lastError: snap.lastError || '',
    pid: snap.pid || null,
  };

  const s = store.get();
  const st = s.stats;
  const stats = {
    tracksPlayed: st.tracksPlayed || 0,
    listenSeconds: Math.round(st.listenSeconds || 0),
    bySource: st.bySource || {},
    likes: (s.likes || []).length,
    playlists: (s.playlists || []).length,
    historyCount: (s.history || []).length,
    radios: (s.radios || []).length,
  };

  return {
    ts: Date.now(),
    bot,
    playback,
    queue: { songCount: queueTotal, upcoming },
    radio: playback.radioSlug ? {
      slug: playback.radioSlug,
      name: playback.stationName || playback.title,
      nowText: playback.nowText || '',
      listeners: playback.listeners || 0,
    } : null,
    stats,
  };
}

function getStatus() {
  if (inflight) return inflight;
  inflight = compute().catch((err) => {
    log.warn('status computation failed: ' + (err && err.message));
    return { ts: Date.now(), error: 'وضعیت در دسترس نیست', bot: { connected: false, phase: 'error', lastError: '' }, playback: { playing: false }, queue: { songCount: 0, upcoming: [] }, radio: null, stats: {} };
  }).finally(() => {
    inflight = null;
  });
  return inflight;
}

module.exports = { getStatus, collectRaw, sourceLabel };

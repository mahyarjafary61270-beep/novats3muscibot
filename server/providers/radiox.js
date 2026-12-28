'use strict';

// radiox.pro radio provider.
//
// Eight fixed stations are always present in the panel (they cannot be
// deleted). Live metadata (now playing, cover, listeners, next song) comes
// from https://radiox.pro/api/stations and is refreshed every 12 seconds.
// Custom radio streams added by the admin are stored next to them; when a
// custom stream belongs to radiox it gets the same live metadata.

const store = require('../store');
const logger = require('../logbus').makeLogger('radio');
const { fetchJson } = require('./http');
const { clampInt } = require('../util');

const API_URL = 'https://radiox.pro/api/stations';
const REFRESH_MS = 12000;
const MIN_FETCH_GAP_MS = 9000;

const BUILTIN_STATIONS = [
  { slug: 'rapfa', name: 'Rap Fa', label: 'رپ فارسی', stream: 'https://stream.radiox.pro/listen/rapfa/radio.mp3' },
  { slug: 'phonk', name: 'Phonk', label: 'پرانرژی', stream: 'https://stream.radiox.pro/listen/phonk/radio.mp3' },
  { slug: 'shooti', name: 'Shooti', label: 'شوتی', stream: 'https://stream.radiox.pro/listen/shooti/radio.mp3' },
  { slug: 'classic', name: 'Classic', label: 'قدیمی و خاطره‌انگیز', stream: 'https://stream.radiox.pro/listen/classic/radio.mp3' },
  { slug: 'khaaz', name: 'Khaaz', label: 'نوستالژی', stream: 'https://stream.radiox.pro/listen/khaaz/radio.mp3' },
  { slug: 'ebi', name: 'Ebi', label: 'ابی', stream: 'https://stream.radiox.pro/listen/ebi/radio.mp3' },
  { slug: 'hiphop', name: 'HipHop', label: 'خارجی', stream: 'https://stream.radiox.pro/listen/hiphop/radio.mp3' },
  { slug: 'lofi', name: 'Lo-Fi', label: 'آروم', stream: 'https://stream.radiox.pro/listen/lofi/radio.mp3' },
];

const runtime = new Map(); // slug -> { now, next, listeners, radioxName, stream }
let lastFetch = 0;
let lastWarn = 0;
let inflight = null;
let timer = null;

// ---------------------------------------------------------------------------
//  Stored radios (built-in + custom)
// ---------------------------------------------------------------------------

function seedBuiltins() {
  const s = store.get();
  if (!Array.isArray(s.radios)) s.radios = [];
  let changed = false;
  // Remove any duplicate builtin slugs first.
  const seen = new Set();
  s.radios = s.radios.filter((r) => {
    if (!r || !r.slug) return false;
    if (BUILTIN_STATIONS.some((b) => b.slug === r.slug)) {
      if (seen.has(r.slug)) return false;
      seen.add(r.slug);
      return true;
    }
    return true;
  });
  // Ensure all eight built-ins exist and keep their fixed properties.
  BUILTIN_STATIONS.forEach((b, index) => {
    let cur = s.radios.find((r) => r.slug === b.slug);
    if (!cur) {
      cur = { slug: b.slug, createdAt: 0 };
      s.radios.push(cur);
      changed = true;
    }
    const want = { name: b.name, label: b.label, stream: b.stream, builtin: true, order: index };
    for (const k of Object.keys(want)) {
      if (cur[k] !== want[k]) { cur[k] = want[k]; changed = true; }
    }
  });
  if (changed) store.save();
  return changed;
}

function listRadios() {
  const radios = store.get().radios || [];
  return radios.slice().sort((a, b) => {
    if (!!a.builtin !== !!b.builtin) return a.builtin ? -1 : 1;
    if (a.builtin && b.builtin) return (a.order || 0) - (b.order || 0);
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

function compact(value) {
  return String(value || '').toLowerCase().replace(/[\s\-_!]+/g, '').trim();
}

function extractRadioxSlug(url) {
  const m = /\/listen\/([^/?#]+)/i.exec(String(url || ''));
  return m ? m[1].toLowerCase() : '';
}

function findStored(slug) {
  return (store.get().radios || []).find((r) => r.slug === slug) || null;
}

function findStoredByName(name) {
  const raw = String(name || '').trim().replace(/^!?radio\s+/i, '');
  if (!raw) return null;
  const q = raw.toLowerCase();
  const qc = compact(raw);
  const radios = listRadios();
  let hit = radios.find((r) => r.slug.toLowerCase() === q);
  if (hit) return hit;
  hit = radios.find((r) => String(r.name || '').toLowerCase() === q);
  if (hit) return hit;
  hit = radios.find((r) => String(r.label || '').toLowerCase() === q);
  if (hit) return hit;
  hit = radios.find((r) => compact(r.slug) === qc || compact(r.name) === qc || compact(r.label) === qc);
  return hit || null;
}

// ---------------------------------------------------------------------------
//  Live metadata from radiox.pro
// ---------------------------------------------------------------------------

function mapStation(st) {
  if (!st) return null;
  const streamUrl = st.listen_url || (Array.isArray(st.mounts) && st.mounts[0] && st.mounts[0].url) || '';
  const slug = extractRadioxSlug(streamUrl);
  if (!slug) return null;
  const nowSong = (st.now_playing && st.now_playing.song) || {};
  const nextSong = (st.playing_next && st.playing_next.song) || {};
  const listeners = (st.listeners && (st.listeners.current ?? st.listeners.unique)) || 0;
  const mk = (song) => ({
    title: String(song.title || ''),
    artist: String(song.artist || ''),
    text: String(song.text || [song.artist, song.title].filter(Boolean).join(' - ')),
    art: String(song.art || ''),
  });
  return {
    slug,
    radioxName: String(st.name || ''),
    description: String(st.description || ''),
    genre: String(st.genre || ''),
    stream: streamUrl,
    now: mk(nowSong),
    next: mk(nextSong),
    listeners: Math.max(0, Number(listeners) || 0),
  };
}

async function doRefresh() {
  const data = await fetchJson(API_URL, { timeoutMs: 9000, maxBytes: 3 * 1024 * 1024 });
  const stations = Array.isArray(data && data.stations) ? data.stations : [];
  for (const st of stations) {
    const info = mapStation(st);
    if (info) runtime.set(info.slug, info);
  }
  lastFetch = Date.now();
}

async function refresh(force = false) {
  if (!force && Date.now() - lastFetch < MIN_FETCH_GAP_MS) return;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      await doRefresh();
    } catch (err) {
      if (Date.now() - lastWarn > 60000) {
        lastWarn = Date.now();
        logger.warn('radiox refresh failed: ' + (err && err.message));
      }
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

function start() {
  refresh(true);
  if (timer) clearInterval(timer);
  timer = setInterval(() => { refresh().catch(() => {}); }, REFRESH_MS);
  if (timer.unref) timer.unref();
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

// ---------------------------------------------------------------------------
//  Views & resolution
// ---------------------------------------------------------------------------

function imageProxy(url) {
  if (!url) return '';
  return '/api/img?u=' + encodeURIComponent(url);
}

function runtimeFor(slug) {
  return runtime.get(String(slug || '').toLowerCase()) || null;
}

function buildView(station) {
  const rt = runtimeFor(station.slug) || (station.stream ? runtimeFor(extractRadioxSlug(station.stream)) : null);
  const now = rt ? rt.now : null;
  const next = rt ? rt.next : null;
  return {
    slug: station.slug,
    name: station.name,
    label: station.label || '',
    stream: station.stream,
    builtin: !!station.builtin,
    createdAt: station.createdAt || 0,
    genre: rt ? rt.genre : '',
    now: now ? { title: now.title, artist: now.artist, text: now.text, art: imageProxy(now.art), artRaw: now.art } : null,
    next: next ? { title: next.title, artist: next.artist, text: next.text, art: imageProxy(next.art) } : null,
    listeners: rt ? rt.listeners : 0,
  };
}

function listStationViews() {
  refresh();
  return listRadios().map(buildView);
}

// Resolves "!radio <name>" / panel play into a station description.
function resolveByName(name) {
  const stored = findStoredByName(name);
  if (stored) return stationPayload(stored);
  // Fallback: any radiox.pro station by slug or name (not listed in !radio).
  refresh();
  const raw = String(name || '').trim().replace(/^!?radio\s+/i, '');
  const q = raw.toLowerCase();
  const qc = compact(raw);
  for (const rt of runtime.values()) {
    if (rt.slug === q || compact(rt.slug) === qc || compact(rt.radioxName) === qc) {
      return stationPayload({
        slug: rt.slug,
        name: rt.radioxName || rt.slug,
        label: rt.genre || '',
        stream: rt.stream,
        builtin: false,
      });
    }
  }
  return null;
}

function resolveBySlug(slug) {
  const s = String(slug || '').toLowerCase();
  const stored = findStored(s);
  if (stored) return stationPayload(stored);
  refresh();
  const rt = runtime.get(s);
  if (rt) {
    return stationPayload({
      slug: rt.slug,
      name: rt.radioxName || rt.slug,
      label: rt.genre || '',
      stream: rt.stream,
      builtin: false,
    });
  }
  return null;
}

function stationPayload(station) {
  const rt = runtimeFor(station.slug) || runtimeFor(extractRadioxSlug(station.stream));
  const now = rt ? rt.now : null;
  const stream = station.stream || (rt && rt.stream) || '';
  return {
    slug: station.slug,
    name: station.name,
    label: station.label || '',
    stream,
    builtin: !!station.builtin,
    title: station.name,
    artist: station.label || '',
    art: now && now.art ? imageProxy(now.art) : '',
    now: now || null,
    listeners: rt ? rt.listeners : 0,
  };
}

// Used when a radiox stream URL is passed directly to !play.
function findStationByStream(url) {
  const target = String(url || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
  if (!target) return null;
  for (const r of store.get().radios || []) {
    if (String(r.stream || '').split('?')[0].replace(/\/+$/, '').toLowerCase() === target) return r;
  }
  refresh();
  const slug = extractRadioxSlug(target);
  if (slug && runtime.has(slug)) {
    const rt = runtime.get(slug);
    return { slug, name: rt.radioxName || slug, label: rt.genre || '', stream: rt.stream || url, builtin: false };
  }
  return null;
}

// ---------------------------------------------------------------------------
//  Custom radios (admin)
// ---------------------------------------------------------------------------

function addCustom({ name, label, stream }) {
  const s = store.get();
  const cleanName = String(name || '').trim().slice(0, 60);
  const cleanLabel = String(label || '').trim().slice(0, 80);
  const cleanStream = String(stream || '').trim();
  if (!cleanName) return { ok: false, error: 'نام رادیو را وارد کن.' };
  let u;
  try { u = new URL(cleanStream); } catch (_) { return { ok: false, error: 'لینک پخش رادیو معتبر نیست.' }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: 'لینک رادیو باید http یا https باشد.' };
  if ((s.radios || []).length >= 60) return { ok: false, error: 'حداکثر ۶۰ رادیو می‌توانی داشته باشی.' };

  let base = require('../util').slugify(cleanName, '');
  if (!base) base = 'radio' + require('../util').randomSlug(4);
  let slug = base;
  let n = 2;
  while ((s.radios || []).some((r) => r.slug === slug)) {
    slug = base + n;
    n++;
  }
  const station = {
    slug,
    name: cleanName,
    label: cleanLabel,
    stream: cleanStream,
    builtin: false,
    createdAt: Date.now(),
  };
  if (!Array.isArray(s.radios)) s.radios = [];
  s.radios.push(station);
  store.saveNow();
  refresh();
  return { ok: true, station: buildView(station) };
}

function updateCustom(slug, { name, label, stream }) {
  const st = findStored(slug);
  if (!st) return { ok: false, error: 'رادیو پیدا نشد.' };
  if (st.builtin) return { ok: false, error: 'رادیوهای پیش‌فرض قابل ویرایش نیستند.' };
  if (name !== undefined) {
    const n = String(name || '').trim().slice(0, 60);
    if (!n) return { ok: false, error: 'نام رادیو را وارد کن.' };
    st.name = n;
  }
  if (label !== undefined) st.label = String(label || '').trim().slice(0, 80);
  if (stream !== undefined) {
    const u = String(stream || '').trim();
    if (!/^https?:\/\//i.test(u)) return { ok: false, error: 'لینک پخش رادیو معتبر نیست.' };
    st.stream = u;
  }
  store.saveNow();
  refresh();
  return { ok: true, station: buildView(st) };
}

function removeCustom(slug) {
  const s = store.get();
  const st = findStored(slug);
  if (!st) return { ok: false, error: 'رادیو پیدا نشد.' };
  if (st.builtin) return { ok: false, error: 'رادیوهای پیش‌فرض قابل حذف نیستند.' };
  s.radios = (s.radios || []).filter((r) => r.slug !== slug);
  store.saveNow();
  return { ok: true };
}

module.exports = {
  BUILTIN_STATIONS,
  seedBuiltins,
  start,
  stop,
  refresh,
  listStationViews,
  buildView,
  resolveByName,
  resolveBySlug,
  findStationByStream,
  addCustom,
  updateCustom,
  removeCustom,
  extractRadioxSlug,
  imageProxy,
  clampInt,
};

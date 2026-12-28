'use strict';

// SoundCloud provider.
//   * Search: public API v2 (client_id scraped from soundcloud.com, cached 12h)
//     with yt-dlp `scsearch` as an automatic fallback.
//   * Playback: API v2 resolve -> progressive/MP3 transcoding -> direct stream
//     URL, with yt-dlp as fallback.

const store = require('../store');
const { fetchJson, fetchText, HttpError } = require('./http');
const { ytdlpJson } = require('./ytdlp');
const { encodeUrlId, pickThumbnail, userError, similarity, normText, clampInt } = require('../util');

const CLIENT_ID_TTL_MS = 12 * 60 * 60 * 1000;

function invalidateClientId() {
  const s = store.get();
  s.cache.scClientId = '';
  s.cache.scClientIdAt = 0;
  store.save();
}

async function fetchFreshClientId() {
  const html = await fetchText('https://soundcloud.com/', {
    timeoutMs: 12000,
    maxBytes: 4 * 1024 * 1024,
    headers: { Accept: 'text/html,application/xhtml+xml' },
  });
  let m = html.match(/client_id\s*[:=]\s*["']([a-zA-Z0-9]{32})["']/);
  if (m) return m[1];

  const scripts = [];
  const re = /<script[^>]+src="(https:\/\/[^"]+\.js)"/g;
  let match;
  while ((match = re.exec(html)) && scripts.length < 10) {
    if (/sndcdn\.com|soundcloud\.com/.test(match[1])) scripts.push(match[1]);
  }
  for (const src of scripts) {
    try {
      const js = await fetchText(src, { timeoutMs: 12000, maxBytes: 8 * 1024 * 1024 });
      const mm = js.match(/client_id\s*[:=]\s*["']([a-zA-Z0-9]{32})["']/);
      if (mm) return mm[1];
    } catch (_) { /* try the next script */ }
  }
  return '';
}

async function getClientId(force = false) {
  const s = store.get();
  const cached = s.cache.scClientId || '';
  const cachedAt = s.cache.scClientIdAt || 0;
  if (!force && cached && Date.now() - cachedAt < CLIENT_ID_TTL_MS) return cached;
  try {
    const fresh = await fetchFreshClientId();
    if (fresh) {
      s.cache.scClientId = fresh;
      s.cache.scClientIdAt = Date.now();
      store.save();
      return fresh;
    }
  } catch (_) { /* fall through */ }
  return cached;
}

function upgradeArt(url) {
  if (!url) return '';
  let out = String(url);
  if (out.includes('-large.')) out = out.replace('-large.', '-t500x500.');
  else if (out.endsWith('-large')) out = out.slice(0, -6) + '-t500x500';
  return out;
}

function normalizeApiTrack(t) {
  if (!t || !t.permalink_url) return null;
  const url = String(t.permalink_url);
  let title = String(t.title || 'Track');
  let artist = (t.publisher_metadata && t.publisher_metadata.artist) || (t.user && t.user.username) || '';
  artist = String(artist || '');
  if (artist) {
    const prefix = artist.toLowerCase() + ' - ';
    if (title.toLowerCase().startsWith(prefix)) title = title.slice(prefix.length);
  }
  const art = upgradeArt(t.artwork_url || (t.user && t.user.avatar_url) || '');
  const duration = Math.round((t.full_duration || t.duration || 0) / 1000) || 0;
  const plays = Number(t.playback_count || 0) || 0;
  const likes = Number(t.likes_count || t.favoritings_count || 0) || 0;
  return {
    source: 'soundcloud',
    id: encodeUrlId(url),
    title,
    artist,
    art,
    duration,
    url,
    plays,
    likes,
    popularity: plays,
    createdAt: t.created_at || null,
  };
}

async function searchViaApi(query, limit, clientId) {
  const u = new URL('https://api-v2.soundcloud.com/search/tracks');
  u.searchParams.set('q', query);
  u.searchParams.set('client_id', clientId);
  u.searchParams.set('limit', String(Math.min(50, Math.max(limit * 2, 20))));
  u.searchParams.set('offset', '0');
  u.searchParams.set('linked_partitioning', '1');
  u.searchParams.set('app_locale', 'en');
  const data = await fetchJson(u.toString(), { timeoutMs: 12000, maxBytes: 3 * 1024 * 1024 });
  const list = Array.isArray(data && data.collection) ? data.collection : [];
  return list.map(normalizeApiTrack).filter(Boolean);
}

function mapYtDlpEntry(e) {
  if (!e) return null;
  let url = e.webpage_url || e.url || '';
  if (!/^https?:\/\//i.test(url)) {
    if (/^[a-zA-Z0-9_-]+$/.test(String(e.id || '')) && /soundcloud/i.test(String(e.ie_key || e._type || 'soundcloud'))) {
      url = 'https://soundcloud.com/' + e.id;
    } else if (/^https?:\/\//i.test(String(e.permalink_url || ''))) {
      url = e.permalink_url;
    } else {
      return null;
    }
  }
  const duration = Math.round(Number(e.duration) || 0);
  return {
    source: 'soundcloud',
    id: encodeUrlId(url),
    title: String(e.title || 'Track'),
    artist: String(e.uploader || e.channel || e.creator || ''),
    art: pickThumbnail(e),
    duration,
    url,
    plays: Number(e.view_count || 0) || 0,
    likes: Number(e.like_count || 0) || 0,
    popularity: Number(e.view_count || 0) || 0,
    createdAt: null,
  };
}

async function searchViaYtDlp(query, limit) {
  const n = clampInt(limit, 1, 25, 12);
  const data = await ytdlpJson([`scsearch${n}:${query}`, '--flat-playlist'], { timeoutMs: 30000 });
  const entries = Array.isArray(data && data.entries) ? data.entries : [];
  return entries.map(mapYtDlpEntry).filter(Boolean);
}

function sortResults(items, sort) {
  const arr = items.slice();
  if (sort === 'popular') {
    arr.sort((a, b) => (b.plays || 0) - (a.plays || 0));
  } else if (sort === 'newest') {
    arr.sort((a, b) => {
      const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
      const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
      return tb - ta;
    });
  }
  return arr;
}

async function searchSoundCloud(query, limit = 12, sort = 'relevance') {
  const q = String(query || '').trim();
  if (!q) return [];
  const n = clampInt(limit, 1, 30, 12);
  let items = [];
  let clientId = await getClientId();
  if (clientId) {
    try {
      items = await searchViaApi(q, n, clientId);
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
        invalidateClientId();
        clientId = await getClientId(true);
        if (clientId) {
          try { items = await searchViaApi(q, n, clientId); } catch (_) { items = []; }
        }
      }
    }
  }
  if (!items.length) {
    items = await searchViaYtDlp(q, n);
  }
  return sortResults(items, sort).slice(0, n);
}

// ---------------------------------------------------------------------------
//  Resolution (playable stream URL)
// ---------------------------------------------------------------------------

function isTrackUrl(url) {
  try {
    const u = new URL(url);
    return /(^|\.)soundcloud\.com$/i.test(u.hostname) && !/\/(sets|you|discover|search|stream|upload|pages|groups|charts|tags|people)(\/|$)/i.test(u.pathname);
  } catch (_) {
    return false;
  }
}

function normalizeTrackUrl(url) {
  try {
    const u = new URL(url);
    if (/on\.soundcloud\.com$/i.test(u.hostname)) return url;
    u.search = '';
    u.hash = '';
    return u.toString().replace(/\/+$/, '');
  } catch (_) {
    return url;
  }
}

async function resolveViaApi(url, clientId) {
  const resolveUrl = `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(url)}&client_id=${encodeURIComponent(clientId)}`;
  const info = await fetchJson(resolveUrl, { timeoutMs: 12000, maxBytes: 4 * 1024 * 1024 });
  if (!info || info.kind !== 'track') throw userError('این لینک ساندکلاد یک آهنگ تکی نیست.');
  const transcodings = (info.media && info.media.transcodings) || [];
  const pick = transcodings.find((x) => x && x.format && x.format.protocol === 'progressive')
    || transcodings.find((x) => x && x.format && /mpeg|mp3/i.test(String(x.format.mime_type || '')))
    || null;
  if (!pick || !pick.url) throw userError('فرمت قابل پخش برای این آهنگ ساندکلاد پیدا نشد.');
  const sep = pick.url.includes('?') ? '&' : '?';
  const stream = await fetchJson(pick.url + sep + 'client_id=' + encodeURIComponent(clientId), { timeoutMs: 12000 });
  if (!stream || !stream.url) throw userError('لینک پخش ساندکلاد دریافت نشد.');

  let title = String(info.title || 'Track');
  let artist = String((info.publisher_metadata && info.publisher_metadata.artist) || (info.user && info.user.username) || '');
  if (artist) {
    const prefix = artist.toLowerCase() + ' - ';
    if (title.toLowerCase().startsWith(prefix)) title = title.slice(prefix.length);
  }
  const permalink = info.permalink_url || url;
  return {
    playUri: stream.url,
    url: permalink,
    title,
    artist,
    art: upgradeArt(info.artwork_url || (info.user && info.user.avatar_url) || ''),
    duration: Math.round((info.full_duration || info.duration || 0) / 1000) || 0,
    source: 'soundcloud',
  };
}

async function resolveViaYtDlp(url) {
  let info = await ytdlpJson(['--no-playlist', '-f', 'bestaudio/best', url], { timeoutMs: 50000 });
  if (info && !info.url && Array.isArray(info.entries) && info.entries.length) info = info.entries[0];
  if (!info || !info.url) throw userError('لینک پخش ساندکلاد دریافت نشد.');
  return {
    playUri: info.url,
    url: info.webpage_url || url,
    title: String(info.title || 'Track'),
    artist: String(info.uploader || info.creator || info.album_artist || ''),
    art: pickThumbnail(info),
    duration: Math.round(Number(info.duration) || 0) || 0,
    source: 'soundcloud',
  };
}

async function resolveSoundCloud(url) {
  const target = normalizeTrackUrl(url);
  let clientId = await getClientId();
  if (clientId) {
    try {
      return await resolveViaApi(target, clientId);
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) invalidateClientId();
      // Fall back to yt-dlp below (API errors, private-ish endpoints, ...).
    }
  }
  try {
    return await resolveViaYtDlp(url);
  } catch (err) {
    throw userError(err.userMessage || 'پخش این لینک ساندکلاد ممکن نشد.');
  }
}

// Picks the best SoundCloud match for a "title artist" query (used by Spotify).
async function findBestSoundCloudMatch(title, artist) {
  const query = `${title} ${artist}`.trim();
  if (!query) return null;
  let items = [];
  try {
    items = await searchSoundCloud(query, 5, 'relevance');
  } catch (_) {
    return null;
  }
  if (!items.length) return null;
  let best = items[0];
  let bestScore = -1;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const titleSim = similarity(title, it.title);
    const artistSim = artist ? similarity(artist, it.artist) : 0;
    const artistInTitle = artist && normText(it.title).includes(normText(artist)) ? 0.15 : 0;
    const score = titleSim * 1.0 + artistSim * 0.45 + artistInTitle - i * 0.04;
    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }
  return best;
}

module.exports = {
  searchSoundCloud,
  resolveSoundCloud,
  findBestSoundCloudMatch,
  getClientId,
  invalidateClientId,
  isTrackUrl,
};

'use strict';

// Spotify provider.
//   * Works WITHOUT credentials by reading the public embed page
//     (open.spotify.com/embed/<type>/<id> -> __NEXT_DATA__).
//   * When SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET are configured, the
//     official Web API is used for search and for full playlists/albums.
//   * NOVA never streams from Spotify itself: tracks are only metadata and
//     are resolved through SoundCloud (primary) or YouTube (fallback) in
//     resolver.js.

const store = require('../store');
const { fetchText, fetchJson, request, BROWSER_UA, HttpError } = require('./http');
const { encodeUrlId, userError, clampInt, ttlCache } = require('../util');

const embedCache = ttlCache(10 * 60 * 1000, 300);
const apiCache = ttlCache(10 * 60 * 1000, 300);
let tokenCache = { token: '', expiresAt: 0 };

// ---------------------------------------------------------------------------
//  URL parsing
// ---------------------------------------------------------------------------

function isSpotifyUrl(value) {
  if (!value || typeof value !== 'string') return false;
  const v = value.trim();
  if (/^spotify:(track|album|playlist|artist|episode|show):/i.test(v)) return true;
  try {
    const u = new URL(v);
    return /(^|\.)open\.spotify\.com$/i.test(u.hostname) || /(^|\.)play\.spotify\.com$/i.test(u.hostname);
  } catch (_) {
    return false;
  }
}

function isPlaylistLike(value) {
  const p = parseSpotifyUrl(value);
  return !!p && (p.type === 'playlist' || p.type === 'album');
}

function parseSpotifyUrl(value) {
  if (!value || typeof value !== 'string') return null;
  const v = value.trim();
  const uriMatch = /^spotify:(track|album|playlist|artist):([A-Za-z0-9]+)$/i.exec(v);
  if (uriMatch) {
    const type = uriMatch[1].toLowerCase();
    const id = uriMatch[2];
    return { type, id, url: `https://open.spotify.com/${type}/${id}` };
  }
  let u;
  try { u = new URL(v); } catch (_) { return null; }
  if (!/(^|\.)(open|play)\.spotify\.com$/i.test(u.hostname)) return null;
  const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts.length && /^intl-[a-z]{2}(-[a-z]{2})?$/i.test(parts[0])) parts.shift();
  if (parts.length && /^embed(-legacy)?$/i.test(parts[0])) parts.shift();
  if (parts.length >= 4 && parts[0] === 'user' && parts[2] === 'playlist') {
    return { type: 'playlist', id: parts[3], url: `https://open.spotify.com/playlist/${parts[3]}` };
  }
  if (parts.length < 2) return null;
  const type = parts[0].toLowerCase();
  const id = parts[1];
  if (!['track', 'album', 'playlist', 'artist'].includes(type)) return null;
  if (!/^[A-Za-z0-9]+$/.test(id)) return null;
  return { type, id, url: `https://open.spotify.com/${type}/${id}` };
}

// ---------------------------------------------------------------------------
//  Credentials / official Web API
// ---------------------------------------------------------------------------

function getCreds() {
  const s = store.get().settings;
  return {
    clientId: (s.spotifyClientId || '').trim(),
    clientSecret: (s.spotifyClientSecret || '').trim(),
  };
}

function hasApiCreds() {
  const c = getCreds();
  return !!(c.clientId && c.clientSecret);
}

async function getToken(force = false) {
  const c = getCreds();
  if (!c.clientId || !c.clientSecret) throw userError('اطلاعات API اسپاتیفای تنظیم نشده است.');
  if (!force && tokenCache.token && tokenCache.expiresAt > Date.now() + 30000) return tokenCache.token;
  const basic = Buffer.from(`${c.clientId}:${c.clientSecret}`, 'utf8').toString('base64');
  let text;
  try {
    const res = await request('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      timeoutMs: 12000,
    });
    text = res.buffer.toString('utf8');
    if (!res.ok) throw new HttpError('token ' + res.status, res.status);
  } catch (err) {
    throw userError('دریافت توکن API اسپاتیفای ناموفق بود؛ Client ID و Secret را بررسی کن.');
  }
  let data;
  try { data = JSON.parse(text); } catch (_) { throw userError('پاسخ نامعتبر از اسپاتیفای دریافت شد.'); }
  if (!data || !data.access_token) throw userError('توکن API اسپاتیفای دریافت نشد.');
  tokenCache = { token: data.access_token, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
  return tokenCache.token;
}

async function apiGet(path, retry = true) {
  const token = await getToken();
  try {
    return await fetchJson('https://api.spotify.com/v1' + path, {
      timeoutMs: 15000,
      maxBytes: 8 * 1024 * 1024,
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (err) {
    if (err instanceof HttpError && err.status === 401 && retry) {
      tokenCache = { token: '', expiresAt: 0 };
      await getToken(true);
      return apiGet(path, false);
    }
    if (err instanceof HttpError && err.status === 404) {
      throw userError('این مورد در اسپاتیفای پیدا نشد.');
    }
    if (err instanceof HttpError && err.status === 403) {
      throw userError('دسترسی API اسپاتیفای رد شد؛ اطلاعات برنامه را بررسی کن.');
    }
    if (err instanceof HttpError && err.status === 429) {
      throw userError('محدودیت تعداد درخواست اسپاتیفای؛ کمی بعد دوباره تلاش کن.');
    }
    throw userError('ارتباط با API اسپاتیفای ناموفق بود.');
  }
}

function pickImage(images) {
  if (!Array.isArray(images) || !images.length) return '';
  return images[0] && images[0].url ? images[0].url : '';
}

function normalizeApiTrack(t, fallbackArt = '') {
  if (!t) return null;
  const title = String(t.name || 'Track');
  const artist = Array.isArray(t.artists) ? t.artists.map((a) => a && a.name).filter(Boolean).join(', ') : '';
  const url = (t.external_urls && t.external_urls.spotify) || (t.id ? `https://open.spotify.com/track/${t.id}` : '');
  if (!url) return null;
  return {
    title,
    artist,
    duration: Math.round((Number(t.duration_ms) || 0) / 1000),
    url,
    art: pickImage(t.album && t.album.images) || fallbackArt,
    releaseDate: (t.album && t.album.release_date) || null,
    popularity: Number(t.popularity) || 0,
  };
}

async function apiSearch(query, limit) {
  const n = clampInt(limit, 1, 30, 12);
  const data = await apiGet(`/search?q=${encodeURIComponent(query)}&type=track&limit=${n}&market=US`);
  const items = (data && data.tracks && Array.isArray(data.tracks.items)) ? data.tracks.items : [];
  return items.map((t) => normalizeApiTrack(t)).filter(Boolean);
}

async function apiPlaylistTracks(id, limit) {
  const n = clampInt(limit, 1, 300, 100);
  const meta = await apiGet(`/playlists/${encodeURIComponent(id)}`);
  const art = pickImage(meta && meta.images);
  const out = {
    title: String((meta && meta.name) || 'Spotify Playlist'),
    artist: String((meta && meta.owner && meta.owner.display_name) || ''),
    art,
    tracks: [],
  };
  const collect = (items) => {
    for (const it of items || []) {
      if (!it) continue;
      const t = it.track || it;
      if (!t || t.type === 'episode' || !t.name) continue;
      const nt = normalizeApiTrack(t, art);
      if (nt) out.tracks.push(nt);
      if (out.tracks.length >= n) break;
    }
  };
  collect(meta && meta.tracks && meta.tracks.items);
  let next = meta && meta.tracks && meta.tracks.next;
  let guard = 0;
  while (next && out.tracks.length < n && guard < 5) {
    guard++;
    try {
      const url = new URL(next);
      const page = await apiGet(url.pathname.replace(/^\/v1/, '') + url.search);
      if (!page || !Array.isArray(page.items)) break;
      collect(page.items);
      next = page.next;
    } catch (_) { break; }
  }
  return out;
}

async function apiAlbumTracks(id, limit) {
  const n = clampInt(limit, 1, 300, 100);
  const meta = await apiGet(`/albums/${encodeURIComponent(id)}`);
  const art = pickImage(meta && meta.images);
  const tracks = [];
  for (const t of (meta && meta.tracks && meta.tracks.items) || []) {
    const nt = normalizeApiTrack({ ...t, album: { images: meta.images, release_date: meta.release_date } }, art);
    if (nt) tracks.push(nt);
    if (tracks.length >= n) break;
  }
  return {
    title: String((meta && meta.name) || 'Spotify Album'),
    artist: Array.isArray(meta && meta.artists) ? meta.artists.map((a) => a && a.name).filter(Boolean).join(', ') : '',
    art,
    tracks,
  };
}

async function apiTrackMeta(id) {
  const t = await apiGet(`/tracks/${encodeURIComponent(id)}`);
  const nt = normalizeApiTrack(t);
  if (!nt) throw userError('آهنگ اسپاتیفای پیدا نشد.');
  return { title: nt.title, artist: nt.artist, art: nt.art, tracks: [nt] };
}

// ---------------------------------------------------------------------------
//  Keyless public embed
// ---------------------------------------------------------------------------

function isImageish(s) {
  return typeof s === 'string' && /^https:\/\//.test(s) && /(scdn\.co|spotifycdn\.com|fbsbx\.com|\.(jpg|jpeg|png|webp))/i.test(s);
}

function pickEmbedArt(entity) {
  const found = [];
  const walk = (v, depth) => {
    if (v == null || depth > 7 || found.length > 6) return;
    if (typeof v === 'string') {
      if (isImageish(v)) found.push(v);
      return;
    }
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    if (typeof v === 'object') {
      if (v.url && isImageish(v.url) && v.width && v.height) found.push(v.url);
      for (const k of Object.keys(v)) walk(v[k], depth + 1);
    }
  };
  walk(entity && entity.visualIdentity, 0);
  walk(entity && entity.coverArt, 0);
  return found[0] || '';
}

function artistsToText(artists) {
  if (!artists) return '';
  if (Array.isArray(artists)) return artists.map((a) => (a && (a.name || (a.profile && a.profile.name))) || '').filter(Boolean).join(', ');
  if (typeof artists === 'string') return artists;
  return artists.name || '';
}

function parseEmbedEntity(entity, type, id) {
  if (!entity || typeof entity !== 'object') throw userError('اطلاعات این صفحه اسپاتیفای قابل خواندن نبود.');
  const art = pickEmbedArt(entity);
  if (type === 'track') {
    const title = String(entity.name || entity.title || 'Track');
    const artist = artistsToText(entity.artists) || String(entity.subtitle || '');
    const duration = Math.round((Number(entity.duration || entity.duration_ms) || 0) / 1000);
    return {
      type, id, title, artist, art,
      url: `https://open.spotify.com/track/${id}`,
      tracks: [{ title, artist, duration, url: `https://open.spotify.com/track/${id}`, art }],
    };
  }
  const list = Array.isArray(entity.trackList) ? entity.trackList : (Array.isArray(entity.tracks) ? entity.tracks : []);
  const tracks = [];
  for (const t of list) {
    if (!t) continue;
    if (t.isPlayable === false) continue;
    const uri = String(t.uri || '');
    const m = /^spotify:track:([A-Za-z0-9]+)$/.exec(uri);
    let tid = m ? m[1] : '';
    if (!tid && t.uid) tid = '';
    let title = String(t.title || t.name || '').trim();
    if (!title) continue;
    const artist = String(t.subtitle || artistsToText(t.artists) || '').trim();
    const duration = Math.round((Number(t.duration || t.duration_ms) || 0) / 1000);
    let url = '';
    if (tid) {
      url = `https://open.spotify.com/track/${tid}`;
    } else if (/^https:\/\/open\.spotify\.com\/track\//.test(uri)) {
      url = uri;
    }
    if (!url) continue; // local files / unavailable tracks cannot be resolved anyway
    tracks.push({ title, artist, duration, url, art });
  }
  return {
    type, id,
    title: String(entity.name || entity.title || (type === 'album' ? 'Spotify Album' : 'Spotify Playlist')),
    artist: String(entity.subtitle || artistsToText(entity.artists) || (entity.owner && entity.owner.name) || ''),
    art,
    url: `https://open.spotify.com/${type}/${id}`,
    tracks,
  };
}

async function fetchEmbedMeta(type, id) {
  const key = `embed:${type}:${id}`;
  return embedCache.wrap(key, async () => {
    const html = await fetchText(`https://open.spotify.com/embed/${type}/${encodeURIComponent(id)}`, {
      timeoutMs: 15000,
      maxBytes: 6 * 1024 * 1024,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    const m = /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
    if (!m) throw userError('اطلاعات این صفحه اسپاتیفای دریافت نشد. اگر ادامه داشت، Client ID/Secret اسپاتیفای را در تنظیمات وارد کن.');
    let data;
    try { data = JSON.parse(m[1]); } catch (_) { throw userError('اطلاعات این صفحه اسپاتیفای قابل خواندن نبود.'); }
    const entity = data && data.props && data.props.pageProps && data.props.pageProps.state
      && data.props.pageProps.state.data && data.props.pageProps.state.data.entity;
    if (!entity) throw userError('این مورد در اسپاتیفای پیدا نشد یا عمومی نیست.');
    return parseEmbedEntity(entity, type, id);
  });
}

// ---------------------------------------------------------------------------
//  Public functions
// ---------------------------------------------------------------------------

function mapSearchTrack(t, index, query) {
  return {
    source: 'spotify',
    id: encodeUrlId(t.url),
    title: t.title,
    artist: t.artist,
    art: t.art,
    duration: t.duration || 0,
    url: t.url,
    plays: t.popularity || 0,
    likes: 0,
    popularity: t.popularity || 0,
    releaseDate: t.releaseDate || null,
  };
}

async function searchSpotify(query, limit = 12, sort = 'relevance') {
  const q = String(query || '').trim();
  if (!q) return { results: [], needsCredentials: !hasApiCreds() };
  if (!hasApiCreds()) return { results: [], needsCredentials: true };
  let items = [];
  try {
    items = await apiSearch(q, limit);
  } catch (err) {
    return { results: [], needsCredentials: false, error: err.userMessage || 'جستجوی اسپاتیفای ناموفق بود.' };
  }
  if (sort === 'popular') items.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  else if (sort === 'newest') items.sort((a, b) => String(b.releaseDate || '').localeCompare(String(a.releaseDate || '')));
  const results = items.slice(0, clampInt(limit, 1, 30, 12)).map((t, i) => mapSearchTrack(t, i, q));
  return { results, needsCredentials: false };
}

// Returns { type, id, title, artist, art, url, tracks: [{title, artist, duration, url, art}] }
async function getSpotifyMeta(url) {
  const parsed = parseSpotifyUrl(url);
  if (!parsed) throw userError('لینک اسپاتیفای معتبر نیست.');
  const { type, id } = parsed;
  if (type === 'artist') {
    throw userError('لینک هنرمند اسپاتیفای پشتیبانی نمی‌شود؛ لینک آهنگ، آلبوم یا پلی‌لیست بفرست.');
  }
  const limit = clampInt(store.get().settings.spotifyPlaylistLimit, 1, 300, 100);

  if (hasApiCreds()) {
    try {
      const key = `api:${type}:${id}:${limit}`;
      return await apiCache.wrap(key, async () => {
        if (type === 'track') {
          const m = await apiTrackMeta(id);
          return { type, id, title: m.title, artist: m.artist, art: m.art, url: parsed.url, tracks: m.tracks };
        }
        if (type === 'album') {
          const a = await apiAlbumTracks(id, limit);
          return { type, id, title: a.title, artist: a.artist, art: a.art, url: parsed.url, tracks: a.tracks };
        }
        const p = await apiPlaylistTracks(id, limit);
        return { type, id, title: p.title, artist: p.artist, art: p.art, url: parsed.url, tracks: p.tracks };
      });
    } catch (_) {
      // fall through to keyless embed
    }
  }

  try {
    const meta = await fetchEmbedMeta(type, id);
    if (meta.tracks.length > limit) meta.tracks = meta.tracks.slice(0, limit);
    return meta;
  } catch (err) {
    throw userError(err.userMessage || 'اطلاعات این صفحه اسپاتیفای دریافت نشد.');
  }
}

async function getSpotifyTrackByUrl(url) {
  const meta = await getSpotifyMeta(url);
  if (!meta.tracks.length) throw userError('آهنگ اسپاتیفای پیدا نشد.');
  const t = meta.tracks[0];
  return {
    title: t.title,
    artist: t.artist,
    duration: t.duration || 0,
    art: t.art || meta.art || '',
    url: t.url || meta.url,
  };
}

module.exports = {
  isSpotifyUrl,
  isPlaylistLike,
  parseSpotifyUrl,
  hasApiCreds,
  searchSpotify,
  getSpotifyMeta,
  getSpotifyTrackByUrl,
};

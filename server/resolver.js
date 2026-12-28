'use strict';

// NOVA resolver: turns any link / resource id into a playable stream that
// TS3AudioBot (ffmpeg) can consume.
//
//   soundcloud.com/...   -> SoundCloud (API v2 or yt-dlp)
//   youtube.com/...      -> YouTube (yt-dlp)
//   open.spotify.com/... -> metadata from Spotify, audio from SoundCloud
//                           (first) or YouTube (fallback)
//   radiox.pro streams   -> radiox live stream with station metadata
//   direct audio / radio -> passed straight through to ffmpeg
//   other http links     -> generic yt-dlp extraction, then audio probe

const store = require('./store');
const { encodeUrlId, decodeUrlId, isHttpUrl, normalizeUrl, userError, pickThumbnail, clampInt, ttlCache, similarity } = require('./util');
const { BROWSER_UA } = require('./providers/http');
const soundcloud = require('./providers/soundcloud');
const youtube = require('./providers/youtube');
const spotify = require('./providers/spotify');
const radiox = require('./providers/radiox');
const { ytdlpJson } = require('./providers/ytdlp');

const AUDIO_EXT_RE = /\.(mp3|mp2|mpga|m4a|aac|ogg|oga|opus|wav|flac|weba|m3u8|pls|m3u)$/i;

// Short-lived resolve caches. TS3AudioBot resolves a freshly selected track
// twice (GetResource then GetResourceById) within a second or two.
const urlCache = ttlCache(30 * 1000, 400);
const idCache = ttlCache(30 * 1000, 400);
const spotifyCache = ttlCache(8 * 60 * 1000, 200);

function canonicalUrl(raw) {
  const url = String(raw || '').trim();
  return normalizeUrl(url);
}

function buildResolved(base) {
  const url = normalizeUrl(base.url || base.playUri || '');
  const out = {
    id: encodeUrlId(url),
    title: String(base.title || 'Track').trim() || 'Track',
    artist: String(base.artist || '').trim(),
    url,
    playUri: base.playUri,
    duration: Math.max(0, Math.round(Number(base.duration) || 0)),
    source: base.source || 'direct',
    art: base.art || '',
    live: !!base.live,
    radioSlug: base.radioSlug || '',
  };
  if (base.via) out.via = base.via;
  return out;
}

function rememberTrack(result) {
  try {
    store.cacheTrack({
      title: result.title,
      artist: result.artist,
      art: result.art,
      duration: result.duration,
      url: result.url,
      source: result.source,
      radioSlug: result.radioSlug || '',
    });
  } catch (_) { /* cache must never break playback */ }
}

// ---------------------------------------------------------------------------
//  Direct streams
// ---------------------------------------------------------------------------

function titleFromUrl(url) {
  try {
    const u = new URL(url);
    const seg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    const cleaned = seg.replace(AUDIO_EXT_RE, '').replace(/[_+]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned && cleaned.length > 1 && !/^(radio|stream|live|listen|index)$/i.test(cleaned)) return cleaned;
    return u.hostname.replace(/^www\./, '');
  } catch (_) {
    return 'پخش زنده';
  }
}

function directResult(url) {
  return buildResolved({
    url,
    playUri: url,
    title: titleFromUrl(url),
    artist: '',
    duration: 0,
    source: 'direct',
    live: true,
  });
}

function looksLikeDirectAudio(url) {
  try {
    return AUDIO_EXT_RE.test(new URL(url).pathname);
  } catch (_) {
    return false;
  }
}

async function probeContentType(url, method, extraHeaders) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, {
      method,
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: '*/*',
        ...(extraHeaders || {}),
      },
    });
    const ct = String(res.headers.get('content-type') || '').toLowerCase();
    try { if (res.body) await res.body.cancel(); } catch (_) { /* ignore */ }
    return { status: res.status, contentType: ct };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function isAudioContentType(ct) {
  if (!ct) return false;
  return /^audio\//.test(ct)
    || /^application\/(ogg|x-ogg|mpegurl|vnd\.apple\.mpegurl|x-mpegurl)/.test(ct)
    || /mpegurl/.test(ct);
}

async function probeAudio(url) {
  let probe = await probeContentType(url, 'HEAD');
  if (probe && isAudioContentType(probe.contentType)) return true;
  probe = await probeContentType(url, 'GET', { Range: 'bytes=0-2047' });
  return !!(probe && isAudioContentType(probe.contentType));
}

// ---------------------------------------------------------------------------
//  Radio
// ---------------------------------------------------------------------------

function radioResult(station) {
  const res = buildResolved({
    url: station.stream,
    playUri: station.stream,
    title: station.name || 'رادیو',
    artist: station.label || 'پخش زنده',
    art: station.art || '',
    duration: 0,
    source: 'radio',
    live: true,
    radioSlug: station.slug,
  });
  return res;
}

// ---------------------------------------------------------------------------
//  Spotify (metadata) -> SoundCloud (audio) -> YouTube (fallback)
// ---------------------------------------------------------------------------

// Races a promise against a timer; used to keep the Spotify -> SoundCloud ->
// YouTube chain inside the bridge timeout even when one provider hangs.
function withTimeout(promise, ms, message) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(userError(message)), ms);
    if (timer.unref) timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function resolveSpotifyTrack(track) {
  const spotifyUrl = normalizeUrl(track.url);
  return spotifyCache.wrap('sp:' + spotifyUrl, async () => {
    const meta = {
      title: track.title || 'Track',
      artist: track.artist || '',
      art: track.art || '',
      duration: Math.round(Number(track.duration) || 0),
      url: spotifyUrl,
      source: 'spotify',
    };
    // Cache meta immediately so the panel can show the cover while resolving.
    try { store.cacheTrack(meta); } catch (_) { /* ignore */ }

    const query = `${meta.title} ${meta.artist}`.trim();

    // 1) SoundCloud primary (bounded to 55s so a slow search cannot starve YouTube)
    try {
      const r = await withTimeout((async () => {
        const match = await soundcloud.findBestSoundCloudMatch(meta.title, meta.artist);
        if (!match || !match.url) return null;
        return soundcloud.resolveSoundCloud(match.url);
      })(), 55000, 'جستجوی ساندکلاد برای این آهنگ طول کشید.');
      if (r && r.playUri) {
        const out = buildResolved({
          url: spotifyUrl,
          playUri: r.playUri,
          title: meta.title || r.title,
          artist: meta.artist || r.artist,
          art: meta.art || r.art,
          duration: meta.duration || r.duration,
          source: 'spotify',
          via: 'soundcloud',
        });
        // Make the panel show the original (nicer) cover.
        out.art = meta.art || r.art || '';
        return out;
      }
    } catch (_) { /* try YouTube */ }

    // 2) YouTube fallback (bounded to 50s)
    try {
      const r = await withTimeout(youtube.resolveFirstSearchResult(query), 50000, 'جستجوی یوتیوب برای این آهنگ طول کشید.');
      if (r && r.playUri) {
        const out = buildResolved({
          url: spotifyUrl,
          playUri: r.playUri,
          title: meta.title || r.title,
          artist: meta.artist || r.artist,
          art: meta.art || r.art,
          duration: meta.duration || r.duration,
          source: 'spotify',
          via: 'youtube',
          live: false,
        });
        return out;
      }
    } catch (_) { /* fall through */ }

    throw userError(`نسخه قابل پخش برای «${meta.title}» در ساندکلاد یا یوتیوب پیدا نشد.`);
  });
}

// ---------------------------------------------------------------------------
//  Generic yt-dlp (bandcamp, twitch, vimeo, ...)
// ---------------------------------------------------------------------------

async function resolveGenericWithYtDlp(url) {
  let info = await ytdlpJson(['--no-playlist', '-f', 'bestaudio/best', url], { timeoutMs: 50000 });
  if (info && !info.url && Array.isArray(info.entries) && info.entries.length) {
    const first = info.entries[0];
    if (first && first.url && isHttpUrl(first.url)) info = first;
  }
  if (!info || !info.url) throw userError('لینک پخش برای این آدرس پیدا نشد.');
  const live = info.is_live === true || info.live_status === 'is_live';
  return buildResolved({
    url: info.webpage_url || url,
    playUri: info.url,
    title: String(info.title || 'Track'),
    artist: String(info.uploader || info.channel || info.creator || info.artist || ''),
    art: pickThumbnail(info),
    duration: live ? 0 : Math.round(Number(info.duration) || 0),
    source: 'direct',
    live,
  });
}

// ---------------------------------------------------------------------------
//  URL resolution
// ---------------------------------------------------------------------------

async function resolveUrlInner(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) throw userError('لینک خالی است.');
  if (!isHttpUrl(url) && !spotify.isSpotifyUrl(url)) {
    throw userError('این آدرس یک لینک معتبر نیست.');
  }

  // --- Spotify ---
  if (spotify.isSpotifyUrl(url)) {
    const track = await spotify.getSpotifyTrackByUrl(url);
    return resolveSpotifyTrack(track);
  }

  // --- radiox stations (also matches custom radios whose URL is a radiox stream) ---
  const radioStation = radiox.findStationByStream(url);
  if (radioStation) {
    radiox.refresh();
    const payload = radiox.resolveBySlug(radioStation.slug) || radioStation;
    return radioResult(payload);
  }

  // --- SoundCloud ---
  if (soundcloud.isTrackUrl(url)) {
    // SoundCloud sets / playlists: take the first track.
    if (/\/sets\//i.test(url)) {
      const pl = await expandPlaylist(url);
      if (!pl.items.length) throw userError('این پلی‌لیست ساندکلاد خالی است.');
      return resolveUrlInner(decodeUrlId(pl.items[0].id) || pl.items[0].url);
    }
    const r = await soundcloud.resolveSoundCloud(url);
    return buildResolved(r);
  }

  // --- YouTube ---
  if (youtube.isYouTubeUrl(url)) {
    if (youtube.isPlaylistUrl(url) && !/[?&]v=/.test(url)) {
      const pl = await youtube.expandYouTubePlaylist(url, 1);
      if (!pl.items.length) throw userError('این پلی‌لیست یوتیوب خالی است.');
      return resolveUrlInner(pl.items[0].url);
    }
    let target = url;
    if (/[?&]v=/.test(url)) {
      try {
        const u = new URL(url);
        const v = u.searchParams.get('v');
        if (v) target = `https://www.youtube.com/watch?v=${v}`;
      } catch (_) { /* keep original */ }
    }
    const r = await youtube.resolveYouTube(target);
    return buildResolved(r);
  }

  // --- Direct audio / radio stream by extension ---
  if (looksLikeDirectAudio(url)) {
    return directResult(url);
  }

  // --- Generic extraction (any other site yt-dlp knows) ---
  let genericErr = null;
  try {
    return await resolveGenericWithYtDlp(url);
  } catch (err) {
    genericErr = err;
  }

  // --- Last resort: audio content-type probe (extension-less radio streams) ---
  try {
    if (await probeAudio(url)) return directResult(url);
  } catch (_) { /* ignore */ }

  throw userError((genericErr && genericErr.userMessage) || 'این لینک قابل پخش نیست. لینک ساندکلاد، یوتیوب، اسپاتیفای، رادیو یا فایل صوتی مستقیم بفرست.');
}

async function resolveUrlCached(rawUrl) {
  const key = canonicalUrl(rawUrl);
  if (!key) throw userError('لینک خالی است.');
  if (ttlCacheHas(urlCache, key)) return urlCache.get(key);
  return urlCache.wrap(key, async () => {
    const result = await resolveUrlInner(rawUrl);
    rememberTrack(result);
    // Also cache under the canonical track URL so a later GetResourceById()
    // for the returned id is served from memory instead of resolving twice.
    const outKey = canonicalUrl(result.url);
    if (outKey && outKey !== key) urlCache.set(outKey, result);
    return result;
  });
}

function ttlCacheHas(cache, key) {
  // ttlCache.get() returns undefined for missing/expired entries.
  return cache.get(key) !== undefined;
}

// ---------------------------------------------------------------------------
//  Resource id resolution (used by the plugin's GetResourceById)
// ---------------------------------------------------------------------------

async function resolveRadioById(slug) {
  radiox.refresh();
  const st = radiox.resolveBySlug(slug);
  if (!st || !st.stream) throw userError('رادیوی مورد نظر پیدا نشد.');
  return radioResult(st);
}

async function resolveById(rawId) {
  const id = String(rawId || '').trim();
  if (!id) throw userError('شناسه آهنگ نامعتبر است.');

  return idCache.wrap(id, async () => {
    if (id.startsWith('radio:')) {
      const result = await resolveRadioById(id.slice(6));
      rememberTrack(result);
      return result;
    }
    if (id.startsWith('u:')) {
      const url = decodeUrlId(id);
      if (!url) throw userError('شناسه آهنگ نامعتبر است.');
      return resolveUrlCached(url);
    }
    if (isHttpUrl(id) || spotify.isSpotifyUrl(id)) {
      return resolveUrlCached(id);
    }
    // Bare radio slug fallback
    const st = radiox.resolveBySlug(id);
    if (st) {
      const result = radioResult(st);
      rememberTrack(result);
      return result;
    }
    throw userError('شناسه آهنگ نامعتبر است.');
  }, 30000);
}

async function resolveUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) throw userError('لینک خالی است.');
  return resolveById(encodeUrlId(url)).catch(async (err) => {
    // Non-URL spotify URIs etc.
    if (spotify.isSpotifyUrl(url)) return resolveUrlCached(url);
    throw err;
  });
}

// ---------------------------------------------------------------------------
//  Playlists (Spotify album/playlist, YouTube, SoundCloud sets, generic)
// ---------------------------------------------------------------------------

function mapFlatEntry(e, source) {
  if (!e) return null;
  let pageUrl = '';
  if (typeof e.webpage_url === 'string' && isHttpUrl(e.webpage_url)) pageUrl = e.webpage_url;
  else if (typeof e.url === 'string' && isHttpUrl(e.url)) pageUrl = e.url;
  if (!pageUrl) return null;
  const vid = e.id ? String(e.id) : '';
  // Prefer clean watch URLs for YouTube entries.
  if (source === 'youtube' && vid) pageUrl = `https://www.youtube.com/watch?v=${vid}`;
  let duration = Math.round(Number(e.duration) || 0);
  if (e.live_status === 'is_live' || e.is_live) duration = 0;
  let art = pickThumbnail(e);
  if (!art && source === 'youtube' && vid) art = `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
  return {
    source,
    id: encodeUrlId(pageUrl),
    title: String(e.title || 'Track'),
    artist: String(e.uploader || e.channel || e.creator || e.artist || ''),
    art,
    duration,
    url: pageUrl,
  };
}

function guessEntrySource(e, fallback) {
  const u = String((e && (e.webpage_url || e.url)) || e.ie_key || '');
  if (/soundcloud/i.test(u)) return 'soundcloud';
  if (/youtu/i.test(u)) return 'youtube';
  return fallback || 'direct';
}

async function expandPlaylist(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) throw userError('لینک پلی‌لیست خالی است.');
  const settings = store.get().settings;

  // --- Spotify playlists / albums ---
  if (spotify.isSpotifyUrl(url)) {
    const parsed = spotify.parseSpotifyUrl(url);
    if (!parsed) throw userError('لینک اسپاتیفای معتبر نیست.');
    if (parsed.type === 'artist') throw userError('لینک هنرمند اسپاتیفای پشتیبانی نمی‌شود؛ لینک آهنگ، آلبوم یا پلی‌لیست بفرست.');
    const limit = parsed.type === 'track' ? 1 : clampInt(settings.spotifyPlaylistLimit, 1, 300, 100);
    const meta = await spotify.getSpotifyMeta(url);
    const tracks = meta.tracks.slice(0, limit);
    const items = tracks.map((t) => {
      const item = {
        source: 'spotify',
        id: encodeUrlId(t.url),
        title: t.title,
        artist: t.artist,
        art: t.art || meta.art || '',
        duration: t.duration || 0,
        url: t.url,
      };
      // Cache cover/title right away for the queue view.
      try {
        store.cacheTrack({ title: item.title, artist: item.artist, art: item.art, duration: item.duration, url: item.url, source: 'spotify' });
      } catch (_) { /* ignore */ }
      return item;
    });
    if (!items.length) throw userError('این پلی‌لیست اسپاتیفای خالی است یا آهنگ قابل پخشی ندارد.');
    return { title: meta.title || 'Spotify Playlist', items };
  }

  // --- YouTube playlists ---
  if (youtube.isPlaylistUrl(url)) {
    const limit = clampInt(settings.playlistLimit, 1, 300, 100);
    const pl = await youtube.expandYouTubePlaylist(url, limit);
    if (!pl.items.length) throw userError('این پلی‌لیست یوتیوب خالی است.');
    return { title: pl.title || 'YouTube Playlist', items: pl.items.slice(0, limit) };
  }

  // --- SoundCloud sets / any other playlist yt-dlp understands ---
  const limit = clampInt(settings.playlistLimit, 1, 300, 100);
  let data;
  try {
    data = await ytdlpJson(['--flat-playlist', '--playlist-end', String(limit), url], { timeoutMs: 65000 });
  } catch (err) {
    throw userError(err.userMessage || 'خواندن پلی‌لیست ممکن نشد.');
  }
  if (!data) throw userError('پلی‌لیست خالی بود.');
  const entries = Array.isArray(data.entries) ? data.entries : [data];
  const items = [];
  for (const e of entries) {
    if (!e) continue;
    const src = guessEntrySource(e, 'soundcloud');
    const item = mapFlatEntry(e, src);
    if (!item) continue;
    items.push(item);
    if (items.length >= limit) break;
  }
  if (!items.length) throw userError('در این پلی‌لیست آهنگ قابل پخشی پیدا نشد.');
  return { title: String(data.title || 'Playlist'), items };
}

module.exports = {
  resolveUrl,
  resolveUrlCached,
  resolveById,
  resolveRadioById,
  expandPlaylist,
  resolveSpotifyTrack,
  looksLikeDirectAudio,
  AUDIO_EXT_RE,
};

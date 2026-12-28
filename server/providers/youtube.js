'use strict';

// YouTube provider (search, single track resolution, playlist expansion)
// powered by yt-dlp. Resolution is lazy: playlists keep watch URLs and each
// track is turned into a direct stream URL only when it is about to play.

const { ytdlpJson, ytdlpError } = require('./ytdlp');
const { encodeUrlId, pickThumbnail, userError, clampInt } = require('../util');

function isYouTubeUrl(url) {
  try {
    const u = new URL(url);
    return /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|youtube\.googleusercontent\.com)$/i.test(u.hostname);
  } catch (_) {
    return false;
  }
}

function watchUrlFromId(id) {
  return id ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` : '';
}

function thumbFromId(id) {
  return id ? `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` : '';
}

function mapEntry(e) {
  if (!e) return null;
  const vid = e.id ? String(e.id) : '';
  let url = '';
  if (typeof e.webpage_url === 'string' && /^https?:\/\//i.test(e.webpage_url)) url = e.webpage_url;
  else if (typeof e.url === 'string' && /^https?:\/\//i.test(e.url)) url = e.url;
  else if (vid) url = watchUrlFromId(vid);
  if (!url) return null;
  const title = String(e.title || 'Track');
  const duration = Math.round(Number(e.duration) || 0);
  const live = e.live_status === 'is_live' || e.live_status === 'is_upcoming' || !!(e.is_live);
  const art = pickThumbnail(e) || thumbFromId(vid);
  const plays = Number(e.view_count) || 0;
  return {
    source: 'youtube',
    id: encodeUrlId(url),
    title,
    artist: String(e.channel || e.uploader || e.creator || ''),
    art,
    duration: live ? 0 : duration,
    url,
    plays,
    likes: Number(e.like_count) || 0,
    popularity: plays,
    live,
    videoId: vid,
  };
}

async function searchYouTube(query, limit = 12, sort = 'relevance') {
  const q = String(query || '').trim();
  if (!q) return [];
  const n = clampInt(limit, 1, 30, 12);
  let target;
  const args = ['--flat-playlist'];
  if (sort === 'newest') {
    target = `ytsearchdate${n}:${q}`;
  } else if (sort === 'popular') {
    target = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=CAMSAhAB`;
    args.push('--playlist-end', String(n));
  } else {
    target = `ytsearch${n}:${q}`;
  }
  let data;
  try {
    data = await ytdlpJson([...args, target], { timeoutMs: 40000 });
  } catch (err) {
    throw userError(err.userMessage || 'جستجوی یوتیوب ممکن نشد.');
  }
  const entries = Array.isArray(data && data.entries) ? data.entries : [];
  const seen = new Set();
  const out = [];
  for (const e of entries) {
    const item = mapEntry(e);
    if (!item || seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
    if (out.length >= n) break;
  }
  return out;
}

async function resolveYouTube(url) {
  let info;
  try {
    info = await ytdlpJson(['--no-playlist', '-f', 'bestaudio[ext=m4a]/bestaudio/best', url], { timeoutMs: 55000 });
  } catch (err) {
    throw userError(err.userMessage || 'پخش این لینک یوتیوب ممکن نشد.');
  }
  if (info && (!info.url || info._type === 'playlist') && Array.isArray(info.entries) && info.entries.length) {
    info = info.entries[0];
  }
  if (!info || !info.url) throw ytdlpError('لینک پخش یوتیوب دریافت نشد.');
  const vid = info.id ? String(info.id) : '';
  const live = info.is_live === true || info.live_status === 'is_live';
  return {
    playUri: info.url,
    url: info.webpage_url || url,
    title: String(info.title || 'YouTube'),
    artist: String(info.uploader || info.channel || info.creator || info.artist || ''),
    art: pickThumbnail(info) || thumbFromId(vid),
    duration: live ? 0 : (Math.round(Number(info.duration) || 0) || 0),
    source: 'youtube',
    live,
  };
}

function isPlaylistUrl(url) {
  try {
    const u = new URL(url);
    if (!isYouTubeUrl(url)) return false;
    if (/\/playlist\/?$/i.test(u.pathname) || /\/playlist$/i.test(u.pathname)) return true;
    if (/^\/watch\/?$/i.test(u.pathname) && u.searchParams.get('list')) return true;
    return false;
  } catch (_) {
    return false;
  }
}

async function expandYouTubePlaylist(url, limit = 100) {
  const n = clampInt(limit, 1, 300, 100);
  let data;
  try {
    data = await ytdlpJson(['--flat-playlist', '--playlist-end', String(n), url], { timeoutMs: 60000 });
  } catch (err) {
    throw userError(err.userMessage || 'خواندن پلی‌لیست یوتیوب ممکن نشد.');
  }
  if (!data) throw userError('پلی‌لیست یوتیوب خالی بود.');
  const entries = Array.isArray(data.entries) ? data.entries : [data];
  const items = [];
  for (const e of entries) {
    if (!e) continue;
    const vid = e.id ? String(e.id) : '';
    let watch = '';
    if (typeof e.url === 'string' && /^https?:\/\//i.test(e.url) && /[?&]v=/.test(e.url)) watch = e.url;
    else if (vid) watch = watchUrlFromId(vid);
    if (!watch) continue;
    items.push({
      source: 'youtube',
      id: encodeUrlId(watch),
      title: String(e.title || 'Track'),
      artist: String(e.channel || e.uploader || e.creator || ''),
      art: thumbFromId(vid) || pickThumbnail(e),
      duration: Math.round(Number(e.duration) || 0),
      url: watch,
    });
    if (items.length >= n) break;
  }
  return {
    title: String(data.title || 'YouTube Playlist'),
    items,
  };
}

// Resolves the first YouTube search result for a query in a single yt-dlp run
// (used as the playback fallback for Spotify tracks).
async function resolveFirstSearchResult(query) {
  const q = String(query || '').trim();
  if (!q) return null;
  let info;
  try {
    info = await ytdlpJson(['--no-playlist', '-f', 'bestaudio[ext=m4a]/bestaudio/best', `ytsearch1:${q}`], { timeoutMs: 55000 });
  } catch (_) {
    return null;
  }
  if (info && Array.isArray(info.entries) && info.entries.length) info = info.entries[0];
  if (!info || !info.url) return null;
  const vid = info.id ? String(info.id) : '';
  const live = info.is_live === true || info.live_status === 'is_live';
  return {
    playUri: info.url,
    url: info.webpage_url || (vid ? watchUrlFromId(vid) : ''),
    title: String(info.title || 'YouTube'),
    artist: String(info.uploader || info.channel || info.creator || ''),
    art: pickThumbnail(info) || thumbFromId(vid),
    duration: live ? 0 : (Math.round(Number(info.duration) || 0) || 0),
    source: 'youtube',
    live,
  };
}

module.exports = {
  isYouTubeUrl,
  isPlaylistUrl,
  searchYouTube,
  resolveYouTube,
  resolveFirstSearchResult,
  expandYouTubePlaylist,
};

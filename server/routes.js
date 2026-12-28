'use strict';

// All HTTP routes of the NOVA panel:
//   * public auth endpoints (/api/health, /api/auth/*)
//   * internal bridge for the C# plugins (/internal/ts3/*, token protected)
//   * authenticated panel API (/api/*)
//
// The internal bridge and the panel API share one Express router; the order
// of registrations below matters because the auth middleware is attached with
// router.use('/api', ...) after the public routes.

const express = require('express');
const crypto = require('crypto');
const config = require('./config');
const store = require('./store');
const logbus = require('./logbus');
const auth = require('./auth');
const ws = require('./ws');
const ts3api = require('./bot/ts3api');
const { supervisor } = require('./bot/manager');
const status = require('./bot/status');
const resolver = require('./resolver');
const radiox = require('./providers/radiox');
const soundcloud = require('./providers/soundcloud');
const youtube = require('./providers/youtube');
const spotify = require('./providers/spotify');
const {
  userError,
  isHttpUrl,
  encodeUrlId,
  clampInt,
  formatError,
  ttlCache,
} = require('./util');

const log = logbus.makeLogger('panel');
const router = express.Router();
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function httpError(statusCode, message) {
  const err = new Error(message);
  err.status = statusCode;
  err.userMessage = message;
  return err;
}

function setupDone() {
  return !!store.get().stateless.setupDone;
}

function clientIp(req) {
  return String(req.ip || (req.socket && req.socket.remoteAddress) || 'unknown');
}

// ---------------------------------------------------------------------------
//  Public auth endpoints
// ---------------------------------------------------------------------------

router.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    app: 'NOVA',
    version: config.APP_VERSION,
    uptime: Math.round(process.uptime()),
    ts: Date.now(),
  });
});

router.post('/api/auth/login', (req, res) => {
  const ip = clientIp(req);
  const throttle = auth.checkThrottle(ip);
  if (throttle.blocked) {
    const mins = Math.max(1, Math.ceil((throttle.retryAfter || 1) / 60));
    return res.status(429).json({
      error: `تلاش‌های ناموفق زیاد بود. ${mins} دقیقه دیگر دوباره تلاش کن.`,
      retryAfter: throttle.retryAfter,
    });
  }
  const password = req.body && typeof req.body.password === 'string' ? req.body.password : '';
  if (!password) return res.status(400).json({ error: 'رمز عبور پنل را وارد کن.' });
  if (password.length > 256) return res.status(400).json({ error: 'رمز عبور طولانی است.' });

  if (!auth.verifyPassword(password)) {
    auth.recordFailure(ip);
    log.warn(`failed panel login from ${ip}`);
    return res.status(401).json({ error: 'رمز عبور اشتباه است.' });
  }
  auth.recordSuccess(ip);
  auth.setSessionCookie(req, res);
  log.info(`panel login from ${ip}`);
  return res.json({ ok: true, setupDone: setupDone() });
});

router.post('/api/auth/logout', (req, res) => {
  auth.clearSessionCookie(req, res);
  res.json({ ok: true });
});

router.get('/api/auth/me', (req, res) => {
  const authed = auth.isAuthed(req);
  res.json({
    authed,
    setupDone: authed ? setupDone() : false,
    envPanelPassword: auth.isEnvLocked(),
    version: config.APP_VERSION,
    brand: config.BRAND_NAME,
  });
});

// ---------------------------------------------------------------------------
//  Internal bridge used by NovaResolver.dll / NovaCommands.dll
// ---------------------------------------------------------------------------

const internal = express.Router();

internal.use((req, res, next) => {
  const token = String(req.headers['x-nova-token'] || '');
  const expected = config.INTERNAL_TOKEN;
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  const ok = a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
  if (!ok) return res.status(401).json({ error: 'unauthorized' });
  return next();
});

function internalHandler(fn) {
  return (req, res) => {
    Promise.resolve()
      .then(() => fn(req, res))
      .catch((err) => {
        const msg = formatError(err) || 'خطای داخلی NOVA';
        const st = Number(err && err.status);
        const code = st >= 400 && st < 500 ? st : (err && err.userMessage ? 422 : 500);
        if (code >= 500) log.error('internal bridge error: ' + (err && err.stack ? err.stack : msg));
        res.status(code).json({ error: msg });
      });
  };
}

internal.post('/resolve', internalHandler(async (req, res) => {
  const id = String((req.body && req.body.id) || '').trim();
  if (!id) throw httpError(400, 'شناسه آهنگ مشخص نیست.');
  const data = await resolver.resolveById(id);
  res.json(data);
}));

internal.post('/playlist', internalHandler(async (req, res) => {
  const url = String((req.body && req.body.url) || '').trim();
  if (!url) throw httpError(400, 'لینک پلی‌لیست مشخص نیست.');
  const data = await resolver.expandPlaylist(url);
  res.json(data);
}));

const bridgeSearchCache = ttlCache(60 * 1000, 120);
internal.post('/search', internalHandler(async (req, res) => {
  const q = String((req.body && req.body.q) || '').trim().slice(0, 140);
  const limit = clampInt(req.body && req.body.limit, 1, 10, 1);
  if (!q) throw httpError(400, 'عبارت جستجو مشخص نیست.');
  const results = await bridgeSearchCache.wrap(`${limit}|${q.toLowerCase()}`, () => soundcloud.searchSoundCloud(q, limit, 'relevance'));
  res.json({ results: Array.isArray(results) ? results : [] });
}));

internal.get('/radio', internalHandler(async (req, res) => {
  radiox.refresh();
  const stations = radiox.listStationViews().map((st) => ({ slug: st.slug, name: st.name, label: st.label }));
  res.json({ stations });
}));

internal.post('/radio', internalHandler(async (req, res) => {
  const name = String((req.body && req.body.name) || '').trim();
  if (!name) throw httpError(400, 'نام رادیو مشخص نیست.');
  const station = radiox.resolveByName(name);
  if (!station || !station.stream) {
    throw httpError(404, `رادیوی «${name}» پیدا نشد. لیست رادیوها: !radio`);
  }
  res.json({
    slug: station.slug,
    name: station.name,
    label: station.label || '',
    title: station.title || station.name,
    stream: station.stream,
    art: station.art || '',
  });
}));

internal.post('/come', internalHandler(async (req, res) => {
  const uid = String((req.body && req.body.uid) || '').trim();
  const settings = store.get().settings;
  const mode = settings.comeMode || 'admin';
  if (mode === 'off') {
    return res.json({ allow: false, reason: 'استفاده از دستور !come توسط مدیر غیرفعال شده است.' });
  }
  if (mode === 'everyone') return res.json({ allow: true });
  // admin mode (default)
  if (uid && uid === String(settings.adminUid || '').trim()) return res.json({ allow: true });
  return res.json({ allow: false, reason: 'دستور !come فقط برای مدیر ربات فعال است.' });
}));

// Queue hand-off: the panel stores the item list under a short random token and
// asks the bot to run "novaplay <token>" / "novaqueue <token>"; the plugin then
// fetches this endpoint.
const TOKEN_TTL_MS = 3 * 60 * 1000;
const queueTokens = new Map();

function pruneTokens() {
  const now = Date.now();
  for (const [key, value] of queueTokens) {
    if (now - value.at > TOKEN_TTL_MS) queueTokens.delete(key);
  }
  while (queueTokens.size > 200) {
    const first = queueTokens.keys().next().value;
    if (first === undefined) break;
    queueTokens.delete(first);
  }
}

function putToken(items) {
  pruneTokens();
  const token = crypto.randomBytes(12).toString('hex');
  queueTokens.set(token, { items, at: Date.now() });
  return token;
}

internal.get('/queue/:token', internalHandler(async (req, res) => {
  const token = String(req.params.token || '');
  const entry = queueTokens.get(token);
  if (!entry || Date.now() - entry.at > TOKEN_TTL_MS) {
    if (entry) queueTokens.delete(token);
    throw httpError(404, 'درخواست پخش منقضی شده است؛ دوباره تلاش کن.');
  }
  res.json({ items: entry.items });
}));

router.use('/internal/ts3', internal);

// ---------------------------------------------------------------------------
//  Everything below requires an authenticated admin session
// ---------------------------------------------------------------------------

router.use('/api', auth.requireAuth);

// --------------------------- settings --------------------------------------

function parseTsAddress(addressRaw, portRaw) {
  let host = String(addressRaw == null ? '' : addressRaw).trim();
  let port = 0;
  const pRaw = String(portRaw == null ? '' : portRaw).trim();
  if (/^\d{1,5}$/.test(pRaw)) port = parseInt(pRaw, 10);
  if (!host) return { host: '', port: port || 9987 };

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(host)) {
    try {
      const u = new URL(host);
      host = u.hostname || '';
      if (!port && u.port) port = parseInt(u.port, 10) || 0;
    } catch (_) { /* keep raw */ }
  }
  host = host.trim().replace(/^\/+|\/+$/g, '');
  if (host.startsWith('[')) {
    const m = /^\[([^\]]+)\](?::(\d{1,5}))?$/.exec(host);
    if (m) {
      host = m[1];
      if (!port && m[2]) port = parseInt(m[2], 10) || 0;
    }
  } else {
    const idx = host.lastIndexOf(':');
    if (idx > 0 && host.indexOf(':') === idx) {
      const maybe = host.slice(idx + 1);
      if (/^\d{1,5}$/.test(maybe)) {
        if (!port) port = parseInt(maybe, 10) || 0;
        host = host.slice(0, idx);
      }
    }
  }
  host = host.replace(/^\[|\]$/g, '').trim();
  if (!port) port = 9987;
  return { host, port };
}

function validateHostPort(host, port) {
  if (!host) throw httpError(400, 'آدرس سرور TeamSpeak را وارد کن.');
  if (host.length > 120 || !/^[A-Za-z0-9._:\-]+$/.test(host)) {
    throw httpError(400, 'آدرس سرور TeamSpeak معتبر نیست. نمونه: 1.2.3.4 یا ts.example.com');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw httpError(400, 'پورت سرور TeamSpeak باید عددی بین ۱ تا ۶۵۵۳۵ باشد.');
  }
}

function cleanAdminUid(value) {
  const uid = String(value == null ? '' : value).trim();
  if (!uid) throw httpError(400, 'UID ادمین را وارد کن.');
  if (uid.length < 4 || uid.length > 128 || /\s/.test(uid)) {
    throw httpError(400, 'UID ادمین معتبر نیست. مقدار UID را از TeamSpeak کپی کن (معمولاً با = تمام می‌شود).');
  }
  return uid;
}

function envFlags() {
  const env = process.env;
  return {
    TS_SERVER_ADDRESS: !!(env.TS_SERVER_ADDRESS || env.TS_SERVER_HOST),
    TS_SERVER_PORT: !!env.TS_SERVER_PORT,
    TS_SERVER_PASSWORD: !!env.TS_SERVER_PASSWORD,
    TS_ADMIN_UID: !!env.TS_ADMIN_UID,
    TS_BOT_NAME: !!env.TS_BOT_NAME,
    TS_DEFAULT_CHANNEL: !!env.TS_DEFAULT_CHANNEL,
    TS_CHANNEL_PASSWORD: !!env.TS_CHANNEL_PASSWORD,
    COME_MODE: !!env.COME_MODE,
    SPOTIFY_CLIENT_ID: !!env.SPOTIFY_CLIENT_ID,
    SPOTIFY_CLIENT_SECRET: !!env.SPOTIFY_CLIENT_SECRET,
    SPOTIFY_PLAYLIST_LIMIT: !!env.SPOTIFY_PLAYLIST_LIMIT,
    PANEL_PASSWORD: !!env.PANEL_PASSWORD,
    SESSION_SECRET: !!env.SESSION_SECRET,
  };
}

function sanitizeSettings(s) {
  return {
    tsHost: s.tsHost,
    tsPort: s.tsPort,
    adminUid: s.adminUid,
    botName: s.botName,
    defaultChannel: s.defaultChannel,
    comeMode: s.comeMode,
    volumeDefault: s.volumeDefault,
    spotifyClientId: s.spotifyClientId,
    spotifyPlaylistLimit: s.spotifyPlaylistLimit,
    playlistLimit: s.playlistLimit,
    searchLimit: s.searchLimit,
    hasServerPassword: !!s.serverPassword,
    hasChannelPassword: !!s.channelPassword,
    hasSpotifyClientSecret: !!s.spotifyClientSecret,
    panel: {
      envLocked: auth.isEnvLocked(),
      passwordSource: auth.getPasswordSource(),
    },
    envVars: envFlags(),
    version: config.APP_VERSION,
  };
}

async function applySetup(body) {
  const b = body && typeof body === 'object' ? body : {};
  const addressRaw = b.tsAddress !== undefined ? b.tsAddress : b.tsHost;
  if (addressRaw === undefined) throw httpError(400, 'آدرس سرور TeamSpeak را وارد کن.');
  const { host, port } = parseTsAddress(addressRaw, b.tsPort);
  validateHostPort(host, port);
  const adminUid = cleanAdminUid(b.adminUid);

  const botName = String(b.botName == null ? '' : b.botName).trim() || 'Nova';
  if (botName.length > 60) throw httpError(400, 'نام ربات نباید بیشتر از ۶۰ کاراکتر باشد.');
  const defaultChannel = String(b.defaultChannel == null ? '' : b.defaultChannel).trim();
  if (defaultChannel.length > 128) throw httpError(400, 'نام کانال پیش‌فرض طولانی است.');
  const serverPassword = String(b.serverPassword == null ? '' : b.serverPassword);
  if (serverPassword.length > 100) throw httpError(400, 'رمز سرور طولانی است.');
  const channelPassword = String(b.channelPassword == null ? '' : b.channelPassword);
  if (channelPassword.length > 100) throw httpError(400, 'رمز کانال طولانی است.');
  const comeMode = ['everyone', 'admin', 'off'].includes(b.comeMode) ? b.comeMode : 'admin';

  const newPanelPassword = typeof b.panelPassword === 'string' ? b.panelPassword : '';
  if (newPanelPassword) {
    if (auth.isEnvLocked()) throw httpError(400, 'رمز پنل از طریق متغیر محیطی PANEL_PASSWORD تعیین شده و از اینجا قابل تغییر نیست.');
    if (newPanelPassword.length < 6) throw httpError(400, 'رمز پنل باید حداقل ۶ کاراکتر باشد.');
    if (newPanelPassword.length > 128) throw httpError(400, 'رمز پنل طولانی است.');
  }

  const s = store.get().settings;
  s.tsHost = host;
  s.tsPort = port;
  s.serverPassword = serverPassword;
  s.adminUid = adminUid;
  s.botName = botName;
  s.defaultChannel = defaultChannel;
  s.channelPassword = channelPassword;
  s.comeMode = comeMode;

  if (newPanelPassword) {
    const r = auth.setPassword(newPanelPassword);
    if (!r.ok) throw httpError(400, r.error || 'تغییر رمز پنل ممکن نشد.');
  }
  const data = store.get();
  data.stateless.setupDone = true;
  if (!data.stats || typeof data.stats !== 'object') data.stats = { tracksPlayed: 0, listenSeconds: 0, bySource: {} };
  store.saveNow();
  log.info('setup completed; generated bot config and (re)starting the bot');
  await supervisor.applySettings();
}

router.post('/api/setup', asyncHandler(async (req, res) => {
  if (setupDone()) throw httpError(400, 'راه‌اندازی قبلاً انجام شده است. برای تغییر تنظیمات از صفحه تنظیمات استفاده کن.');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const changesPanelPassword = typeof body.panelPassword === 'string' && body.panelPassword.length > 0;
  await applySetup(body);
  if (changesPanelPassword) {
    // The session token embeds a tag of the panel password; re-issue the
    // cookie so the browser that just finished the wizard stays logged in.
    auth.setSessionCookie(req, res);
  }
  res.json({ ok: true, setupDone: true, restarting: true });
}));

router.get('/api/settings', (req, res) => {
  res.json({ ok: true, settings: sanitizeSettings(store.get().settings) });
});

router.put('/api/settings', asyncHandler(async (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const s = store.get().settings;
  const next = { ...s };

  // TeamSpeak connection
  if (b.tsAddress !== undefined || b.tsHost !== undefined || b.tsPort !== undefined) {
    const addressRaw = b.tsAddress !== undefined ? b.tsAddress : (b.tsHost !== undefined ? b.tsHost : s.tsHost);
    const portRaw = b.tsPort !== undefined ? b.tsPort : s.tsPort;
    const { host, port } = parseTsAddress(addressRaw, portRaw);
    validateHostPort(host, port);
    next.tsHost = host;
    next.tsPort = port;
  }
  if (b.adminUid !== undefined) next.adminUid = cleanAdminUid(b.adminUid);
  if (b.botName !== undefined) {
    const name = String(b.botName == null ? '' : b.botName).trim();
    if (!name) throw httpError(400, 'نام ربات را وارد کن.');
    if (name.length > 60) throw httpError(400, 'نام ربات نباید بیشتر از ۶۰ کاراکتر باشد.');
    next.botName = name;
  }
  if (b.defaultChannel !== undefined) {
    const ch = String(b.defaultChannel == null ? '' : b.defaultChannel).trim();
    if (ch.length > 128) throw httpError(400, 'نام کانال پیش‌فرض طولانی است.');
    next.defaultChannel = ch;
  }
  if (b.serverPassword !== undefined && b.serverPassword !== null) {
    const pw = String(b.serverPassword);
    if (pw.length > 100) throw httpError(400, 'رمز سرور طولانی است.');
    next.serverPassword = pw;
  }
  if (b.channelPassword !== undefined && b.channelPassword !== null) {
    const pw = String(b.channelPassword);
    if (pw.length > 100) throw httpError(400, 'رمز کانال طولانی است.');
    next.channelPassword = pw;
  }
  if (b.comeMode !== undefined) {
    if (!['everyone', 'admin', 'off'].includes(b.comeMode)) throw httpError(400, 'حالت دستور !come معتبر نیست.');
    next.comeMode = b.comeMode;
  }
  if (b.volumeDefault !== undefined) {
    const v = Math.round(Number(b.volumeDefault));
    if (!Number.isFinite(v) || v < 0 || v > 100) throw httpError(400, 'صدای پیش‌فرض باید بین ۰ تا ۱۰۰ باشد.');
    next.volumeDefault = v;
  }
  if (b.spotifyClientId !== undefined) {
    const v = String(b.spotifyClientId == null ? '' : b.spotifyClientId).trim();
    if (v.length > 200) throw httpError(400, 'Spotify Client ID طولانی است.');
    next.spotifyClientId = v;
  }
  if (b.spotifyClientSecret !== undefined && b.spotifyClientSecret !== null) {
    const v = String(b.spotifyClientSecret).trim();
    if (v.length > 200) throw httpError(400, 'Spotify Client Secret طولانی است.');
    next.spotifyClientSecret = v;
  }
  for (const [field, min, max, label] of [
    ['spotifyPlaylistLimit', 1, 300, 'سقف آهنگ‌های پلی‌لیست اسپاتیفای'],
    ['playlistLimit', 1, 300, 'سقف آهنگ‌های پلی‌لیست'],
    ['searchLimit', 3, 24, 'تعداد نتایج جستجو'],
  ]) {
    if (b[field] === undefined) continue;
    const v = Math.round(Number(b[field]));
    if (!Number.isFinite(v) || v < min || v > max) {
      throw httpError(400, `${label} باید عددی بین ${min} تا ${max} باشد.`);
    }
    next[field] = v;
  }

  let newPanelPassword = '';
  if (typeof b.newPanelPassword === 'string' && b.newPanelPassword !== '') {
    if (auth.isEnvLocked()) throw httpError(400, 'رمز پنل از طریق متغیر محیطی PANEL_PASSWORD تعیین شده و از اینجا قابل تغییر نیست.');
    if (b.newPanelPassword.length < 6) throw httpError(400, 'رمز جدید پنل باید حداقل ۶ کاراکتر باشد.');
    if (b.newPanelPassword.length > 128) throw httpError(400, 'رمز جدید پنل طولانی است.');
    newPanelPassword = b.newPanelPassword;
  }

  // Everything validated: commit.
  Object.assign(s, next);
  if (newPanelPassword) {
    const r = auth.setPassword(newPanelPassword);
    if (!r.ok) throw httpError(400, r.error || 'تغییر رمز پنل ممکن نشد.');
    // The session token embeds a tag of the panel password; re-issue the
    // cookie so the current browser stays logged in after the change.
    auth.setSessionCookie(req, res);
  }
  store.saveNow();
  log.info('settings updated from panel; regenerating bot config and restarting bot');
  await supervisor.applySettings();
  res.json({ ok: true, restarting: true, settings: sanitizeSettings(s) });
}));

// --------------------------- bot lifecycle --------------------------------

router.post('/api/bot/restart', asyncHandler(async (req, res) => {
  await supervisor.reconnect();
  res.json({ ok: true });
}));

router.post('/api/bot/disconnect', asyncHandler(async (req, res) => {
  if (!supervisor.isConfigured()) throw httpError(400, 'ربات هنوز پیکربندی نشده است.');
  await supervisor.disconnect();
  res.json({ ok: true });
}));

// --------------------------- status & controls -----------------------------

router.get('/api/status', asyncHandler(async (req, res) => {
  res.json(await status.getStatus());
}));

async function activeBotId() {
  let list;
  try {
    list = await ts3api.botList(4500);
  } catch (err) {
    throw friendlyBotError(err);
  }
  const snap = supervisor.state || {};
  let entry = null;
  if (snap.botId !== null && snap.botId !== undefined) entry = list.find((b) => b && b.Id === snap.botId) || null;
  if (!entry) entry = list.find((b) => b && b.Status === 2) || list.find((b) => b && b.Status === 1) || null;
  if (!entry || typeof entry.Id !== 'number') {
    throw httpError(409, 'ربات در حال حاضر به سرور TeamSpeak متصل نیست. وضعیت اتصال را در صفحه «ربات» بررسی کن.');
  }
  return entry.Id;
}

function friendlyBotError(err) {
  if (!err || err.name !== 'BotApiError') return err;
  const raw = String(err.message || '');
  let msg = raw;
  if (err.code === 'Timeout' || /زمان/i.test(raw)) {
    msg = 'ربات دیر پاسخ داد؛ چند لحظه بعد وضعیت را بررسی کن.';
  } else if (err.code === 'ECONNREFUSED' || /ارتباط با TS3AudioBot برقرار نشد|بیش از حد طول کشید/.test(raw)) {
    msg = 'ارتباط با ربات برقرار نشد؛ چند لحظه بعد دوباره تلاش کن.';
  } else if (/does not exist|not exist/i.test(raw)) {
    msg = 'ربات در حال حاضر متصل نیست یا هنوز آماده نشده است.';
  } else if (/not currently playing|currently_not_playing/i.test(raw)) {
    msg = 'در حال حاضر آهنگی در حال پخش نیست.';
  } else if (/out_of_range|out of range/i.test(raw)) {
    msg = 'زمان یا ایندکس انتخاب‌شده خارج از محدوده است.';
  } else if (/missing|rights|permission|not allowed|denied/i.test(raw)) {
    msg = 'ربات اجازه انجام این کار را ندارد.';
  }
  return httpError(400, msg);
}

async function botCommand(segments, timeoutMs = 12000) {
  const id = await activeBotId();
  try {
    return await ts3api.botUse(id, segments, { timeoutMs });
  } catch (err) {
    throw friendlyBotError(err);
  }
}

router.post('/api/control/:action', asyncHandler(async (req, res) => {
  const action = String(req.params.action || '');
  const value = req.body ? req.body.value : undefined;
  let segments;
  switch (action) {
    case 'pause': segments = ['pause']; break;
    case 'resume': segments = ['play']; break;
    case 'stop': segments = ['stop']; break;
    case 'next': segments = ['next']; break;
    case 'previous': segments = ['previous']; break;
    case 'seek': {
      const sec = Math.round(Number(value));
      if (!Number.isFinite(sec) || sec < 0 || sec > 24 * 3600) throw httpError(400, 'زمان جابه‌جایی معتبر نیست.');
      segments = ['seek', String(sec)];
      break;
    }
    case 'volume': {
      const vol = Math.round(Number(value));
      if (!Number.isFinite(vol) || vol < 0 || vol > 100) throw httpError(400, 'میزان صدا باید بین ۰ تا ۱۰۰ باشد.');
      segments = ['volume', String(vol)];
      break;
    }
    case 'repeat': {
      const mode = String(value || '');
      if (!['off', 'one', 'all'].includes(mode)) throw httpError(400, 'حالت تکرار معتبر نیست.');
      segments = ['repeat', mode];
      break;
    }
    case 'random': {
      const on = value === true || value === 'true' || value === 1 || value === 'on' || value === '1';
      segments = ['random', on ? 'on' : 'off'];
      break;
    }
    default:
      throw httpError(404, 'دستور کنترل ناشناخته است.');
  }
  const result = await botCommand(segments, 12000);
  res.json({ ok: true, action, result: result === undefined ? null : result });
  ws.pushStatus();
}));

// --------------------------- playing panel items ---------------------------

function radioQueueItem(slug, fallback) {
  radiox.refresh();
  const st = radiox.resolveBySlug(slug) || fallback || null;
  if (!st || !st.stream) throw httpError(404, 'رادیوی مورد نظر پیدا نشد.');
  return {
    id: 'radio:' + st.slug,
    title: st.title || st.name || 'رادیو',
    artist: st.label || '',
    url: st.stream,
    art: st.art || '',
    source: 'radio',
    duration: 0,
  };
}

// Converts a panel item ({url,title,artist,art,duration,source} or a radio
// station reference) into the queue item consumed by the NOVA commands plugin.
function toQueueItem(item) {
  if (!item || typeof item !== 'object') throw httpError(400, 'آیتم نامعتبر است.');
  const slug = String(item.radioSlug || (item.source === 'radio' ? item.slug || '' : '') || '').trim();
  if (slug) return radioQueueItem(slug, item);

  const url = String(item.url || '').trim();
  if (!url) throw httpError(400, 'لینک آیتم مشخص نیست.');
  if (!isHttpUrl(url)) throw httpError(400, 'لینک آیتم معتبر نیست.');
  if (item.source === 'radio') {
    const st = radiox.findStationByStream(url);
    if (st) return radioQueueItem(st.slug, st);
  }

  const cached = store.getTrackMeta(url) || {};
  const title = String(item.title || cached.title || 'Track').trim().slice(0, 200) || 'Track';
  const artist = String(item.artist || cached.artist || '').trim().slice(0, 200);
  const art = String(item.art || cached.art || '').trim();
  const source = String(item.source || cached.source || '').trim();
  let duration = Math.round(Number(item.duration || cached.duration || 0));
  if (!Number.isFinite(duration) || duration < 0) duration = 0;

  // Remember title/cover so the queue view and the panel can show it at once.
  try {
    store.cacheTrack({ title, artist, art, duration, url, source });
  } catch (_) { /* cache must never block playback */ }

  return { id: encodeUrlId(url), title, artist, url, art, source, duration };
}

function normalizeStoredItem(item) {
  const q = toQueueItem(item);
  const out = {
    title: q.title,
    artist: q.artist,
    url: q.url,
    art: q.art || '',
    duration: q.duration || 0,
    source: q.source || '',
  };
  if (q.source === 'radio' && typeof q.id === 'string' && q.id.startsWith('radio:')) {
    out.radioSlug = q.id.slice(6);
  }
  return out;
}

async function sendQueueToBot(command, items) {
  const queueItems = items.map(toQueueItem);
  if (!queueItems.length) throw httpError(400, 'چیزی برای پخش انتخاب نشده است.');
  const token = putToken(queueItems);
  await botCommand([command, token], 135000);
}

router.post('/api/play/track', asyncHandler(async (req, res) => {
  const item = req.body && req.body.item;
  await sendQueueToBot('novaplay', [item]);
  res.json({ ok: true });
  ws.pushStatus();
}));

router.post('/api/queue/add', asyncHandler(async (req, res) => {
  const body = req.body || {};
  let items = [];
  if (Array.isArray(body.items)) items = body.items;
  else if (body.item) items = [body.item];
  if (!items.length) throw httpError(400, 'آیتمی برای افزودن به صف مشخص نشده است.');
  if (items.length > 200) throw httpError(400, 'حداکثر ۲۰۰ آهنگ در هر بار می‌توانی به صف اضافه کنی.');
  await sendQueueToBot('novaqueue', items);
  res.json({ ok: true, added: items.length });
  ws.pushStatus();
}));

// --------------------------- search ----------------------------------------

const webSearchCache = ttlCache(60 * 1000, 160);

router.get('/api/search', asyncHandler(async (req, res) => {
  const source = String(req.query.source || 'soundcloud').toLowerCase();
  const q = String(req.query.q || '').trim().slice(0, 120);
  const sort = ['relevance', 'newest', 'popular'].includes(String(req.query.sort)) ? String(req.query.sort) : 'relevance';
  const defaultLimit = clampInt(store.get().settings.searchLimit, 3, 24, 12);
  const limit = clampInt(req.query.limit, 1, 24, defaultLimit);
  if (!q) throw httpError(400, 'عبارت جستجو را وارد کن.');
  if (!['soundcloud', 'youtube', 'spotify'].includes(source)) throw httpError(400, 'منبع جستجو معتبر نیست.');

  const key = `${source}|${sort}|${limit}|${q.toLowerCase()}`;
  const out = await webSearchCache.wrap(key, async () => {
    if (source === 'soundcloud') {
      const results = await soundcloud.searchSoundCloud(q, limit, sort);
      return { results, needsCredentials: false };
    }
    if (source === 'youtube') {
      const results = await youtube.searchYouTube(q, limit, sort);
      return { results, needsCredentials: false };
    }
    const sp = await spotify.searchSpotify(q, limit, sort);
    return { results: sp.results || [], needsCredentials: !!sp.needsCredentials, error: sp.error || '' };
  });
  res.json({ source, query: q, sort, limit, ...out });
}));

// --------------------------- radio -----------------------------------------

function radioErrorStatus(err) {
  return /پیش‌فرض/.test(String(err || '')) ? 403 : 400;
}

router.get('/api/radio', asyncHandler(async (req, res) => {
  radiox.refresh();
  res.json({ stations: radiox.listStationViews() });
}));

router.post('/api/radio', asyncHandler(async (req, res) => {
  const b = req.body || {};
  const r = radiox.addCustom({ name: b.name, label: b.label, stream: b.stream });
  if (!r.ok) throw httpError(400, r.error || 'افزودن رادیو ممکن نشد.');
  res.status(201).json({ ok: true, station: r.station });
}));

router.put('/api/radio/:slug', asyncHandler(async (req, res) => {
  const b = req.body || {};
  const r = radiox.updateCustom(String(req.params.slug || ''), { name: b.name, label: b.label, stream: b.stream });
  if (!r.ok) throw httpError(/پیش‌فرض/.test(String(r.error || '')) ? 403 : 404, r.error || 'ویرایش رادیو ممکن نشد.');
  res.json({ ok: true, station: r.station });
}));

router.delete('/api/radio/:slug', asyncHandler(async (req, res) => {
  const r = radiox.removeCustom(String(req.params.slug || ''));
  if (!r.ok) throw httpError(radioErrorStatus(r.error), r.error || 'حذف رادیو ممکن نشد.');
  res.json({ ok: true });
}));

router.post('/api/radio/play', asyncHandler(async (req, res) => {
  const slug = String((req.body && req.body.slug) || '').trim();
  if (!slug) throw httpError(400, 'رادیوی مورد نظر مشخص نیست.');
  await sendQueueToBot('novaplay', [{ source: 'radio', slug }]);
  res.json({ ok: true });
  ws.pushStatus();
}));

// --------------------------- playlists -------------------------------------

const MAX_PLAYLISTS = 100;
const MAX_PLAYLIST_ITEMS = 500;

function playlists() {
  const s = store.get();
  if (!Array.isArray(s.playlists)) s.playlists = [];
  return s.playlists;
}

function findPlaylist(id) {
  const pid = String(id || '');
  const pl = playlists().find((p) => p && p.id === pid);
  if (!pl) throw httpError(404, 'پلی‌لیست پیدا نشد.');
  if (!Array.isArray(pl.items)) pl.items = [];
  return pl;
}

function playlistSummary(p) {
  const items = Array.isArray(p.items) ? p.items : [];
  let duration = 0;
  for (const it of items) duration += Number(it && it.duration) || 0;
  return {
    id: p.id,
    name: p.name || 'پلی‌لیست',
    description: p.description || '',
    art: p.art || (items[0] && items[0].art) || '',
    count: items.length,
    duration: Math.round(duration),
    createdAt: p.createdAt || 0,
    updatedAt: p.updatedAt || 0,
  };
}

function cleanPlaylistName(value) {
  const name = String(value == null ? '' : value).trim().slice(0, 80);
  if (!name) throw httpError(400, 'نام پلی‌لیست را وارد کن.');
  return name;
}

function newPlaylistId() {
  return crypto.randomBytes(6).toString('hex');
}

router.get('/api/playlists', asyncHandler(async (req, res) => {
  const items = playlists()
    .map(playlistSummary)
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  res.json({ playlists: items });
}));

router.post('/api/playlists/import', asyncHandler(async (req, res) => {
  const b = req.body || {};
  const url = String(b.url || '').trim();
  if (!url) throw httpError(400, 'لینک پلی‌لیست (اسپاتیفای، یوتیوب یا ساندکلاد) را وارد کن.');
  const list = playlists();
  if (list.length >= MAX_PLAYLISTS) throw httpError(400, `حداکثر ${MAX_PLAYLISTS} پلی‌لیست می‌توانی داشته باشی.`);

  const expanded = await resolver.expandPlaylist(url);
  const items = [];
  const seen = new Set();
  for (const raw of expanded.items || []) {
    try {
      const it = normalizeStoredItem(raw);
      const key = it.radioSlug ? `radio:${it.radioSlug}` : it.url;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(it);
      if (items.length >= MAX_PLAYLIST_ITEMS) break;
    } catch (_) { /* skip invalid items */ }
  }
  if (!items.length) throw httpError(400, 'در این پلی‌لیست آهنگ قابل ذخیره‌ای پیدا نشد.');

  let name = String(b.name == null ? '' : b.name).trim().slice(0, 80);
  if (!name) name = String(expanded.title || 'پلی‌لیست واردشده').trim().slice(0, 80) || 'پلی‌لیست واردشده';
  const now = Date.now();
  const pl = {
    id: newPlaylistId(),
    name,
    description: `واردشده از ${url}`.slice(0, 300),
    items,
    createdAt: now,
    updatedAt: now,
  };
  list.push(pl);
  store.saveNow();
  res.status(201).json({ ok: true, playlist: playlistSummary(pl), playlistId: pl.id, imported: items.length, total: Array.isArray(expanded.items) ? expanded.items.length : items.length });
}));

router.post('/api/playlists', asyncHandler(async (req, res) => {
  const b = req.body || {};
  const list = playlists();
  if (list.length >= MAX_PLAYLISTS) throw httpError(400, `حداکثر ${MAX_PLAYLISTS} پلی‌لیست می‌توانی داشته باشی.`);
  const now = Date.now();
  const pl = {
    id: newPlaylistId(),
    name: cleanPlaylistName(b.name),
    description: String(b.description == null ? '' : b.description).trim().slice(0, 300),
    items: [],
    createdAt: now,
    updatedAt: now,
  };
  list.push(pl);
  store.saveNow();
  res.status(201).json({ ok: true, playlist: playlistSummary(pl) });
}));

router.get('/api/playlists/:id', asyncHandler(async (req, res) => {
  const pl = findPlaylist(req.params.id);
  res.json({ playlist: { ...playlistSummary(pl), items: pl.items } });
}));

router.put('/api/playlists/:id', asyncHandler(async (req, res) => {
  const pl = findPlaylist(req.params.id);
  const b = req.body || {};
  if (b.name !== undefined) pl.name = cleanPlaylistName(b.name);
  if (b.description !== undefined) pl.description = String(b.description == null ? '' : b.description).trim().slice(0, 300);
  pl.updatedAt = Date.now();
  store.saveNow();
  res.json({ ok: true, playlist: playlistSummary(pl) });
}));

router.delete('/api/playlists/:id', asyncHandler(async (req, res) => {
  const s = store.get();
  const id = String(req.params.id || '');
  const before = playlists().length;
  s.playlists = playlists().filter((p) => p && p.id !== id);
  if (s.playlists.length === before) throw httpError(404, 'پلی‌لیست پیدا نشد.');
  store.saveNow();
  res.json({ ok: true });
}));

router.post('/api/playlists/:id/items', asyncHandler(async (req, res) => {
  const pl = findPlaylist(req.params.id);
  const b = req.body || {};
  const incoming = Array.isArray(b.items) ? b.items : (b.item ? [b.item] : []);
  if (!incoming.length) throw httpError(400, 'آهنگی برای افزودن مشخص نشده است.');
  if (incoming.length > 200) throw httpError(400, 'حداکثر ۲۰۰ آهنگ در هر بار می‌توانی اضافه کنی.');

  let added = 0;
  let skipped = 0;
  for (const raw of incoming) {
    const it = normalizeStoredItem(raw);
    const key = it.radioSlug ? `radio:${it.radioSlug}` : it.url;
    const exists = pl.items.some((x) => {
      if (!x) return false;
      const k = x.radioSlug ? `radio:${x.radioSlug}` : x.url;
      return k === key;
    });
    if (exists) { skipped++; continue; }
    if (pl.items.length >= MAX_PLAYLIST_ITEMS) throw httpError(400, `حجم هر پلی‌لیست حداکثر ${MAX_PLAYLIST_ITEMS} آهنگ است.`);
    pl.items.push(it);
    added++;
    if (it.art && !pl.art) pl.art = it.art;
  }
  if (!added) throw httpError(409, 'این آهنگ از قبل در پلی‌لیست وجود دارد.');
  pl.updatedAt = Date.now();
  store.saveNow();
  res.json({ ok: true, added, skipped, count: pl.items.length, playlist: playlistSummary(pl) });
}));

router.delete('/api/playlists/:id/items/:index', asyncHandler(async (req, res) => {
  const pl = findPlaylist(req.params.id);
  const idx = parseInt(req.params.index, 10);
  if (!Number.isInteger(idx) || idx < 0 || idx >= pl.items.length) throw httpError(400, 'آیتم مورد نظر در پلی‌لیست پیدا نشد.');
  pl.items.splice(idx, 1);
  pl.updatedAt = Date.now();
  store.saveNow();
  res.json({ ok: true, count: pl.items.length, playlist: playlistSummary(pl) });
}));

router.post('/api/playlists/:id/play', asyncHandler(async (req, res) => {
  const pl = findPlaylist(req.params.id);
  if (!pl.items.length) throw httpError(400, 'این پلی‌لیست خالی است.');
  await sendQueueToBot('novaplay', pl.items.slice(0, MAX_PLAYLIST_ITEMS));
  res.json({ ok: true, playing: pl.items.length });
  ws.pushStatus();
}));

router.post('/api/playlists/:id/queue', asyncHandler(async (req, res) => {
  const pl = findPlaylist(req.params.id);
  if (!pl.items.length) throw httpError(400, 'این پلی‌لیست خالی است.');
  await sendQueueToBot('novaqueue', pl.items.slice(0, MAX_PLAYLIST_ITEMS));
  res.json({ ok: true, queued: pl.items.length });
  ws.pushStatus();
}));

// --------------------------- library: likes / history / stats ---------------

function sanitizeLikeItem(item) {
  if (!item || typeof item !== 'object') throw httpError(400, 'آیتم نامعتبر است.');
  const url = String(item.url || '').trim();
  const title = String(item.title || '').trim().slice(0, 200);
  const artist = String(item.artist || '').trim().slice(0, 200);
  if (!title && !url) throw httpError(400, 'اطلاعات آهنگ ناقص است.');
  return {
    id: crypto.randomBytes(6).toString('hex'),
    title: title || 'Track',
    artist,
    art: String(item.art || '').trim(),
    url,
    source: String(item.source || '').trim(),
    duration: Math.max(0, Math.round(Number(item.duration) || 0)),
    at: Date.now(),
  };
}

router.get('/api/library/likes', (req, res) => {
  res.json({ items: store.get().likes || [] });
});

router.post('/api/library/likes/toggle', asyncHandler(async (req, res) => {
  const s = store.get();
  const raw = req.body && (req.body.item || req.body);
  const candidate = sanitizeLikeItem(raw);
  const idx = (s.likes || []).findIndex((x) => store.sameTrack(x, candidate));
  if (idx >= 0) {
    const [removed] = s.likes.splice(idx, 1);
    store.saveNow();
    return res.json({ ok: true, liked: false, removed: removed.id || '' });
  }
  s.likes.unshift(candidate);
  if (s.likes.length > 500) s.likes.length = 500;
  store.saveNow();
  res.json({ ok: true, liked: true, item: candidate });
}));

router.delete('/api/library/likes/:id', asyncHandler(async (req, res) => {
  const s = store.get();
  const id = String(req.params.id || '');
  const before = s.likes.length;
  s.likes = s.likes.filter((x) => x && x.id !== id);
  if (s.likes.length === before) throw httpError(404, 'این آهنگ در لیست علاقه‌مندی‌ها نیست.');
  store.saveNow();
  res.json({ ok: true });
}));

router.get('/api/library/history', (req, res) => {
  res.json({ items: store.get().history || [] });
});

router.delete('/api/library/history', (req, res) => {
  store.get().history = [];
  store.saveNow();
  res.json({ ok: true });
});

router.get('/api/library/stats', (req, res) => {
  const s = store.get();
  const st = s.stats || {};
  res.json({
    stats: {
      tracksPlayed: st.tracksPlayed || 0,
      listenSeconds: Math.round(st.listenSeconds || 0),
      bySource: st.bySource || {},
      firstStartedAt: st.firstStartedAt || null,
    },
    counts: {
      likes: (s.likes || []).length,
      history: (s.history || []).length,
      playlists: (s.playlists || []).length,
      radios: (s.radios || []).length,
    },
  });
});

// --------------------------- logs ------------------------------------------

router.get('/api/logs', (req, res) => {
  const limit = clampInt(req.query.limit, 10, 600, 200);
  res.json({ lines: logbus.tail(limit) });
});

// --------------------------- image proxy -----------------------------------

const IMG_MAX_BYTES = 5 * 1024 * 1024;
const IMG_CACHE_MAX = 160;
const imgCache = new Map();
const imgInflight = new Map();

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const p = h.split('.').map(Number);
    if (p.some((n) => n > 255)) return true;
    if (p[0] === 0 || p[0] === 10 || p[0] === 127) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
    return false;
  }
  if (h.includes(':')) return true; // no IPv6 literals needed for cover art
  return false;
}

function imageReferer(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (h.endsWith('scdn.co') || h.endsWith('spotifycdn.com')) return 'https://open.spotify.com/';
  if (h.endsWith('sndcdn.com')) return 'https://soundcloud.com/';
  if (h.endsWith('ytimg.com') || h.endsWith('ggpht.com') || h.endsWith('googleusercontent.com') || h.endsWith('youtube.com')) return 'https://www.youtube.com/';
  if (h === 'radiox.pro' || h.endsWith('.radiox.pro')) return 'https://radiox.pro/';
  if (h.endsWith('fbsbx.com')) return 'https://www.facebook.com/';
  return '';
}

async function fetchImage(url) {
  const u = new URL(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.6',
    };
    const ref = imageReferer(u.hostname);
    if (ref) headers.Referer = ref;
    const res = await fetch(url, { redirect: 'follow', signal: controller.signal, headers });
    if (!res.ok) throw new Error('http ' + res.status);
    // Re-check the final host after redirects (avoid redirect-to-localhost SSRF).
    try {
      const finalUrl = new URL(res.url || url);
      if (!/^https?:$/.test(finalUrl.protocol) || isPrivateHost(finalUrl.hostname)) throw new Error('forbidden host');
    } catch (e) {
      if (e && e.message === 'forbidden host') throw e;
    }
    const type = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/') || type.includes('svg')) throw new Error('not an image');
    const len = Number(res.headers.get('content-length') || 0);
    if (len && len > IMG_MAX_BYTES) throw new Error('image too large');
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > IMG_MAX_BYTES) throw new Error('image size invalid');
    return { type, buf };
  } finally {
    clearTimeout(timer);
  }
}

router.get('/api/img', asyncHandler(async (req, res) => {
  const raw = String(req.query.u || '').trim();
  if (!raw || raw.length > 2048) throw httpError(400, 'آدرس تصویر معتبر نیست.');
  let parsed;
  try { parsed = new URL(raw); } catch (_) { throw httpError(400, 'آدرس تصویر معتبر نیست.'); }
  if (!/^https?:$/.test(parsed.protocol) || isPrivateHost(parsed.hostname)) throw httpError(400, 'آدرس تصویر مجاز نیست.');
  const key = parsed.toString();
  const now = Date.now();
  let hit = imgCache.get(key);
  if (hit && now - hit.at > 6 * 60 * 60 * 1000) {
    imgCache.delete(key);
    hit = null;
  }
  if (!hit) {
    let pending = imgInflight.get(key);
    if (!pending) {
      pending = fetchImage(key).then((img) => {
        imgCache.delete(key);
        imgCache.set(key, { ...img, at: Date.now() });
        while (imgCache.size > IMG_CACHE_MAX) {
          const oldest = imgCache.keys().next().value;
          if (oldest === undefined) break;
          imgCache.delete(oldest);
        }
        return img;
      }).finally(() => {
        imgInflight.delete(key);
      });
      imgInflight.set(key, pending);
    }
    try {
      hit = await pending;
    } catch (_) {
      throw httpError(404, 'تصویر در دسترس نیست.');
    }
  }
  res.setHeader('Content-Type', hit.type);
  res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
  res.setHeader('Content-Length', String(hit.buf.length));
  res.end(hit.buf);
}));

module.exports = router;

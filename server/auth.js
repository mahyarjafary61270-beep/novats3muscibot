'use strict';

// Single-admin authentication for the NOVA panel.
//
// Password precedence:
//   1. PANEL_PASSWORD environment variable (recommended on Railway)
//   2. DATA_DIR/panel-password.txt (survives redeploys when /data is a volume)
//   3. a random password generated on first boot and printed to the logs
//
// Sessions are stateless HMAC-signed cookies (HttpOnly, SameSite=Lax, 30 days).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR, ensureDir } = require('./config');

const COOKIE_NAME = 'nova_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PASSWORD_FILE = path.join(DATA_DIR, 'panel-password.txt');
const SECRET_FILE = path.join(DATA_DIR, '.session-secret');
const PW_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

let panelPassword = '';
let passwordSource = 'generated';
let sessionSecret = '';
let pwTag = '';
let initialized = false;
let logger = null;

const failures = new Map(); // ip -> { count, first, until }

function log(level, msg) {
  if (logger) logger[level](msg);
  else console.log(`[auth] ${msg}`);
}

function randomFromAlphabet(length) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += PW_ALPHABET[bytes[i] % PW_ALPHABET.length];
  return out;
}

function computePwTag(password) {
  return crypto.createHash('sha256').update('nova:' + password).digest('hex').slice(0, 12);
}

function loadSecret() {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret) return envSecret;
  try {
    if (fs.existsSync(SECRET_FILE)) {
      const s = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (s.length >= 16) return s;
    }
  } catch (_) { /* ignore */ }
  const generated = crypto.randomBytes(48).toString('hex');
  try {
    ensureDir(DATA_DIR);
    fs.writeFileSync(SECRET_FILE, generated + '\n', { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    log('warn', 'could not persist session secret: ' + err.message);
  }
  return generated;
}

function init(loggerInstance) {
  if (loggerInstance) logger = loggerInstance;
  if (initialized) return;

  ensureDir(DATA_DIR);
  sessionSecret = loadSecret();

  const envPassword = (process.env.PANEL_PASSWORD || '').trim();
  if (envPassword) {
    panelPassword = envPassword;
    passwordSource = 'env';
  } else {
    let filePassword = '';
    try {
      if (fs.existsSync(PASSWORD_FILE)) filePassword = fs.readFileSync(PASSWORD_FILE, 'utf8').trim();
    } catch (_) { /* ignore */ }
    if (filePassword) {
      panelPassword = filePassword;
      passwordSource = 'file';
    } else {
      panelPassword = randomFromAlphabet(16);
      passwordSource = 'generated';
      try {
        fs.writeFileSync(PASSWORD_FILE, panelPassword + '\n', { encoding: 'utf8', mode: 0o600 });
      } catch (err) {
        log('warn', 'could not persist panel password: ' + err.message);
      }
      // The generated password is printed once so the owner can log in on first deploy.
      // (Use PANEL_PASSWORD on Railway to choose your own and avoid reading logs.)
      console.log('==============================================================');
      console.log('  NOVA panel password (generated): ' + panelPassword);
      console.log('  رمز ورود پنل NOVA: ' + panelPassword);
      console.log('  Set PANEL_PASSWORD in Railway variables to choose your own.');
      console.log('==============================================================');
      if (logger) logger.info('Generated panel password was printed to the deploy logs. Set PANEL_PASSWORD to customize it.');
    }
  }
  pwTag = computePwTag(panelPassword);
  initialized = true;
  log('info', `panel auth ready (password source: ${passwordSource})`);
}

function isEnvLocked() {
  return !!(process.env.PANEL_PASSWORD || '').trim();
}

function getPasswordSource() {
  return passwordSource;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ba.length !== bb.length) {
    // Still compare something of equal length to keep timing flat.
    crypto.timingSafeEqual(ba, ba);
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
}

function verifyPassword(input) {
  if (typeof input !== 'string') return false;
  return safeEqual(crypto.createHash('sha256').update(input).digest('hex'),
    crypto.createHash('sha256').update(panelPassword).digest('hex'));
}

function setPassword(newPassword) {
  if (isEnvLocked()) {
    return { ok: false, error: 'رمز ورود پنل از طریق متغیر محیطی PANEL_PASSWORD تعیین شده است؛ برای تغییر آن متغیر را در Railway ویرایش کنید.' };
  }
  const pw = String(newPassword || '');
  if (pw.length < 6) return { ok: false, error: 'رمز عبور باید حداقل ۶ کاراکتر باشد.' };
  if (pw.length > 128) return { ok: false, error: 'رمز عبور طولانی است.' };
  panelPassword = pw;
  pwTag = computePwTag(panelPassword);
  passwordSource = 'file';
  try {
    ensureDir(DATA_DIR);
    fs.writeFileSync(PASSWORD_FILE, panelPassword + '\n', { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    return { ok: false, error: 'ذخیره رمز عبور ممکن نشد: ' + err.message };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
//  Session cookie
// ---------------------------------------------------------------------------

function sign(payload) {
  return crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
}

function createSessionToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_TTL_MS, v: pwTag }), 'utf8').toString('base64url');
  return payload + '.' + sign(payload);
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return false;
  const idx = token.lastIndexOf('.');
  if (idx <= 0) return false;
  const payload = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = sign(payload);
  if (sig.length !== expected.length) return false;
  if (!safeEqual(sig, expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || typeof data.exp !== 'number' || data.exp < Date.now()) return false;
    if (data.v !== pwTag) return false;
    return true;
  } catch (_) {
    return false;
  }
}

function parseCookies(req) {
  const header = req.headers && req.headers.cookie;
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!key) continue;
    try { out[key] = decodeURIComponent(val); } catch (_) { out[key] = val; }
  }
  return out;
}

function isSecureRequest(req) {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return proto === 'https';
}

function sessionCookieHeader(req, token, maxAgeSeconds) {
  const parts = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

function setSessionCookie(req, res) {
  res.setHeader('Set-Cookie', sessionCookieHeader(req, createSessionToken(), Math.floor(SESSION_TTL_MS / 1000)));
}

function clearSessionCookie(req, res) {
  res.setHeader('Set-Cookie', sessionCookieHeader(req, '', 0));
}

function isAuthed(req) {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

function requireAuth(req, res, next) {
  if (isAuthed(req)) return next();
  res.status(401).json({ error: 'برای دسترسی به پنل ابتدا وارد شوید.', code: 'UNAUTHENTICATED' });
}

function wsIsAuthed(req) {
  return isAuthed(req);
}

// ---------------------------------------------------------------------------
//  Login throttling (per IP)
// ---------------------------------------------------------------------------

function checkThrottle(ip) {
  const key = ip || 'unknown';
  const rec = failures.get(key);
  if (!rec) return { blocked: false };
  const now = Date.now();
  if (rec.until && rec.until > now) {
    return { blocked: true, retryAfter: Math.ceil((rec.until - now) / 1000) };
  }
  if (now - rec.first > 10 * 60 * 1000) {
    failures.delete(key);
  }
  return { blocked: false };
}

function recordFailure(ip) {
  const key = ip || 'unknown';
  const now = Date.now();
  let rec = failures.get(key);
  if (!rec || now - rec.first > 10 * 60 * 1000) {
    rec = { count: 0, first: now, until: 0 };
  }
  rec.count++;
  if (rec.count >= 10) {
    rec.until = now + 5 * 60 * 1000;
    rec.count = 0;
    rec.first = now;
  }
  failures.set(key, rec);
  return rec;
}

function recordSuccess(ip) {
  failures.delete(ip || 'unknown');
}

module.exports = {
  init,
  isEnvLocked,
  getPasswordSource,
  verifyPassword,
  setPassword,
  createSessionToken,
  setSessionCookie,
  clearSessionCookie,
  isAuthed,
  requireAuth,
  wsIsAuthed,
  checkThrottle,
  recordFailure,
  recordSuccess,
  parseCookies,
};

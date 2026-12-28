'use strict';

// Central runtime configuration for the NOVA panel.
// Everything that must survive a redeploy lives in DATA_DIR (Railway volume: /data).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : (IS_PROD ? '/data' : path.join(ROOT, 'data'));

const BOT_DIR = path.join(DATA_DIR, 'ts3bot');

function resolveBotBin() {
  if (process.env.TS3BOT_BIN) return process.env.TS3BOT_BIN;
  const candidates = [
    '/opt/ts3audiobot/TS3AudioBot',
    path.join(ROOT, 'runtime', 'TS3AudioBot'),
  ];
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch (_) { /* ignore */ }
  }
  return candidates[0];
}

const BOT_BIN = resolveBotBin();
const PLUGINS_SRC = process.env.NOVA_PLUGINS_DIR || path.join(ROOT, 'bot-assets', 'plugins');
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = parseInt(process.env.PORT || '3000', 10);
const BOT_API_PORT = parseInt(process.env.TS3BOT_API_PORT || '58913', 10);
const BOT_API = `http://127.0.0.1:${BOT_API_PORT}/api`;
const INTERNAL_TOKEN = process.env.NOVA_INTERNAL_TOKEN || crypto.randomBytes(24).toString('hex');
const YTDLP_PATH = process.env.YTDLP_PATH || '/usr/local/bin/yt-dlp';
const APP_VERSION = '1.0.0';

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

module.exports = {
  ROOT,
  IS_PROD,
  DATA_DIR,
  BOT_DIR,
  BOT_BIN,
  PLUGINS_SRC,
  PUBLIC_DIR,
  PORT,
  BOT_API_PORT,
  BOT_API,
  INTERNAL_TOKEN,
  YTDLP_PATH,
  APP_VERSION,
  BRAND_NAME: 'NOVA',
  ensureDir,
};

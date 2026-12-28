'use strict';

// Minimal client for the local TS3AudioBot Web API (127.0.0.1:58913).
// The bot API is only bound to localhost and is never exposed publicly.

const { BOT_API_PORT } = require('../config');

class BotApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'BotApiError';
    this.status = status || 0;
    this.code = code || '';
    this.userMessage = message;
  }
}

function apiBase() {
  return `http://127.0.0.1:${BOT_API_PORT}/api`;
}

async function rawRequest(path, options = {}) {
  const { timeoutMs = 8000, method = 'GET' } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(apiBase() + path, {
      method,
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch (_) { data = null; }
    }
    return { ok: res.ok, status: res.status, data, text };
  } finally {
    clearTimeout(timer);
  }
}

function errorFrom(res) {
  const d = res && res.data;
  if (d && typeof d === 'object') {
    const msg = d.ErrorMessage || d.error || d.message;
    if (msg) return new BotApiError(String(msg), res.status, d.ErrorName || '');
  }
  if (res && res.status === 404) return new BotApiError('دستور یا ربات در TS3AudioBot پیدا نشد.', 404, 'NotFound');
  return new BotApiError('خطای TS3AudioBot (کد ' + (res ? res.status : '?') + ')', res ? res.status : 0, '');
}

// Calls a top-level API command, e.g. call('bot/list').
async function call(commandPath, options = {}) {
  let res;
  try {
    res = await rawRequest('/' + commandPath, options);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new BotApiError('پاسخ TS3AudioBot بیش از حد طول کشید.', 0, 'Timeout');
    }
    throw new BotApiError('ارتباط با TS3AudioBot برقرار نشد.', 0, 'ECONNREFUSED');
  }
  if (!res.ok) throw errorFrom(res);
  return res.data;
}

// Calls a command in the context of a bot:  bot use <id> (<cmd> <args...>)
function botUse(botId, commandSegments, options = {}) {
  const cmd = commandSegments.map((s) => encodeURIComponent(String(s))).join('/');
  const path = `bot/use/${encodeURIComponent(String(botId))}/(/${cmd}`;
  return call(path, options);
}

async function ping(timeoutMs = 4000) {
  const started = process.hrtime.bigint();
  await call('bot/list', { timeoutMs });
  const ns = process.hrtime.bigint() - started;
  return Math.max(0, Math.round(Number(ns) / 1e6));
}

async function botList(timeoutMs = 6000) {
  const data = await call('bot/list', { timeoutMs });
  return Array.isArray(data) ? data : [];
}

module.exports = {
  BotApiError,
  call,
  botUse,
  ping,
  botList,
  apiBase,
};

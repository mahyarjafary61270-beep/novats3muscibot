'use strict';

// Thin fetch helpers (Node 18+ global fetch) with timeouts and size limits.

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'HttpError';
    this.status = status || 0;
  }
}

async function request(url, options = {}) {
  const {
    method = 'GET',
    headers = {},
    body,
    timeoutMs = 15000,
    maxBytes = 4 * 1024 * 1024,
  } = options;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: { 'User-Agent': BROWSER_UA, Accept: '*/*', ...headers },
      body,
      redirect: 'follow',
      signal: controller.signal,
    });

    const chunks = [];
    let total = 0;
    if (res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch (_) { /* ignore */ }
          throw new HttpError('پاسخ سرور بیش از حد بزرگ بود.', res.status);
        }
        chunks.push(Buffer.from(value));
      }
    }
    const buffer = Buffer.concat(chunks);
    return { status: res.status, ok: res.ok, headers: res.headers, buffer };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err && err.name === 'AbortError') throw new HttpError('زمان ارتباط با سرور به پایان رسید.', 0);
    throw new HttpError((err && err.message) || 'خطای شبکه', 0);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, options = {}) {
  const res = await request(url, options);
  const text = res.buffer.toString('utf8');
  if (!res.ok) {
    throw new HttpError(`HTTP ${res.status}`, res.status);
  }
  return text;
}

async function fetchJson(url, options = {}) {
  const text = await fetchText(url, { ...options, headers: { Accept: 'application/json', ...(options.headers || {}) } });
  try {
    return JSON.parse(text);
  } catch (_) {
    throw new HttpError('پاسخ نامعتبر از سرور (JSON نبود).', 0);
  }
}

async function fetchBuffer(url, options = {}) {
  const res = await request(url, options);
  if (!res.ok) throw new HttpError(`HTTP ${res.status}`, res.status);
  return { buffer: res.buffer, contentType: (res.headers.get('content-type') || '').toLowerCase() };
}

module.exports = { BROWSER_UA, HttpError, request, fetchText, fetchJson, fetchBuffer };

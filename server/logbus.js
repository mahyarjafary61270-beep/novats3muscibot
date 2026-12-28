'use strict';

// Central log ring buffer + pub/sub used by the panel console and WebSocket.
// Every line written by the Node backend or the TS3AudioBot child process
// passes through here.

const MAX_LINES = 600;
const listeners = new Set();
const lines = [];
let seq = 0;

function push(level, source, message) {
  const text = String(message == null ? '' : message);
  const parts = text.split(/\r?\n/);
  for (const raw of parts) {
    const line = raw.replace(/\s+$/, '');
    if (!line) continue;
    const entry = { id: ++seq, t: Date.now(), level, source, msg: line.slice(0, 4000) };
    lines.push(entry);
    if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
    for (const fn of listeners) {
      try { fn(entry); } catch (_) { /* ignore listener errors */ }
    }
  }
}

function write(level, source, args) {
  const msg = args.map((a) => {
    if (a instanceof Error) return a.stack || a.message;
    if (typeof a === 'object' && a !== null) {
      try { return JSON.stringify(a); } catch (_) { return String(a); }
    }
    return String(a);
  }).join(' ');
  push(level, source, msg);
  const stamp = new Date().toISOString().slice(11, 19);
  const prefix = `[${stamp}] [${source}]`;
  if (level === 'error') console.error(prefix, msg);
  else if (level === 'warn') console.warn(prefix, msg);
  else if (process.env.NOVA_QUIET !== '1') console.log(prefix, msg);
}

function makeLogger(source) {
  return {
    debug: (...a) => { if (process.env.NOVA_DEBUG === '1') write('debug', source, a); },
    info: (...a) => write('info', source, a),
    warn: (...a) => write('warn', source, a),
    error: (...a) => write('error', source, a),
    line: (level, text) => push(level, source, text),
  };
}

function tail(limit = 200) {
  const n = Math.max(1, Math.min(MAX_LINES, parseInt(limit, 10) || 200));
  return lines.slice(-n);
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Reads a child process stream line by line and pushes each line to the bus.
function captureStream(stream, source) {
  if (!stream) return;
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      if (!line.trim()) continue;
      let level = 'info';
      if (/\|\s*(ERROR|FATAL)\s*\|/i.test(line) || /\b(error|fatal|exception)\b/i.test(line)) level = 'error';
      else if (/\|\s*(WARN|WARNING)\s*\|/i.test(line) || /\bwarn(ing)?\b/i.test(line)) level = 'warn';
      else if (/\|\s*DEBUG\s*\|/i.test(line)) level = 'debug';
      push(level, source, line);
    }
    if (buffer.length > 16000) {
      push('warn', source, buffer.slice(0, 16000));
      buffer = '';
    }
  });
  stream.on('end', () => {
    if (buffer.trim()) push('info', source, buffer.replace(/\r$/, ''));
    buffer = '';
  });
}

module.exports = { push, makeLogger, tail, subscribe, captureStream };

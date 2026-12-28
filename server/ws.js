'use strict';

// WebSocket hub for the NOVA panel.
//
//   * only authenticated browsers (valid session cookie) may connect,
//   * pushes the aggregated status every 2 seconds,
//   * streams log lines from the log bus in real time.

const { WebSocketServer } = require('ws');
const auth = require('./auth');
const logbus = require('./logbus');
const status = require('./bot/status');
const { supervisor } = require('./bot/manager');

let wss = null;
let statusTimer = null;
let pingTimer = null;
let unsubscribeLogs = null;
let started = false;

function send(socket, obj) {
  if (!socket || socket.readyState !== 1) return;
  try {
    socket.send(JSON.stringify(obj));
  } catch (_) { /* ignore broken sockets */ }
}

function broadcast(obj) {
  if (!wss) return;
  if (!Object.keys(obj).length) return;
  let payload;
  try {
    payload = JSON.stringify(obj);
  } catch (_) {
    return;
  }
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      try { client.send(payload); } catch (_) { /* ignore */ }
    }
  }
}

async function pushStatus() {
  if (!wss || wss.clients.size === 0) return;
  try {
    const snapshot = await status.getStatus();
    broadcast({ type: 'status', data: snapshot });
  } catch (_) { /* status errors are logged elsewhere */ }
}

function init(server) {
  if (started) return wss;
  started = true;

  wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

  wss.on('connection', (socket, req) => {
    if (!auth.wsIsAuthed(req)) {
      try { socket.close(4401, 'unauthorized'); } catch (_) { /* ignore */ }
      return;
    }
    socket.isAlive = true;
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('error', () => { /* ignore */ });
    socket.on('message', (data) => {
      // The panel only sends tiny JSON control messages (e.g. ping).
      if (data && data.length > 4096) return;
      let msg = null;
      try { msg = JSON.parse(String(data)); } catch (_) { return; }
      if (msg && msg.type === 'ping') send(socket, { type: 'pong', t: Date.now() });
    });

    send(socket, { type: 'hello', data: { ts: Date.now(), logs: logbus.tail(150) } });
    status.getStatus().then((snapshot) => send(socket, { type: 'status', data: snapshot })).catch(() => {});
  });

  unsubscribeLogs = logbus.subscribe((entry) => {
    broadcast({ type: 'log', data: entry });
  });

  // Status pushes every 2 seconds (only while at least one panel is open).
  statusTimer = setInterval(() => { pushStatus(); }, 2000);
  if (statusTimer.unref) statusTimer.unref();

  // Heartbeat: drop dead connections.
  pingTimer = setInterval(() => {
    if (!wss) return;
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        try { client.terminate(); } catch (_) { /* ignore */ }
        continue;
      }
      client.isAlive = false;
      try { client.ping(); } catch (_) { /* ignore */ }
    }
  }, 30000);
  if (pingTimer.unref) pingTimer.unref();

  // Whenever the supervisor changes phase, push a status immediately so the
  // panel reacts without waiting for the next tick.
  supervisor.onChange = () => { pushStatus(); };

  return wss;
}

function shutdown() {
  if (unsubscribeLogs) { unsubscribeLogs(); unsubscribeLogs = null; }
  if (statusTimer) { clearInterval(statusTimer); statusTimer = null; }
  if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  if (wss) {
    for (const client of wss.clients) {
      try { client.close(1001, 'server shutting down'); } catch (_) { /* ignore */ }
    }
    try { wss.close(); } catch (_) { /* ignore */ }
    wss = null;
  }
  started = false;
}

module.exports = { init, broadcast, pushStatus, shutdown };

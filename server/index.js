'use strict';

// NOVA panel entry point.
//
// One Node.js process serves:
//   * the Persian web panel (public/),
//   * the JSON API + WebSocket (/api/*, /ws),
//   * the local bridge for the C# plugins (/internal/ts3/*),
//   * and supervises the bundled TS3AudioBot process.

const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const config = require('./config');
const store = require('./store');
const logbus = require('./logbus');
const auth = require('./auth');
const radiox = require('./providers/radiox');
const { supervisor } = require('./bot/manager');
const routes = require('./routes');
const ws = require('./ws');

const log = logbus.makeLogger('nova');

process.on('unhandledRejection', (reason) => {
  const msg = reason && reason.stack ? reason.stack : String(reason);
  log.error('unhandled rejection: ' + msg);
});
process.on('uncaughtException', (err) => {
  log.error('uncaught exception: ' + (err && err.stack ? err.stack : String(err)));
});

async function main() {
  config.ensureDir(config.DATA_DIR);
  store.load();
  auth.init(logbus.makeLogger('auth'));
  radiox.seedBuiltins();
  radiox.start();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(routes);

  // Static panel assets (index.html is served explicitly by the SPA fallback
  // below so HTML is never cached by the browser/CDN).
  app.use(express.static(config.PUBLIC_DIR, {
    index: false,
    maxAge: 0,
    setHeaders: (res, filePath) => {
      if (/(\.png|\.jpe?g|\.webp|\.svg|\.ico|\.woff2?)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
    },
  }));

  // SPA fallback for client-side routes.
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/api') || req.path.startsWith('/internal/')) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(config.PUBLIC_DIR, 'index.html'));
  });

  app.use((req, res) => {
    res.status(404).json({ error: 'مسیر مورد نظر پیدا نشد.' });
  });

  // Central error handler: always answers JSON with a Persian message.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    let status = Number(err && (err.status || err.statusCode)) || 0;
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'بدنه درخواست معتبر نیست (JSON نامعتبر).' });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'حجم درخواست بیش از حد مجاز است.' });
    }
    let message = '';
    if (err && err.userMessage) message = err.userMessage;
    else if (err && err.name === 'BotApiError') message = err.message;
    else if (status >= 400 && status < 500 && err && err.expose && err.message) message = err.message;
    if (!status || status < 400 || status > 599) status = message ? 400 : 500;
    if (!message) message = status >= 500 ? 'خطای داخلی سرور رخ داد؛ چند لحظه بعد دوباره تلاش کن.' : 'درخواست نامعتبر است.';
    if (status >= 500) log.error(`${req.method} ${req.originalUrl} → ${status}: ${err && err.stack ? err.stack : message}`);
    else log.warn(`${req.method} ${req.originalUrl} → ${status}: ${message}`);
    res.status(status).json({ error: message });
  });

  const server = http.createServer(app);
  ws.init(server);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.PORT, '0.0.0.0', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  log.info(`NOVA panel v${config.APP_VERSION} listening on 0.0.0.0:${config.PORT} (data dir: ${config.DATA_DIR})`);

  if (!fs.existsSync(config.BOT_BIN) && !process.env.TS3BOT_BIN) {
    log.warn(`TS3AudioBot binary not found at ${config.BOT_BIN}; set TS3BOT_BIN or use the Docker image.`);
  }

  // Start (or wait for setup of) the bot supervisor.
  supervisor.start().catch((err) => log.error('supervisor start failed: ' + (err && err.message)));

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info(`received ${signal}; shutting down NOVA...`);
    try { ws.shutdown(); } catch (_) { /* ignore */ }
    try { radiox.stop(); } catch (_) { /* ignore */ }
    try { store.flush(); } catch (_) { /* ignore */ }
    try { await supervisor.shutdown(); } catch (_) { /* ignore */ }
    const force = setTimeout(() => process.exit(0), 2500);
    if (force.unref) force.unref();
    try {
      server.close(() => process.exit(0));
    } catch (_) {
      process.exit(0);
    }
  };
  process.on('SIGTERM', () => { shutdown('SIGTERM'); });
  process.on('SIGINT', () => { shutdown('SIGINT'); });
}

main().catch((err) => {
  console.error('[nova] fatal startup error:', err && err.stack ? err.stack : err);
  setTimeout(() => process.exit(1), 200);
});

'use strict';

// yt-dlp wrapper used for SoundCloud / YouTube / generic link resolution,
// playlists and search. Uses the standalone binary installed in the image.

const { spawn } = require('child_process');
const { YTDLP_PATH } = require('../config');

const DEFAULT_TIMEOUT = 45000;
const DEFAULT_MAX_BUFFER = 48 * 1024 * 1024;

function ytdlpError(message) {
  const err = new Error(message);
  err.userMessage = message;
  err.isYtDlpError = true;
  return err;
}

function friendlyYtDlpError(stderr, fallback) {
  const text = String(stderr || '');
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const important = lines.filter((l) => /^ERROR:/i.test(l)).pop() || lines[lines.length - 1] || '';
  const msg = important.replace(/^ERROR:\s*/i, '');
  if (/Sign in to confirm|not a bot|cookies/i.test(msg)) {
    return 'سرویس‌دهنده اجازه دسترسی نداد (محدودیت ربات). کمی بعد دوباره تلاش کن.';
  }
  if (/Unsupported URL/i.test(msg)) {
    return 'این لینک توسط پخش‌کننده پشتیبانی نمی‌شود.';
  }
  if (/Video unavailable|This video is unavailable|private video|removed/i.test(msg)) {
    return 'این محتوا در دسترس نیست یا حذف شده است.';
  }
  if (/age|Sign in/i.test(msg)) {
    return 'این محتوا محدودیت سنی یا محدودیت ورود دارد.';
  }
  if (/geo|country|region/i.test(msg) && /block|restrict|not available/i.test(msg)) {
    return 'این محتوا در منطقه سرور قابل دسترسی نیست.';
  }
  return msg ? `خطا در پخش‌کننده: ${msg.slice(0, 180)}` : (fallback || 'خطا در پخش‌کننده');
}

// Newer yt-dlp releases solve YouTube's JavaScript challenges with an external
// runtime (yt-dlp-ejs) and only enable Deno by default; Node.js has to be
// enabled explicitly. Probe once whether this yt-dlp build knows the flag so
// older binaries keep working too. Node is on PATH in the Docker image.
let jsRuntimeSupport = null;

function probeJsRuntimeSupport() {
  if (jsRuntimeSupport !== null) return Promise.resolve(jsRuntimeSupport);
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      jsRuntimeSupport = value;
      resolve(value);
    };
    let child;
    try {
      child = spawn(YTDLP_PATH, ['--ignore-config', '--help'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (_) {
      finish(false);
      return;
    }
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (_) { /* ignore */ }
      finish(false);
    }, 8000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (out.length > 500000) out = out.slice(0, 500000);
    });
    child.on('error', () => { clearTimeout(timer); finish(false); });
    child.on('close', () => { clearTimeout(timer); finish(out.includes('--js-runtimes')); });
  });
}

async function runYtDlp(args, options = {}) {
  const { timeoutMs = DEFAULT_TIMEOUT, maxBuffer = DEFAULT_MAX_BUFFER, nice = true } = options;
  const fullArgs = ['--ignore-config'];
  if (await probeJsRuntimeSupport()) fullArgs.push('--js-runtimes', 'node');
  if (nice) fullArgs.push('--no-warnings', '--no-progress', '--no-color');
  fullArgs.push(...args);

  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let finished = false;
    let child;

    try {
      child = spawn(YTDLP_PATH, fullArgs, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', LC_ALL: 'C.UTF-8' },
      });
    } catch (err) {
      reject(ytdlpError('yt-dlp در سرور در دسترس نیست: ' + err.message));
      return;
    }

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try { child.kill('SIGKILL'); } catch (_) { /* ignore */ }
      reject(ytdlpError('زمان استخراج اطلاعات از پخش‌کننده به پایان رسید.'));
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (stdout.length > maxBuffer) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try { child.kill('SIGKILL'); } catch (_) { /* ignore */ }
        reject(ytdlpError('حجم اطلاعات دریافتی از پخش‌کننده بیش از حد بود.'));
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (stderr.length > 256 * 1024) stderr = stderr.slice(-128 * 1024);
    });

    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (err && err.code === 'ENOENT') {
        reject(ytdlpError('yt-dlp در سرور نصب نیست یا مسیر آن درست نیست.'));
      } else {
        reject(ytdlpError('اجرای yt-dlp ممکن نشد: ' + err.message));
      }
    });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(ytdlpError(friendlyYtDlpError(stderr, `yt-dlp با کد ${code} خارج شد`)));
      }
    });
  });
}

async function ytdlpJson(args, options = {}) {
  const { stdout } = await runYtDlp(['-J', ...args], options);
  const text = stdout.trim();
  if (!text) throw ytdlpError('پاسخ خالی از پخش‌کننده دریافت شد.');
  try {
    return JSON.parse(text);
  } catch (_) {
    // Sometimes a trailing warning line slips into stdout; try the last JSON line.
    const lines = text.split(/\r?\n/).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].startsWith('{')) {
        try { return JSON.parse(lines[i]); } catch (_e) { /* keep trying */ }
      }
    }
    throw ytdlpError('پاسخ پخش‌کننده قابل خواندن نبود.');
  }
}

module.exports = { runYtDlp, ytdlpJson, ytdlpError, friendlyYtDlpError };

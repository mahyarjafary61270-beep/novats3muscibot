'use strict';

/* ==========================================================================
   NOVA panel — vanilla JS single page app (no build step)
   ========================================================================== */

(() => {
  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modal-root');
  const toastsEl = document.getElementById('toasts');

  const PAGES = ['home', 'search', 'radio', 'playlists', 'library', 'bot', 'settings'];
  const PAGE_META = {
    home: { title: 'داشبورد', sub: 'پخش زنده، صف آهنگ‌ها و شنوندگان کانال' },
    search: { title: 'جستجوی آهنگ', sub: 'ساندکلاد، یوتیوب و اسپاتیفای در یک‌جا' },
    radio: { title: 'رادیو زنده', sub: '۸ ایستگاه ثابت رادیوکس + رادیوهای دلخواه تو' },
    playlists: { title: 'پلی‌لیست‌ها', sub: 'پلی‌لیست بساز، از اسپاتیفای یا یوتیوب وارد کن و پخش کن' },
    library: { title: 'کتابخانه', sub: 'علاقه‌مندی‌ها، تاریخچه پخش و آمار شنیدن' },
    bot: { title: 'ربات و وضعیت', sub: 'اتصال تیم‌اسپیک، پخش فعلی، شنوندگان و کنسول زنده' },
    settings: { title: 'تنظیمات', sub: 'پیکربندی ربات، رمز پنل و منابع صوتی' },
  };
  const SOURCE_META = {
    soundcloud: { label: 'ساندکلاد', dot: 'src-sc' },
    youtube: { label: 'یوتیوب', dot: 'src-yt' },
    spotify: { label: 'اسپاتیفای', dot: 'src-sp' },
    radio: { label: 'رادیو', dot: 'src-radio' },
    direct: { label: 'لینک مستقیم', dot: 'src-default' },
  };
  const SOURCE_LABEL = {
    soundcloud: 'ساندکلاد', youtube: 'یوتیوب', spotify: 'اسپاتیفای', radio: 'رادیو', direct: 'لینک مستقیم',
  };
  const PHASE_LABEL = {
    idle: 'در حال آماده‌سازی', not_configured: 'پیکربندی‌نشده', starting: 'در حال اتصال',
    running: 'در حال اجرا', restarting: 'راه‌اندازی مجدد', stopped: 'متوقف', error: 'خطا',
  };
  const REPEAT_LABEL = { off: 'خاموش', one: 'تک‌آهنگ', all: 'همه' };
  const REPEAT_NEXT = { off: 'one', one: 'all', all: 'off' };
  const SEARCH_DISCOVER = ['Rap Fa', 'Phonk', 'Lo-Fi', 'Ebi', 'Hip Hop', 'Classic', 'Shooti', 'رپ فارسی', 'آهنگ جدید'];
  const SEARCH_HINT = {
    soundcloud: 'میلیون‌ها آهنگ و ریمیکس در ساندکلاد؛ نتیجه برتر را همان‌جا پخش کن یا به صف و پلی‌لیست اضافه کن.',
    youtube: 'جستجو در یوتیوب با امکان مرتب‌سازی بر اساس مرتبط‌ترین، جدیدترین و محبوب‌ترین.',
    spotify: 'جستجوی ترک‌ها در اسپاتیفای؛ پخش لینک‌های اسپاتیفای بدون کلید هم فعال است.',
  };
  const SAMPLE_SPOTIFY_PLAYLIST = 'https://open.spotify.com/playlist/4sKoBExxkkudjRour4Xe5v';

  const S = {
    view: 'boot',
    me: null,
    setup: {
      step: 0, submitting: false,
      draft: { tsAddress: '', tsPort: '', serverPassword: '', botName: 'Nova', defaultChannel: '', channelPassword: '', adminUid: '', panelPassword: '' },
    },
    page: 'home',
    param: null,
    status: null,
    logs: [],
    logsAutoScroll: true,
    ws: null,
    wsRetry: null,
    wsConnected: false,
    draggingVolume: false,
    draggingSeek: false,
    settingsDirty: false,
    playlistError: '',
    pickerItem: null,
    confirmAction: null,
    lastRadioKey: '',
    search: { source: 'soundcloud', q: '', sort: 'relevance', results: [], loading: false, error: '', needsCredentials: false, searched: false, seq: 0 },
    radios: null,
    radioError: '',
    radioTimer: null,
    playlists: null,
    plError: '',
    playlist: null,
    library: { tab: 'likes', likes: [], history: [], stats: null, counts: null, loaded: false, loading: false, error: '' },
    settings: null,
    settingsError: '',
  };

  // -------------------------------------------------------------------------
  //  Tiny helpers
  // -------------------------------------------------------------------------

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const faDigits = (v) => String(v == null ? '' : v).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
  const faNum = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return '۰';
    try { return n.toLocaleString('fa-IR'); } catch (_) { return faDigits(Math.round(n)); }
  };
  const faDigitsOnly = (v) => String(v == null ? '' : v).replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)));
  const fmtTime = (sec) => {
    let s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    return faDigits(h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`);
  };
  const fmtCount = (v) => {
    const n = Number(v) || 0;
    if (n >= 1000000) return `${faNum(Number((n / 1000000).toFixed(1)))} میلیون`;
    if (n >= 1000) return `${faNum(Number((n / 1000).toFixed(1)))} هزار`;
    return faNum(n);
  };
  const fmtLongShort = (sec) => {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
    if (h > 0 && m > 0) return `${faNum(h)} ساعت و ${faNum(m)} دقیقه`;
    if (h > 0) return `${faNum(h)} ساعت`;
    return `${faNum(m)} دقیقه`;
  };
  const fmtLongDuration = (sec) => {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 60) return 'کمتر از یک دقیقه';
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    if (h > 0 && m > 0) return `${faNum(h)} ساعت و ${faNum(m)} دقیقه`;
    if (h > 0) return `${faNum(h)} ساعت`;
    return `${faNum(m)} دقیقه`;
  };
  const fmtWhen = (ts) => {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleString('fa-IR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (_) { return ''; }
  };
  const srcMeta = (src) => SOURCE_META[src] || { label: src || 'لینک', dot: 'src-default' };
  const srcLabel = (src) => SOURCE_LABEL[src] || src || '';
  const clampInt = (v, min, max, fallback) => {
    const n = parseInt(v, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  function proxyArt(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (raw.startsWith('/api/img')) return raw;
    if (/^https?:\/\//i.test(raw)) return '/api/img?u=' + encodeURIComponent(raw);
    return '';
  }

  function artHtml(url, cls = '', iconName = 'music', alt = '') {
    const src = proxyArt(url);
    return `<div class="art ${cls}"><span class="art-fallback">${icon(iconName)}</span>${src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}</div>`;
  }

  function emptyState(iconName, title, text, actionsHtml = '') {
    return `<div class="empty-state"><span class="empty-ic">${icon(iconName)}</span><b>${esc(title)}</b>${text ? `<p>${esc(text)}</p>` : ''}${actionsHtml}</div>`;
  }

  function loadingHtml(text = 'در حال بارگذاری...') {
    return `<div class="loading-block"><span class="spinner"></span><span>${esc(text)}</span></div>`;
  }

  function cleanItem(item) {
    if (!item || typeof item !== 'object') return null;
    const out = {
      title: String(item.title || '').trim(),
      artist: String(item.artist || '').trim(),
      art: String(item.art || '').trim(),
      url: String(item.url || '').trim(),
      source: String(item.source || '').trim(),
      duration: Math.max(0, Math.round(Number(item.duration) || 0)),
    };
    if (item.radioSlug) out.radioSlug = String(item.radioSlug);
    if (item.slug) out.slug = String(item.slug);
    if (out.source === 'radio' && !out.radioSlug && out.slug) out.radioSlug = out.slug;
    return out;
  }

  function itemKey(item) {
    if (!item) return '';
    if (item.radioSlug) return 'radio:' + item.radioSlug;
    return String(item.url || '') + '|' + String(item.title || '').toLowerCase() + '|' + String(item.artist || '').toLowerCase();
  }

  function sameTrackLocal(a, b) {
    if (!a || !b) return false;
    if (a.url && b.url) {
      try {
        const x = new URL(a.url); x.hash = '';
        const y = new URL(b.url); y.hash = '';
        if (x.toString() === y.toString()) return true;
      } catch (_) {
        if (String(a.url) === String(b.url)) return true;
      }
    }
    const ta = String(a.title || '').toLowerCase(), tb = String(b.title || '').toLowerCase();
    const aa = String(a.artist || '').toLowerCase(), ab = String(b.artist || '').toLowerCase();
    return !!((ta || aa) && ta === tb && aa === ab);
  }

  function isLiked(item) {
    if (!item) return false;
    return (S.library.likes || []).some((x) => sameTrackLocal(x, item));
  }

  // -------------------------------------------------------------------------
  //  Toasts / modals / form errors
  // -------------------------------------------------------------------------

  function toast(message, type = 'info', timeout = 3800) {
    const text = String(message == null ? '' : message);
    if (!text) return;
    const iconName = type === 'ok' ? 'check' : type === 'err' ? 'alert' : type === 'warn' ? 'alert' : 'info';
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `${icon(iconName)}<div>${esc(text)}</div>`;
    toastsEl.appendChild(el);
    while (toastsEl.children.length > 5) toastsEl.removeChild(toastsEl.firstChild);
    const remove = () => {
      if (!el.parentNode) return;
      el.classList.add('out');
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    };
    el.addEventListener('click', remove);
    setTimeout(remove, Math.max(1600, timeout));
  }

  function openModal(html, opts = {}) {
    modalRoot.innerHTML = `<div class="modal-overlay"><div class="modal${opts.lg ? ' modal-lg' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
    document.body.style.overflow = 'hidden';
    const focusEl = modalRoot.querySelector('[autofocus], input:not([type="hidden"]), select, textarea');
    if (focusEl) setTimeout(() => { try { focusEl.focus(); } catch (_) { /* ignore */ } }, 60);
  }

  function closeModal() {
    S.confirmAction = null;
    if (!modalRoot.innerHTML) return;
    modalRoot.innerHTML = '';
    document.body.style.overflow = '';
  }

  function confirmDialog({ title, text, confirmText = 'تأیید', cancelText = 'انصراف', danger = false, iconName = 'alert', onConfirm }) {
    S.confirmAction = onConfirm || null;
    openModal(`
      <div class="modal-head"><h3>${icon(iconName)} ${esc(title)}</h3><button class="icon-btn" type="button" data-act="modal-close" aria-label="بستن">${icon('close')}</button></div>
      <div class="modal-body"><p>${text}</p></div>
      <div class="modal-foot">
        <button class="btn btn-outline" type="button" data-act="modal-close">${esc(cancelText)}</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-act="confirm-ok">${esc(confirmText)}</button>
      </div>`);
  }

  function modalHead(title, iconName = 'info') {
    return `<div class="modal-head"><h3>${icon(iconName)} ${esc(title)}</h3><button class="icon-btn" type="button" data-act="modal-close" aria-label="بستن">${icon('close')}</button></div>`;
  }

  function showFormError(form, message) {
    if (!form) return;
    let el = form.querySelector('[data-role="form-error"]');
    if (!el) {
      el = document.createElement('div');
      el.className = 'auth-error';
      el.dataset.role = 'form-error';
      el.innerHTML = `${icon('alert')}<span></span>`;
      form.prepend(el);
    }
    el.querySelector('span').textContent = String(message || 'خطایی رخ داد.');
    el.classList.remove('hidden');
  }

  function clearFormError(form) {
    const el = form && form.querySelector('[data-role="form-error"]');
    if (el) el.classList.add('hidden');
  }

  // -------------------------------------------------------------------------
  //  API helper + websocket
  // -------------------------------------------------------------------------

  async function api(path, opts = {}) {
    const { method = 'GET', body } = opts;
    const init = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch('/api' + path, init);
    } catch (_) {
      const err = new Error('ارتباط با سرور برقرار نشد؛ اتصال اینترنت یا وضعیت سرویس را بررسی کن.');
      err.network = true;
      throw err;
    }
    const text = await res.text();
    let data = null;
    if (text) { try { data = JSON.parse(text); } catch (_) { data = null; } }
    if (!res.ok) {
      if (res.status === 401 && path !== '/auth/login' && path !== '/auth/me' && S.view === 'app') handleUnauthorized();
      const err = new Error((data && (data.error || data.message)) || `خطای سرور (${res.status})`);
      err.status = res.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  }

  function stopWS() {
    if (S.wsRetry) { clearTimeout(S.wsRetry); S.wsRetry = null; }
    if (S.ws) {
      const sock = S.ws;
      S.ws = null;
      try { sock.onclose = null; sock.onmessage = null; sock.onerror = null; sock.close(); } catch (_) { /* ignore */ }
    }
    S.wsConnected = false;
  }

  function connectWS() {
    stopWS();
    if (!S.me || !S.me.authed || S.view !== 'app') return;
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
    let sock;
    try { sock = new WebSocket(url); } catch (_) { S.wsRetry = setTimeout(connectWS, 3000); return; }
    S.ws = sock;
    sock.onopen = () => { if (S.ws === sock) S.wsConnected = true; };
    sock.onmessage = (ev) => {
      if (S.ws !== sock) return;
      let msg = null;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      handleWsMessage(msg);
    };
    sock.onerror = () => { /* onclose handles retry */ };
    sock.onclose = (ev) => {
      if (S.ws !== sock) return;
      S.ws = null;
      S.wsConnected = false;
      if (S.view === 'app' && ev.code !== 4401) {
        if (S.wsRetry) clearTimeout(S.wsRetry);
        S.wsRetry = setTimeout(connectWS, 2500);
      } else if (ev.code === 4401) {
        handleUnauthorized();
      }
    };
  }

  function handleWsMessage(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'hello') {
      const logs = msg.data && Array.isArray(msg.data.logs) ? msg.data.logs : [];
      S.logs = logs.slice(-350);
      if (S.page === 'bot') renderConsoleBody();
    } else if (msg.type === 'status') {
      applyStatus(msg.data);
    } else if (msg.type === 'log') {
      const entry = msg.data;
      if (!entry) return;
      S.logs.push(entry);
      if (S.logs.length > 400) S.logs.splice(0, S.logs.length - 400);
      if (S.page === 'bot' && S.view === 'app') appendLogLine(entry);
    }
  }

  async function fetchStatus() {
    try {
      const st = await api('/status');
      applyStatus(st);
    } catch (_) { /* status errors are shown via websocket / refresh */ }
  }

  function handleUnauthorized() {
    if (S.view === 'login') return;
    stopWS();
    stopRadioPolling();
    closeModal();
    document.body.classList.remove('nav-open');
    const envLocked = !!(S.me && S.me.envPanelPassword);
    S.view = 'login';
    S.me = { authed: false, envPanelPassword: envLocked };
    S.status = null;
    S.logs = [];
    S.page = 'home';
    S.param = null;
    S.search = { source: 'soundcloud', q: '', sort: 'relevance', results: [], loading: false, error: '', needsCredentials: false, searched: false, seq: 0 };
    S.radios = null;
    S.playlists = null;
    S.playlist = null;
    S.settings = null;
    S.library = { tab: 'likes', likes: [], history: [], stats: null, counts: null, loaded: false, loading: false, error: '' };
    renderLogin('نشست تو منقضی شد؛ لطفاً دوباره وارد شو.');
  }

  // -------------------------------------------------------------------------
  //  Login
  // -------------------------------------------------------------------------

  function renderLogin(message = '') {
    S.view = 'login';
    app.innerHTML = `
      <div class="auth-screen">
        <section class="auth-brand">
          <div class="brand-lockup"><img src="/assets/logo-256.png" alt="NOVA"><div><div class="brand-word">NOVA</div><div class="brand-sub">TeamSpeak 3 Music Bot</div></div></div>
          <div class="auth-hero">
            <h1>موسیقی، <em>یک سطح بالاتر</em><br>برای سرور تیم‌اسپیک تو</h1>
            <p>NOVA یک موزیک‌بات حرفه‌ای برای TeamSpeak 3 است؛ با پنل مدیریت فارسی، رادیو زنده، جستجوی ساندکلاد، یوتیوب و اسپاتیفای و صف پخش هوشمند.</p>
            <div class="auth-points">
              <span class="chip chip-green">${icon('check')} پنل کاملاً فارسی</span>
              <span class="chip">${icon('radio')} رادیو زنده رادیوکس</span>
              <span class="chip">${icon('search')} جستجوی سه منبع</span>
            </div>
            <div class="auth-features">
              <div class="auth-feature">${icon('headphones', 'ic-lg')}<b>پخش روان</b><span>صف، تکرار، تصادفی و جلورفتن دقیق</span></div>
              <div class="auth-feature">${icon('queue', 'ic-lg')}<b>پلی‌لیست شخصی</b><span>ورود مستقیم از اسپاتیفای و یوتیوب</span></div>
              <div class="auth-feature">${icon('bot', 'ic-lg')}<b>مدیریت زنده</b><span>وضعیت، شنوندگان و کنسول لحظه‌ای</span></div>
            </div>
          </div>
          <div class="auth-foot">NOVA · ساخته شده توسط مهیار · نسخه ${esc((S.me && S.me.version) || '1.0.0')}</div>
        </section>
        <section class="auth-form-side">
          <div class="auth-card">
            <div class="brand-lockup mobile-brand"><img src="/assets/logo-256.png" alt="NOVA"><div><div class="brand-word">NOVA</div><div class="brand-sub">TeamSpeak 3 Music Bot</div></div></div>
            <h2>ورود به پنل مدیریت</h2>
            <p class="lead">برای مدیریت ربات، پخش موسیقی و تنظیمات، رمز عبور پنل را وارد کن.</p>
            <form data-form="login" autocomplete="off" novalidate>
              <div class="auth-error${message ? '' : ' hidden'}" data-role="form-error">${icon('alert')}<span>${esc(message)}</span></div>
              <div class="field">
                <label for="loginPw">رمز عبور پنل</label>
                <div class="input-wrap">
                  <input id="loginPw" class="input ltr" type="password" name="password" placeholder="••••••••••••" maxlength="128" autocomplete="current-password" required autofocus>
                  <button type="button" class="input-action" data-act="toggle-pw" aria-label="نمایش رمز">${icon('eye')}</button>
                </div>
              </div>
              <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('logout')}<span>ورود به پنل</span></button>
            </form>
            <div class="auth-note">
              ${S.me && S.me.envPanelPassword
                ? '<b>رمز عبور از متغیر محیطی PANEL_PASSWORD خوانده می‌شود.</b> برای تغییر آن، متغیر را در تنظیمات سرویس (مثلاً Railway Variables) ویرایش کن.'
                : '<b>اولین اجرا؟</b> اگر رمز پنل را تنظیم نکرده‌ای، رمز تولیدشده در لاگ‌های سرویس (مثل Railway Deploy Logs) چاپ می‌شود؛ یا متغیر <code>PANEL_PASSWORD</code> را تعیین کن.'}
            </div>
          </div>
        </section>
      </div>`;
  }

  async function submitLogin(form) {
    const fd = new FormData(form);
    const password = String(fd.get('password') || '');
    if (!password) throw new Error('رمز عبور پنل را وارد کن.');
    const r = await api('/auth/login', { method: 'POST', body: { password } });
    S.me = { ...(S.me || {}), authed: true, setupDone: !!r.setupDone };
    if (r.setupDone) enterApp();
    else {
      S.setup = {
        step: 0, submitting: false,
        draft: { tsAddress: '', tsPort: '', serverPassword: '', botName: 'Nova', defaultChannel: '', channelPassword: '', adminUid: '', panelPassword: '' },
      };
      renderWizard();
    }
  }

  // -------------------------------------------------------------------------
  //  First-run setup wizard
  // -------------------------------------------------------------------------

  function wizardSteps() {
    return ['اتصال سرور', 'ربات و کانال', 'مدیر و امنیت'];
  }

  function wizardStepHtml() {
    const d = S.setup.draft;
    const step = S.setup.step;
    if (step === 0) {
      return `
        <div class="wizard-step-title">${icon('bot')} اتصال به سرور TeamSpeak</div>
        <p class="wizard-step-desc">نشانی سرور را دقیقاً همان‌طور که در TeamSpeak وارد می‌کنی بنویس. پورت پیش‌فرض TeamSpeak ۳، عدد ۹۹۸۷ است.</p>
        <div class="form-grid">
          <div class="field">
            <label>آدرس سرور (host:port) <span class="req">*</span></label>
            <input class="input ltr" name="tsAddress" value="${esc(d.tsAddress)}" placeholder="music.example.com:9987" autocomplete="off" required>
            <span class="hint">می‌توانی مثل نمونه، آدرس و پورت را با هم بنویسی یا پورت را در فیلد جداگانه وارد کنی.</span>
          </div>
          <div class="field">
            <label>پورت جداگانه (اختیاری)</label>
            <input class="input ltr" name="tsPort" value="${esc(d.tsPort)}" inputmode="numeric" placeholder="9987" autocomplete="off">
            <span class="hint">اگر در آدرس بالا پورت را نوشتی، این فیلد را خالی بگذار.</span>
          </div>
          <div class="field span-2">
            <label>رمز سرور (اختیاری)</label>
            <input class="input ltr" type="password" name="serverPassword" value="${esc(d.serverPassword)}" placeholder="اگر سرور رمز دارد وارد کن" autocomplete="new-password" maxlength="100">
          </div>
        </div>`;
    }
    if (step === 1) {
      return `
        <div class="wizard-step-title">${icon('users')} مشخصات ربات و کانال</div>
        <p class="wizard-step-desc">ربات با این نام وارد سرور می‌شود و در صورت تعیین کانال پیش‌فرض، به همان کانال می‌رود.</p>
        <div class="form-grid">
          <div class="field">
            <label>نام ربات <span class="req">*</span></label>
            <input class="input" name="botName" value="${esc(d.botName)}" placeholder="Nova" maxlength="60" autocomplete="off" required>
            <span class="hint">همین نام در لیست کاربران TeamSpeak نمایش داده می‌شود.</span>
          </div>
          <div class="field">
            <label>کانال پیش‌فرض (اختیاری)</label>
            <input class="input" name="defaultChannel" value="${esc(d.defaultChannel)}" placeholder="مثلاً Music" maxlength="128" autocomplete="off">
            <span class="hint">نام کانالی که ربات بعد از اتصال به آن منتقل می‌شود. خالی = کانال پیش‌فرض سرور.</span>
          </div>
          <div class="field span-2">
            <label>رمز کانال پیش‌فرض (اختیاری)</label>
            <input class="input ltr" type="password" name="channelPassword" value="${esc(d.channelPassword)}" placeholder="فقط اگر کانال رمز دارد" autocomplete="new-password" maxlength="100">
          </div>
        </div>`;
    }
    return `
      <div class="wizard-step-title">${icon('check')} مدیر ربات و امنیت پنل</div>
      <p class="wizard-step-desc">UID ادمین برای شناسایی تو در دستورهای مدیریتی (مثل <code>!come</code>) لازم است. UID یک شناسه یکتاست که با علامت مساوی تمام می‌شود.</p>
      <div class="form-grid">
        <div class="field span-2">
          <label>UID ادمین <span class="req">*</span></label>
          <input class="input ltr" name="adminUid" value="${esc(d.adminUid)}" placeholder="مقدار Unique Identifier را اینجا بچسبان" autocomplete="off" spellcheck="false" required>
        </div>
        <div class="field span-2">
          <div class="help-box">
            ${icon('info')}
            <div>
              <b>UID خود را از کجا پیدا کنم؟</b>
              <ol>
                <li>در TeamSpeak 3 وارد منوی <b>Settings → Identities</b> شو و مقدار <b>Unique Identifier</b> را کپی کن.</li>
                <li>یا بعد از اتصال ربات، در چت سرور دستور <b>!uid</b> را بفرست تا UID تو برگردانده شود.</li>
              </ol>
            </div>
          </div>
        </div>
        <div class="field span-2">
          <label>رمز جدید پنل (اختیاری)</label>
          <input class="input ltr" type="password" name="panelPassword" placeholder="حداقل ۶ کاراکتر — خالی یعنی بدون تغییر" autocomplete="new-password" maxlength="128">
          <span class="hint">پیشنهاد می‌شود رمز قوی بگذاری. اگر از قبل <code>PANEL_PASSWORD</code> را در محیط سرویس تنظیم کرده‌ای، رمز از همان متغیر خوانده می‌شود.</span>
        </div>
      </div>
      <div class="wizard-review" style="margin-top:18px">
        <div class="review-row"><span>سرور TeamSpeak</span><b>${esc([d.tsAddress, d.tsPort].filter(Boolean).join(' • ') || '—')}</b></div>
        <div class="review-row"><span>نام ربات</span><b style="direction:rtl;text-align:right">${esc(d.botName || 'Nova')}</b></div>
        <div class="review-row"><span>کانال پیش‌فرض</span><b style="direction:rtl;text-align:right">${esc(d.defaultChannel || 'کانال پیش‌فرض سرور')}</b></div>
        <div class="review-row"><span>UID ادمین</span><b>${esc(d.adminUid || '—')}</b></div>
      </div>`;
  }

  function renderWizard() {
    S.view = 'setup';
    const step = S.setup.step;
    const steps = wizardSteps();
    const stepper = steps.map((label, i) => {
      const cls = i === step ? 'active' : (i < step ? 'done' : '');
      return `<div class="wz-step ${cls}"><span class="num">${i < step ? icon('check', 'ic-sm') : faNum(i + 1)}</span><span class="wz-label">${esc(label)}</span></div>`;
    }).join('<span class="wz-line"></span>');
    const isLast = step === steps.length - 1;
    app.innerHTML = `
      <div class="wizard-wrap">
        <div class="wizard-top">
          <div class="brand-lockup"><img src="/assets/logo-256.png" alt="NOVA"><div><div class="brand-word">NOVA</div><div class="brand-sub">TeamSpeak 3 Music Bot</div></div></div>
          <button class="btn btn-ghost btn-sm" type="button" data-act="logout">${icon('logout')} خروج از حساب</button>
        </div>
        <div class="wizard-shell">
          <div class="wizard-head">
            <h1>راه‌اندازی اولیه NOVA</h1>
            <p>در سه قدم کوتاه ربات را به سرور TeamSpeak وصل کن. بعد از این، همه‌چیز از داخل پنل قابل مدیریت است.</p>
          </div>
          <div class="wizard-steps">${stepper}</div>
          <div class="wizard-card">
            <form data-form="wizard" autocomplete="off" novalidate>
              <div class="auth-error hidden" data-role="form-error">${icon('alert')}<span></span></div>
              ${wizardStepHtml()}
              <div class="wizard-foot">
                ${step > 0 ? `<button class="btn btn-outline" type="button" data-act="wizard-back">${icon('chevron-right')} مرحله قبل</button>` : '<span></span>'}
                <button class="btn btn-primary btn-lg" type="submit" ${S.setup.submitting ? 'disabled' : ''}>
                  ${icon(isLast ? 'power' : 'chevron-left')}<span>${isLast ? 'تکمیل و اتصال ربات' : 'ادامه'}</span>
                </button>
              </div>
            </form>
          </div>
          <p class="auth-foot" style="text-align:center;margin-top:16px">اطلاعات فقط روی سرور خودت ذخیره می‌شود و هیچ داده‌ای به جای دیگری ارسال نمی‌شود.</p>
        </div>
      </div>`;
  }

  function collectWizardStep(form) {
    const fd = new FormData(form);
    const d = S.setup.draft;
    const step = S.setup.step;
    if (step === 0) {
      d.tsAddress = String(fd.get('tsAddress') || '').trim();
      d.tsPort = faDigitsOnly(String(fd.get('tsPort') || '')).trim();
      d.serverPassword = String(fd.get('serverPassword') || '');
    } else if (step === 1) {
      d.botName = String(fd.get('botName') || '').trim() || 'Nova';
      d.defaultChannel = String(fd.get('defaultChannel') || '').trim();
      d.channelPassword = String(fd.get('channelPassword') || '');
    } else {
      d.adminUid = String(fd.get('adminUid') || '').trim();
      d.panelPassword = String(fd.get('panelPassword') || '');
    }
  }

  function validateWizardStep() {
    const d = S.setup.draft;
    if (S.setup.step === 0) {
      if (!d.tsAddress) throw new Error('آدرس سرور TeamSpeak را وارد کن.');
      if (d.tsPort) {
        const port = Number(d.tsPort);
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('پورت سرور باید عددی بین ۱ تا ۶۵۵۳۵ باشد.');
      }
    } else if (S.setup.step === 1) {
      if (!d.botName) throw new Error('نام ربات را وارد کن.');
      if (d.botName.length > 60) throw new Error('نام ربات نباید بیشتر از ۶۰ کاراکتر باشد.');
    } else {
      if (!d.adminUid) throw new Error('UID ادمین را وارد کن.');
      if (d.adminUid.length < 4 || /\s/.test(d.adminUid)) throw new Error('UID ادمین معتبر نیست. مقدار Unique Identifier را کامل کپی کن.');
      if (d.panelPassword && d.panelPassword.length < 6) throw new Error('رمز جدید پنل باید حداقل ۶ کاراکتر باشد.');
    }
  }

  async function submitWizard(form) {
    collectWizardStep(form);
    validateWizardStep();
    if (S.setup.step < wizardSteps().length - 1) {
      S.setup.step += 1;
      renderWizard();
      try { window.scrollTo(0, 0); } catch (_) { /* ignore */ }
      return;
    }
    S.setup.submitting = true;
    const d = S.setup.draft;
    try {
      await api('/setup', {
        method: 'POST',
        body: {
          tsAddress: d.tsAddress, tsPort: d.tsPort, serverPassword: d.serverPassword,
          adminUid: d.adminUid, botName: d.botName, defaultChannel: d.defaultChannel,
          channelPassword: d.channelPassword, panelPassword: d.panelPassword,
        },
      });
    } finally {
      S.setup.submitting = false;
    }
    S.me = { ...(S.me || {}), authed: true, setupDone: true };
    enterApp();
    toast('راه‌اندازی کامل شد؛ ربات در حال اتصال به سرور TeamSpeak است.', 'ok', 5000);
  }

  // -------------------------------------------------------------------------
  //  App shell, navigation, topbar
  // -------------------------------------------------------------------------

  function parseHash() {
    let raw = String(location.hash || '').replace(/^#\/?/, '');
    const qi = raw.indexOf('?');
    if (qi >= 0) raw = raw.slice(0, qi);
    const parts = raw.split('/').filter(Boolean);
    let page = parts[0] || 'home';
    if (!PAGES.includes(page)) page = 'home';
    let param = null;
    if (parts[1]) { try { param = decodeURIComponent(parts[1]); } catch (_) { param = parts[1]; } }
    if (page !== 'playlists') param = null;
    return { page, param };
  }

  function goTo(page, param) {
    const target = '#/' + page + (param ? '/' + encodeURIComponent(param) : '');
    if (location.hash === target) {
      onHashChange();
    } else {
      location.hash = target;
    }
  }

  function enterApp() {
    S.view = 'app';
    const h = parseHash();
    S.page = h.page;
    S.param = h.param;
    if (!location.hash || location.hash === '#' || location.hash === '#/') {
      try { history.replaceState(null, '', '#/home'); } catch (_) { /* ignore */ }
      S.page = 'home';
      S.param = null;
    }
    S.playlist = null;
    renderApp(true);
    onEnterPage();
    connectWS();
    fetchStatus();
    loadLikes().catch(() => {});
  }

  function onHashChange() {
    if (S.view !== 'app') return;
    const { page, param } = parseHash();
    if (page === S.page && param === S.param) { closeMobileNav(); return; }
    leavePage();
    S.page = page;
    S.param = param;
    if (page === 'playlists') { S.playlist = null; S.playlistError = ''; }
    closeMobileNav();
    closeModal();
    renderApp(true);
    onEnterPage();
    try { window.scrollTo(0, 0); } catch (_) { /* ignore */ }
  }

  function leavePage() {
    stopRadioPolling();
  }

  function closeMobileNav() {
    document.body.classList.remove('nav-open');
  }

  function navItems() {
    return [
      ['home', 'داشبورد', 'home'],
      ['search', 'جستجو', 'search'],
      ['radio', 'رادیو زنده', 'radio'],
      ['playlists', 'پلی‌لیست‌ها', 'queue'],
      ['library', 'کتابخانه', 'library'],
      ['bot', 'ربات', 'bot'],
      ['settings', 'تنظیمات', 'settings'],
    ];
  }

  function sidebarHtml() {
    const p = S.status && S.status.playback;
    const radioPlaying = !!(p && p.playing && p.radioSlug);
    return `
      <div class="side-brand"><img src="/assets/logo-256.png" alt="NOVA"><div><div class="word">NOVA</div><div class="tag">موزیک‌بات تیم‌اسپیک</div></div></div>
      <div class="side-label">منوی اصلی</div>
      <nav class="side-nav" aria-label="منوی اصلی">
        ${navItems().map(([page, label, ic]) => `<a class="nav-item${S.page === page ? ' active' : ''}" href="#/${page}">${icon(ic)}<span>${label}</span>${page === 'radio' && radioPlaying ? '<span class="nav-live"></span>' : ''}</a>`).join('')}
      </nav>
      <div class="side-foot">
        <div class="side-mini-player" id="sideMini">${sideMiniHtml()}</div>
        <div class="side-admin">
          <span class="avatar">${icon('bot', 'ic-sm')}</span>
          <div class="who"><b>مدیر پنل</b><span>NOVA v${esc((S.me && S.me.version) || '1.0.0')}</span></div>
          <button class="icon-btn" type="button" data-act="logout" title="خروج از حساب" aria-label="خروج از حساب">${icon('logout')}</button>
        </div>
      </div>`;
  }

  function sideMiniHtml() {
    const p = S.status && S.status.playback;
    const inner = !p || !p.playing
      ? `<div class="smp-top">${icon('music', 'ic-sm')} <span>پخش‌کننده NOVA</span></div><div class="smp-title">چیزی در حال پخش نیست</div><div class="smp-artist">یک آهنگ یا رادیو انتخاب کن</div>`
      : `<div class="smp-top"><span class="eq${p.paused ? ' paused' : ''}" style="height:9px"><i></i><i></i><i></i></span><span>${p.paused ? 'توقف موقت' : (p.live ? 'پخش زنده' : 'در حال پخش')}</span></div><div class="smp-title">${esc(p.title || 'بدون عنوان')}</div><div class="smp-artist">${esc(p.artist || (p.live ? 'پخش زنده' : 'بدون نام هنرمند'))}</div>`;
    return `<a href="#/home" style="display:block;color:inherit">${inner}</a>`;
  }

  function updateSideMini() {
    const el = document.getElementById('sideMini');
    if (el) el.innerHTML = sideMiniHtml();
  }

  function connInfo(bot) {
    if (!bot) return { cls: 'offline', dot: 'off', title: 'در حال بررسی وضعیت ربات...', short: 'بررسی وضعیت', label: 'در حال بررسی وضعیت' };
    if (bot.connected) {
      return {
        cls: 'online', dot: 'on',
        title: bot.botName ? `ربات آنلاین است • ${bot.botName}` : 'ربات آنلاین است',
        short: 'آنلاین', label: 'ربات آنلاین است',
      };
    }
    if (bot.connecting || bot.phase === 'starting') {
      return { cls: 'connecting', dot: 'warn pulse', title: 'ربات در حال اتصال به سرور TeamSpeak است...', short: 'در حال اتصال', label: 'در حال اتصال به سرور' };
    }
    if (bot.phase === 'restarting') {
      return { cls: 'connecting', dot: 'warn pulse', title: 'ربات در حال راه‌اندازی مجدد است...', short: 'در حال راه‌اندازی', label: 'در حال راه‌اندازی مجدد' };
    }
    if (bot.phase === 'not_configured') {
      return { cls: 'offline', dot: 'off', title: 'ربات هنوز پیکربندی نشده است', short: 'پیکربندی‌نشده', label: 'پیکربندی‌نشده' };
    }
    if (bot.manualOffline) {
      return { cls: 'offline', dot: 'off', title: 'ربات به‌صورت دستی قطع شده است', short: 'قطع شده', label: 'قطع شده' };
    }
    if (bot.phase === 'error') {
      return { cls: 'offline', dot: 'off', title: 'خطا در راه‌اندازی ربات', short: 'خطا', label: 'خطا در راه‌اندازی ربات' };
    }
    if (bot.phase === 'stopped') {
      return { cls: 'offline', dot: 'off', title: 'ربات متوقف است', short: 'متوقف', label: 'ربات متوقف است' };
    }
    return { cls: 'offline', dot: 'off', title: 'ربات آفلاین است', short: 'آفلاین', label: 'ربات آفلاین است' };
  }

  function updateTopbar() {
    if (S.view !== 'app') return;
    const meta = PAGE_META[S.page] || PAGE_META.home;
    const t = document.getElementById('topTitle');
    const sub = document.getElementById('topSub');
    if (t) t.textContent = meta.title;
    if (sub) sub.textContent = meta.sub;
    const pill = document.getElementById('connPill');
    if (pill) {
      const ci = connInfo(S.status && S.status.bot);
      pill.className = `conn-pill ${ci.cls}`;
      pill.title = ci.title;
      pill.innerHTML = `<span class="dot ${ci.dot}"></span><span class="cp-long">${esc(ci.label)}</span><span class="cp-short">${esc(ci.short)}</span>`;
    }
  }

  function renderApp(animate = true) {
    const meta = PAGE_META[S.page] || PAGE_META.home;
    app.innerHTML = `
      <div class="shell">
        <aside class="sidebar" id="sidebar">${sidebarHtml()}</aside>
        <div class="side-overlay" data-act="close-nav"></div>
        <div class="main">
          <header class="topbar">
            <button class="icon-btn menu-btn" type="button" data-act="open-nav" aria-label="باز کردن منو">${icon('menu')}</button>
            <div class="top-title"><h1 id="topTitle">${esc(meta.title)}</h1><p id="topSub">${esc(meta.sub)}</p></div>
            <div class="top-actions">
              <button class="conn-pill" type="button" data-act="go" data-page="bot" id="connPill" title="مشاهده وضعیت ربات"></button>
              <button class="icon-btn" type="button" data-act="refresh-page" title="به‌روزرسانی" aria-label="به‌روزرسانی">${icon('refresh')}</button>
            </div>
          </header>
          <main class="content" id="pageRoot"></main>
        </div>
      </div>`;
    updateTopbar();
    updateSideMini();
    renderPage(animate);
  }

  function renderPage(animate = true) {
    const root = document.getElementById('pageRoot');
    if (!root) return;
    let html = '';
    try {
      html = pageHtml();
    } catch (err) {
      html = `<div class="card">${emptyState('alert', 'خطا در نمایش صفحه', String((err && err.message) || err), `<button class="btn btn-outline btn-sm" data-act="refresh-page">${icon('refresh')} تلاش دوباره</button>`)}</div>`;
    }
    root.innerHTML = `<div class="page${animate ? '' : ' no-anim'}">${html}</div>`;
    if (S.page === 'bot') renderConsoleBody();
  }

  function pageHtml() {
    switch (S.page) {
      case 'search': return searchPageHtml();
      case 'radio': return radioPageHtml();
      case 'playlists': return S.param ? playlistDetailHtml() : playlistsPageHtml();
      case 'library': return libraryPageHtml();
      case 'bot': return botPageHtml();
      case 'settings': return settingsPageHtml();
      case 'home':
      default: return homePageHtml();
    }
  }

  function applyStatus(st) {
    if (!st) return;
    S.status = st;
    if (S.view !== 'app') return;
    updateTopbar();
    updateSideMini();
    const p = st.playback || {};
    if (S.page === 'home' && !S.draggingVolume && !S.draggingSeek && !modalRoot.innerHTML) renderPage(false);
    if (S.page === 'bot' && !S.draggingSeek && !S.draggingVolume) {
      const el = document.getElementById('botLive');
      if (el) el.innerHTML = botLiveHtml();
    }
    if (S.page === 'radio') {
      const key = p.playing ? ('p:' + (p.radioSlug || 'track')) : 'idle';
      if (key !== S.lastRadioKey) {
        S.lastRadioKey = key;
        updateRadioGrid();
      }
    }
  }

  // -------------------------------------------------------------------------
  //  Dashboard (home)
  // -------------------------------------------------------------------------

  function progressHtml(p) {
    if (!p || !p.playing) return '';
    const dur = Math.max(0, Number(p.duration) || 0);
    if (p.live || dur <= 0) {
      if (p.live) {
        return `<div class="progress-row"><span class="t">زنده</span><div class="progress live"><div class="progress-fill" style="width:100%"></div></div><span class="t">رادیو</span></div>`;
      }
      return `<div class="progress-row"><span class="t">${fmtTime(p.position)}</span><div class="progress"><div class="progress-fill" style="width:0%"></div></div><span class="t">--:--</span></div>`;
    }
    const pos = Math.min(dur, Math.max(0, Number(p.position) || 0));
    const pct = Math.max(0, Math.min(100, (pos / dur) * 100));
    return `<div class="progress-row">
      <span class="t">${fmtTime(pos)}</span>
      <div class="progress seekable"><div class="progress-fill" style="width:${pct.toFixed(2)}%"></div><input class="seek-input" type="range" min="0" max="${Math.floor(dur)}" step="1" value="${Math.floor(pos)}" data-change="seek" aria-label="جلو یا عقب بردن آهنگ"></div>
      <span class="t">${fmtTime(dur)}</span>
    </div>`;
  }

  function transportControlsHtml(p, connected, compact = false) {
    const can = !!(connected && p && p.playing);
    const dis = can ? '' : ' disabled';
    const isPaused = !!(p && p.paused);
    return `<div class="ctrl-main">
      <button class="ctrl-btn" type="button" data-act="control" data-control="previous" title="آهنگ قبلی" aria-label="آهنگ قبلی"${dis}>${icon('prev')}</button>
      <button class="ctrl-btn ctrl-play" type="button" data-act="control" data-control="${isPaused ? 'resume' : 'pause'}" title="${isPaused ? 'ادامه پخش' : 'توقف موقت'}" aria-label="${isPaused ? 'ادامه پخش' : 'توقف موقت'}"${dis}>${icon(isPaused ? 'play' : 'pause')}</button>
      <button class="ctrl-btn" type="button" data-act="control" data-control="next" title="آهنگ بعدی" aria-label="آهنگ بعدی"${dis}>${icon('next')}</button>
      <button class="ctrl-btn" type="button" data-act="control" data-control="stop" title="توقف کامل پخش" aria-label="توقف کامل پخش"${dis}>${icon('stop')}</button>
    </div>`;
  }

  function heroControlsHtml(p, connected) {
    const can = !!(connected && p && p.playing);
    const ctl = connected ? '' : ' disabled';
    let vol = Math.round(Number(p.volume));
    if (!Number.isFinite(vol)) vol = 50;
    vol = Math.max(0, Math.min(100, vol));
    const rep = ['off', 'one', 'all'].includes(p.repeat) ? p.repeat : 'off';
    const rnd = !!p.random;
    const repNext = REPEAT_NEXT[rep] || 'off';
    return `<div class="hero-controls">
      ${transportControlsHtml(p, connected)}
      <span class="ctrl-divider"></span>
      <button class="ctrl-btn ctrl-toggle${rnd ? ' on' : ''}" type="button" data-act="control" data-control="random" data-value="${rnd ? 'false' : 'true'}" title="پخش تصادفی: ${rnd ? 'روشن' : 'خاموش'}" aria-label="پخش تصادفی" aria-pressed="${rnd}"${connected ? '' : ' disabled'}>${icon('shuffle')}</button>
      <button class="ctrl-btn ctrl-toggle${rep !== 'off' ? ' on' : ''}" type="button" data-act="control" data-control="repeat" data-value="${repNext}" title="تکرار: ${REPEAT_LABEL[rep]} — کلیک برای ${REPEAT_LABEL[repNext]}" aria-label="حالت تکرار: ${REPEAT_LABEL[rep]}"${connected ? '' : ' disabled'}>${icon('repeat')}</button>
      <div class="volume-box" title="میزان صدای ربات">
        ${icon('volume')}
        <input class="range" type="range" min="0" max="100" step="1" value="${vol}" style="--pct:${vol}%" data-input="volume" aria-label="میزان صدا"${connected ? '' : ' disabled'}>
        <span class="v-val" id="volVal">${faNum(vol)}٪</span>
      </div>
    </div>`;
  }

  function heroHtml(st) {
    const bot = st.bot || {};
    const p = st.playback || {};
    const connected = !!bot.connected;

    if (!p.playing) {
      const title = connected ? 'سکوت برقرار است' : 'ربات هنوز آنلاین نیست';
      const text = connected
        ? 'چیزی در حال پخش نیست. از جستجو یک آهنگ انتخاب کن یا یکی از رادیوهای زنده NOVA را روشن کن.'
        : 'به‌محض اتصال ربات به سرور TeamSpeak، می‌توانی موسیقی را از همین‌جا پخش کنی. وضعیت اتصال را در صفحه ربات ببین.';
      return `<section class="hero">
        <div class="hero-top"><span class="eyebrow">${icon('headphones')} پخش‌کننده NOVA</span><span class="chip">${connected ? 'آماده پخش' : 'در انتظار اتصال'}</span></div>
        <div class="hero-idle">
          <div class="art"><img src="/assets/logo-256.png" alt="NOVA"></div>
          <div>
            <h2>${esc(title)}</h2>
            <p>${esc(text)}</p>
            <div class="actions">
              <button class="btn btn-primary" type="button" data-act="go" data-page="search">${icon('search')} جستجوی آهنگ</button>
              <button class="btn btn-outline" type="button" data-act="go" data-page="radio">${icon('radio')} رادیو زنده</button>
              ${!connected ? `<button class="btn btn-ghost" type="button" data-act="go" data-page="bot">${icon('bot')} وضعیت ربات</button>` : ''}
            </div>
          </div>
        </div>
      </section>`;
    }

    const sm = srcMeta(p.source);
    const art = artHtml(p.art, 'hero-art' + (!p.paused ? ' playing' : ''), p.source === 'radio' ? 'radio' : 'music', p.title || '');
    const artist = p.artist || (p.live ? 'پخش زنده' : 'بدون نام هنرمند');
    const badges = [];
    if (p.source) badges.push(`<span class="chip"><span class="src-dot ${sm.dot}" style="display:inline-block;width:7px;height:7px;border-radius:50%"></span> ${esc(srcLabel(p.source))}</span>`);
    if (p.live) badges.push(`<span class="live-badge"><i></i> پخش زنده</span>`);
    if (p.paused) badges.push(`<span class="chip chip-amber">${icon('pause')} توقف موقت</span>`);
    if (p.radioSlug && p.listeners) badges.push(`<span class="chip">${icon('headphones')} ${faNum(p.listeners)} شنونده رادیو</span>`);
    if (p.source === 'radio' && p.stationName) badges.push(`<span class="chip chip-green">${icon('radio')} ایستگاه ${esc(p.stationName)}</span>`);

    return `<section class="hero">
      <div class="hero-top">
        <span class="eyebrow">${p.live ? icon('radio') + ' پخش زنده رادیو' : icon('music') + ' در حال پخش'}</span>
        <span class="chip${p.paused ? ' chip-amber' : ' chip-green'}">${p.paused ? 'توقف موقت' : 'زنده'}</span>
      </div>
      <div class="hero-body">
        <div class="hero-art-wrap">
          ${art}
          <span class="hero-art-badge"><span class="eq${p.paused ? ' paused' : ''}"><i></i><i></i><i></i></span>${p.live ? 'LIVE' : 'NOVA'}</span>
        </div>
        <div class="hero-info">
          <div class="hero-title" title="${esc(p.title || '')}">${esc(p.title || 'بدون عنوان')}</div>
          <div class="hero-artist">${esc(artist)}</div>
          ${p.radioSlug && p.nowText ? `<div class="hero-now">${icon('music')}<span class="ellipsis">در حال پخش: ${esc(p.nowText)}</span></div>` : ''}
          <div class="hero-meta">${badges.join('')}</div>
          ${progressHtml(p)}
          ${heroControlsHtml(p, connected)}
        </div>
      </div>
    </section>`;
  }

  function homeBanners(bot) {
    if (!bot) return '';
    if (bot.phase === 'not_configured') {
      return `<div class="banner banner-warn">${icon('alert')}<div><b>ربات هنوز پیکربندی نشده است.</b> برای اتصال، اطلاعات سرور TeamSpeak و UID ادمین را در تنظیمات وارد کن.</div><div class="banner-actions"><button class="btn btn-sm btn-outline" type="button" data-act="go" data-page="settings">${icon('settings')} تنظیمات</button></div></div>`;
    }
    if (bot.manualOffline) {
      return `<div class="banner banner-warn">${icon('power')}<div><b>ربات به‌صورت دستی قطع شده است.</b> تا وقتی دوباره وصلش نکنی، پخش و دستورها در دسترس نیستند.</div><div class="banner-actions"><button class="btn btn-sm btn-primary" type="button" data-act="bot-reconnect">${icon('refresh')} اتصال مجدد</button></div></div>`;
    }
    if (!bot.connected && (bot.connecting || bot.phase === 'starting' || bot.phase === 'restarting')) {
      return `<div class="banner banner-blue">${icon('refresh')}<div><b>${bot.phase === 'restarting' ? 'ربات در حال راه‌اندازی مجدد است...' : 'ربات در حال اتصال به سرور TeamSpeak است...'}</b> معمولاً چند ثانیه طول می‌کشد؛ صفحه به‌صورت خودکار به‌روز می‌شود.</div></div>`;
    }
    if (!bot.connected) {
      const err = bot.lastError ? ` <span class="dim">(${esc(String(bot.lastError).slice(0, 160))})</span>` : '';
      return `<div class="banner banner-err">${icon('alert')}<div><b>ربات در حال حاضر به سرور TeamSpeak متصل نیست.</b>${err} اگر ادامه داشت، وضعیت اتصال و کنسول را در صفحه ربات بررسی کن.</div><div class="banner-actions"><button class="btn btn-sm btn-outline" type="button" data-act="go" data-page="bot">${icon('bot')} وضعیت ربات</button></div></div>`;
    }
    return '';
  }

  function queueListHtml(items) {
    return `<div class="queue-list">${items.map((it, i) => `
      <div class="q-item">
        <span class="q-idx">${faNum(i + 1)}</span>
        ${artHtml(it.art, '', 'music', it.title || '')}
        <div class="q-main">
          <div class="q-title" title="${esc(it.title || '')}">${esc(it.title || 'بدون عنوان')}</div>
          <div class="q-sub">${esc(it.artist || srcLabel(it.source) || 'در انتظار پخش')}${it.source ? ` • ${esc(srcLabel(it.source))}` : ''}</div>
        </div>
        ${Number(it.duration) > 0 ? `<span class="q-dur">${fmtTime(it.duration)}</span>` : ''}
      </div>`).join('')}</div>`;
  }

  function listenersListHtml(listeners, scroll = true) {
    return `<div class="listener-list"${scroll ? '' : ' style="max-height:none"'}>${listeners.map((l) => {
      const name = String((l && l.name) || 'کاربر');
      const initial = name.trim().charAt(0) || 'N';
      return `<div class="listener"><span class="avatar">${esc(initial)}</span><b title="${esc(name)}">${esc(name)}</b><span class="ellipsis" style="max-width:110px;direction:ltr" title="${esc((l && l.uid) || '')}">${esc((l && l.uid) || '')}</span></div>`;
    }).join('')}</div>`;
  }

  function queueCardHtml(st) {
    const q = st.queue || { songCount: 0, upcoming: [] };
    const up = Array.isArray(q.upcoming) ? q.upcoming : [];
    const body = up.length
      ? queueListHtml(up)
      : emptyState('queue', 'صف پخش خالی است', 'از جستجو یا پلی‌لیست‌ها آهنگ اضافه کن تا اینجا نمایش داده شود.', `<button class="btn btn-soft-green btn-sm" type="button" data-act="go" data-page="search">${icon('search')} جستجوی آهنگ</button>`);
    return `<div class="card">
      <div class="card-head"><h3>${icon('queue')} صف آهنگ‌ها</h3><span class="sub">${up.length ? `${faNum(q.songCount || up.length)} آهنگ در صف` : 'خالی'}</span></div>
      ${body}
    </div>`;
  }

  function listenersCardHtml(listeners) {
    const body = listeners.length
      ? listenersListHtml(listeners)
      : emptyState('users', 'کسی در کانال نیست', 'وقتی کاربران وارد کانال ربات شوند، نامشان اینجا نمایش داده می‌شود.');
    return `<div class="card">
      <div class="card-head"><h3>${icon('users')} شنوندگان کانال</h3><span class="sub">${faNum(listeners.length)} نفر</span></div>
      ${body}
    </div>`;
  }

  function shortcutsCardHtml() {
    const items = [['search', 'جستجو', 'search'], ['radio', 'رادیو زنده', 'radio'], ['playlists', 'پلی‌لیست‌ها', 'queue']];
    return `<div class="card">
      <div class="card-head"><h3>${icon('power')} دسترسی سریع</h3></div>
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
        ${items.map(([page, label, ic]) => `<button class="btn btn-outline" type="button" style="flex-direction:column;height:80px;gap:6px;font-size:12px" data-act="go" data-page="${page}">${icon(ic, 'ic-lg')}<span>${label}</span></button>`).join('')}
      </div>
    </div>`;
  }

  function homePageHtml() {
    const st = S.status;
    if (!st) return loadingHtml('در حال دریافت وضعیت ربات...');
    const bot = st.bot || {};
    const q = st.queue || { songCount: 0, upcoming: [] };
    const stats = st.stats || {};
    const listeners = Array.isArray(bot.listeners) ? bot.listeners : [];
    const statItems = [
      { ic: 'users', cls: '', val: listeners.length, label: 'شنونده در کانال' },
      { ic: 'queue', cls: 'blue', val: q.songCount || 0, label: 'آهنگ در صف پخش' },
      { ic: 'headphones', cls: 'amber', val: stats.tracksPlayed || 0, label: 'آهنگ پخش‌شده' },
      { ic: 'heart', cls: 'plain', val: stats.likes || 0, label: 'علاقه‌مندی' },
    ];
    return `
      ${homeBanners(bot)}
      ${heroHtml(st)}
      <div class="stat-grid">
        ${statItems.map((s) => `<div class="stat-card"><span class="stat-ic ${s.cls}">${icon(s.ic)}</span><div><b>${faNum(s.val)}</b><span>${s.label}</span></div></div>`).join('')}
      </div>
      <div class="grid-2">
        <div class="stack">${queueCardHtml(st)}</div>
        <div class="stack">${listenersCardHtml(listeners)}${shortcutsCardHtml()}</div>
      </div>`;
  }

  // -------------------------------------------------------------------------
  //  Bot / status page
  // -------------------------------------------------------------------------

  function botConnectionState(bot) {
    if (!bot) return { orb: 'off', title: 'وضعیت در دسترس نیست', desc: 'اطلاعات وضعیت ربات دریافت نشد.' };
    const ci = connInfo(bot);
    if (bot.connected) {
      return { orb: 'on', title: ci.label, desc: `به سرور TeamSpeak متصل است${bot.channel ? ` و در کانال «${bot.channel}» حضور دارد` : ''}.` };
    }
    if (bot.connecting || bot.phase === 'starting') {
      return { orb: 'warn', title: 'در حال اتصال به سرور TeamSpeak', desc: `در حال برقراری ارتباط با ${bot.server || 'سرور'}:${bot.port || 9987} — چند لحظه صبر کن...` };
    }
    if (bot.phase === 'restarting') {
      return { orb: 'warn', title: 'در حال راه‌اندازی مجدد', desc: 'کانفیگ ربات بازسازی می‌شود و اتصال به‌زودی برقرار می‌شود...' };
    }
    if (bot.phase === 'not_configured') {
      return { orb: 'off', title: 'ربات پیکربندی نشده', desc: 'برای اتصال، اطلاعات سرور و UID ادمین را در تنظیمات کامل کن.' };
    }
    if (bot.manualOffline) {
      return { orb: 'off', title: 'ربات به‌صورت دستی قطع شده است', desc: 'با دکمه «اتصال مجدد» ربات دوباره راه‌اندازی و به سرور وصل می‌شود.' };
    }
    if (bot.phase === 'error') {
      return { orb: 'off', title: 'خطا در راه‌اندازی ربات', desc: bot.lastError ? String(bot.lastError) : 'جزئیات خطا را در کنسول پایین صفحه ببین.' };
    }
    if (bot.phase === 'stopped') {
      return { orb: 'off', title: 'ربات متوقف است', desc: 'برای اتصال دوباره از «اتصال مجدد» استفاده کن.' };
    }
    return { orb: 'off', title: 'ربات آفلاین است', desc: 'در حال تلاش برای اتصال یا بررسی مجدد...' };
  }

  function botLiveHtml() {
    const st = S.status;
    if (!st) return loadingHtml('در حال دریافت وضعیت ربات...');
    const bot = st.bot || {};
    const p = st.playback || {};
    const q = st.queue || { songCount: 0, upcoming: [] };
    const listeners = Array.isArray(bot.listeners) ? bot.listeners : [];
    const stInfo = botConnectionState(bot);
    const connected = !!bot.connected;
    const lastError = bot.lastError && bot.phase !== 'error'
      ? `<div class="kv" style="grid-column:1 / -1"><div class="k">${icon('alert')} آخرین خطا</div><div class="v" style="white-space:normal;overflow-wrap:anywhere;color:#ff9aa3;font-weight:400;font-size:12px;line-height:1.9">${esc(bot.lastError)}</div></div>`
      : '';
    const kv = `
      <div class="kv"><div class="k">${icon('bot')} نام ربات</div><div class="v" style="direction:ltr;text-align:right">${esc(bot.botName || '—')}</div></div>
      <div class="kv"><div class="k">${icon('radio')} سرور TeamSpeak</div><div class="v ltr">${esc((bot.server || '—') + ':' + (bot.port || 9987))}</div></div>
      <div class="kv"><div class="k">${icon('volume')} کانال فعلی</div><div class="v">${esc(bot.channel || '—')}</div></div>
      <div class="kv"><div class="k">${icon('refresh')} پینگ API</div><div class="v">${bot.ping != null ? `${faNum(bot.ping)} میلی‌ثانیه` : '—'}</div></div>
      <div class="kv"><div class="k">${icon('power')} وضعیت پلاگین‌ها</div><div class="v">${bot.pluginsReady ? 'فعال و آماده' : 'در انتظار راه‌اندازی'}</div></div>
      <div class="kv"><div class="k">${icon('clock')} تعداد ری‌استارت‌ها</div><div class="v">${faNum(bot.restarts || 0)}</div></div>
      ${lastError}`;

    const nowPlaying = p.playing
      ? `<div class="mini-now">
          ${artHtml(p.art, '', p.source === 'radio' ? 'radio' : 'music', p.title || '')}
          <div class="mn-main">
            <div class="mn-title">${esc(p.title || 'بدون عنوان')}</div>
            <div class="mn-sub">${esc(p.artist || (p.live ? 'پخش زنده' : 'بدون نام هنرمند'))}${p.source ? ` • ${esc(srcLabel(p.source))}` : ''}</div>
          </div>
          <div class="mn-actions">
            <button class="icon-btn" type="button" data-act="go" data-page="home" title="کنترل‌های کامل در داشبورد" aria-label="داشبورد">${icon('headphones')}</button>
          </div>
        </div>
        ${progressHtml(p)}
        <div class="row wrap" style="margin-top:12px;gap:7px">
          <span class="chip">${icon('volume')} صدا ${faNum(p.volume || 0)}٪</span>
          <span class="chip${p.repeat !== 'off' ? ' chip-green' : ''}">${icon('repeat')} تکرار: ${REPEAT_LABEL[p.repeat] || 'خاموش'}</span>
          <span class="chip${p.random ? ' chip-green' : ''}">${icon('shuffle')} تصادفی: ${p.random ? 'روشن' : 'خاموش'}</span>
          ${p.live ? `<span class="live-badge"><i></i> پخش زنده</span>` : ''}
          <span class="chip chip-blue">${icon('queue')} ${faNum(q.songCount || 0)} در صف</span>
        </div>
        <div style="margin-top:14px;display:flex;flex-wrap:wrap;gap:4px;align-items:center">
          ${transportControlsHtml(p, connected)}
          <span class="muted" style="font-size:11px;margin-right:8px">کنترل‌های کامل در داشبورد</span>
        </div>`
      : emptyState('music', 'چیزی در حال پخش نیست', connected ? 'از داشبورد، جستجو یا رادیو یک آهنگ پخش کن.' : 'به‌محض اتصال ربات به سرور، می‌توانی پخش را شروع کنی.', `<button class="btn btn-outline btn-sm" type="button" data-act="go" data-page="home">${icon('home')} رفتن به داشبورد</button>`);

    return `<div class="bot-grid">
      <div class="stack">
        <div class="card">
          <div class="card-head"><h3>${icon('bot')} وضعیت اتصال</h3><button class="btn btn-ghost btn-sm" type="button" data-act="refresh-page">${icon('refresh')} تازه‌سازی</button></div>
          <div class="status-hero">
            <span class="status-orb ${stInfo.orb}">${icon('bot', 'ic-lg')}</span>
            <div class="grow"><b>${esc(stInfo.title)}</b><span>${esc(stInfo.desc)}</span></div>
          </div>
          <div class="kv-grid">${kv}</div>
        </div>
        <div class="card">
          <div class="card-head"><h3>${icon('users')} شنوندگان کانال</h3><span class="sub">${faNum(listeners.length)} نفر</span></div>
          ${listeners.length ? listenersListHtml(listeners, false) : emptyState('users', 'کسی در کانال نیست', 'وقتی کاربران وارد کانال ربات شوند اینجا نمایش داده می‌شوند.')}
        </div>
      </div>
      <div class="stack">
        <div class="card">
          <div class="card-head"><h3>${icon('headphones')} پخش فعلی</h3><span class="sub">${bot.phase ? esc(PHASE_LABEL[bot.phase] || bot.phase) : ''}</span></div>
          ${nowPlaying}
        </div>
        <div class="card">
          <div class="card-head"><h3>${icon('queue')} ادامه صف</h3><span class="sub">${faNum(q.upcoming ? q.upcoming.length : 0)} آهنگ بعدی</span></div>
          ${q.upcoming && q.upcoming.length ? queueListHtml(q.upcoming.slice(0, 6)) : emptyState('queue', 'صف خالی است', 'آهنگ‌های بعدی اینجا نمایش داده می‌شوند.')}
        </div>
      </div>
    </div>`;
  }

  // -------------------------------------------------------------------------
  //  Search page
  // -------------------------------------------------------------------------

  function trackRowHtml(item, kind, idx, opts = {}) {
    if (!item) return '';
    const sm = srcMeta(item.source);
    const liked = isLiked(item);
    const dur = Number(item.duration) > 0 ? fmtTime(item.duration) : (item.live ? 'زنده' : '');
    const stats = [];
    if (Number(item.plays) > 0) stats.push(`<span>${icon('headphones')} ${esc(fmtCount(item.plays))} پخش</span>`);
    if (Number(item.likes) > 0 && kind === 'track') stats.push(`<span>${icon('heart')} ${esc(fmtCount(item.likes))} لایک</span>`);
    if (item.live) stats.push(`<span class="green">${icon('radio')} زنده</span>`);
    if (opts.note) stats.push(`<span>${icon('clock')} ${esc(opts.note)}</span>`);
    const removeBtn = kind === 'pl'
      ? `<button class="icon-btn danger" type="button" data-act="pl-remove-item" data-idx="${idx}" title="حذف از پلی‌لیست" aria-label="حذف از پلی‌لیست">${icon('trash')}</button>`
      : '';
    return `<div class="track-row">
      ${artHtml(item.art, '', 'music', item.title || '')}
      <div class="tr-main">
        <div class="tr-title" title="${esc(item.title || '')}">${esc(item.title || 'بدون عنوان')}</div>
        <div class="tr-sub">
          ${item.artist ? `<span class="ellipsis" style="max-width:260px" title="${esc(item.artist)}">${esc(item.artist)}</span>` : ''}
          <span class="tr-src"><span class="src-dot ${sm.dot}"></span>${esc(sm.label)}</span>
        </div>
        ${stats.length ? `<div class="tr-stats">${stats.join('')}</div>` : ''}
      </div>
      ${dur ? `<span class="tr-dur">${dur}</span>` : ''}
      <div class="tr-actions">
        <button class="icon-btn" type="button" data-act="pick-playlist" data-kind="${kind}" data-idx="${idx}" title="افزودن به پلی‌لیست" aria-label="افزودن به پلی‌لیست">${icon('plus')}</button>
        <button class="icon-btn" type="button" data-act="queue-add" data-kind="${kind}" data-idx="${idx}" title="افزودن به صف پخش" aria-label="افزودن به صف پخش">${icon('queue')}</button>
        <button class="icon-btn${liked ? ' liked' : ''}" type="button" data-act="like-toggle" data-kind="${kind}" data-idx="${idx}" title="${liked ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'}" aria-label="علاقه‌مندی">${icon(liked ? 'heart-fill' : 'heart')}</button>
        ${removeBtn}
        <button class="icon-btn tr-play" type="button" data-act="play" data-kind="${kind}" data-idx="${idx}" title="پخش فوری" aria-label="پخش فوری">${icon('play')}</button>
      </div>
    </div>`;
  }

  function searchTabsHtml() {
    const tabs = [['soundcloud', 'ساندکلاد', 'src-sc'], ['youtube', 'یوتیوب', 'src-yt'], ['spotify', 'اسپاتیفای', 'src-sp']];
    return tabs.map(([id, label, dot]) => `<button class="tab${S.search.source === id ? ' active' : ''}" type="button" role="tab" aria-selected="${S.search.source === id}" data-act="search-source" data-source="${id}"><span class="src-dot ${dot}"></span>${label}</button>`).join('');
  }

  function searchDiscoveryHtml() {
    const hint = SEARCH_HINT[S.search.source] || '';
    return `<div class="empty-state" style="padding-bottom:20px">
        <span class="empty-ic">${icon(S.search.source === 'spotify' ? 'music' : 'search')}</span>
        <b>${S.search.source === 'spotify' ? 'در اسپاتیفای جستجو کن' : 'دنبال چه آهنگی هستی؟'}</b>
        <p>${esc(hint)}</p>
      </div>
      <div class="row wrap" style="justify-content:center;gap:7px">
        ${SEARCH_DISCOVER.map((q) => `<button class="discover-chip" type="button" data-act="search-chip" data-q="${esc(q)}">${icon(S.search.source === 'spotify' ? 'music' : 'search', 'ic-sm')} ${esc(q)}</button>`).join('')}
      </div>
      <p class="muted" style="text-align:center;font-size:11.5px;margin-top:16px;line-height:2">می‌توانی یک لینک مستقیم (ساندکلاد، یوتیوب، اسپاتیفای یا استریم رادیو) را هم در کادر بالا بگذاری و پخش کنی؛ برای پخش لینک، از دکمه جستجو یا دستور <kbd>!play &lt;link&gt;</kbd> در چت استفاده کن.</p>`;
  }

  function searchResultsHtml() {
    const s = S.search;
    if (s.loading) {
      return `<div class="results">${Array.from({ length: 6 }).map(() => `<div class="skeleton"><div class="sk sk-art"></div><div style="flex:1"><div class="sk sk-line" style="width:46%"></div><div class="sk sk-line" style="width:28%;margin-bottom:0"></div></div></div>`).join('')}</div>`;
    }
    if (s.needsCredentials) {
      return `<div class="empty-state">
        <span class="empty-ic" style="color:#1ed760;background:rgba(30,215,96,.1);border-color:rgba(30,215,96,.25)">${icon('music')}</span>
        <b>جستجوی اسپاتیفای به کلید API نیاز دارد</b>
        <p>پخش لینک‌های اسپاتیفای (ترک، آلبوم و پلی‌لیست) بدون هیچ کلیدی کار می‌کند. فقط برای جستجو در اسپاتیفای، Client ID و Client Secret را در تنظیمات وارد کن.</p>
        <div class="row wrap" style="justify-content:center;margin-top:10px">
          <button class="btn btn-soft-green btn-sm" type="button" data-act="go" data-page="settings">${icon('settings')} تنظیمات اسپاتیفای</button>
          <button class="btn btn-outline btn-sm" type="button" data-act="search-source" data-source="soundcloud">${icon('search')} جستجو در ساندکلاد</button>
          <button class="btn btn-outline btn-sm" type="button" data-act="search-source" data-source="youtube">${icon('search')} جستجو در یوتیوب</button>
        </div>
      </div>`;
    }
    if (s.error) {
      return emptyState('alert', 'جستجو انجام نشد', s.error, `<button class="btn btn-outline btn-sm" type="button" data-act="search-retry">${icon('refresh')} تلاش دوباره</button>`);
    }
    if (!s.searched) return searchDiscoveryHtml();
    if (!s.results.length) {
      return emptyState('search', 'نتیجه‌ای پیدا نشد', `برای «${s.q}» در ${srcLabel(s.source)} چیزی پیدا نکردیم. عبارت دیگری را امتحان کن.`, `<button class="btn btn-outline btn-sm" type="button" data-act="search-retry">${icon('refresh')} جستجوی دوباره</button>`);
    }
    return `<div class="row-between wrap" style="margin-bottom:10px">
        <span class="muted" style="font-size:12px">${faNum(s.results.length)} نتیجه برای «${esc(s.q)}» در ${esc(srcLabel(s.source))}</span>
        <span class="dim" style="font-size:11px">دکمه سبز = پخش فوری • بقیه دکمه‌ها: صف، پلی‌لیست و علاقه‌مندی</span>
      </div>
      <div class="results">${s.results.map((r, i) => trackRowHtml(r, 'track', i)).join('')}</div>`;
  }

  function searchPageHtml() {
    const s = S.search;
    const sortOptions = [['relevance', 'مرتبط‌ترین'], ['newest', 'جدیدترین'], ['popular', 'محبوب‌ترین']]
      .map(([v, l]) => `<option value="${v}"${s.sort === v ? ' selected' : ''}>${l}</option>`).join('');
    return `
      <div class="page-head">
        <div><h2>جستجو و پخش</h2><p>یک منبع را انتخاب کن، عبارت را بنویس و نتیجه دلخواه را همان‌جا پخش کن.</p></div>
        <div class="actions">
          <span class="chip chip-green">${icon('music')} ساندکلاد</span>
          <span class="chip">${icon('music')} یوتیوب</span>
          <span class="chip chip-blue">${icon('music')} اسپاتیفای</span>
        </div>
      </div>
      <div class="card" style="padding:16px;display:flex;flex-direction:column;gap:14px">
        <form class="search-bar" data-form="search" autocomplete="off" novalidate>
          <div class="input-wrap">
            <span class="input-icon">${icon('search')}</span>
            <input id="searchInput" class="input ltr" type="search" name="q" value="${esc(s.q)}" placeholder="نام آهنگ، خواننده یا هنرمند..." maxlength="140" required>
          </div>
          <button class="btn btn-primary" type="submit">${icon('search')}<span>جستجو</span></button>
        </form>
        <div class="search-tools">
          <div class="tabs" id="searchTabs" role="tablist" aria-label="منبع جستجو">${searchTabsHtml()}</div>
          <div class="row" style="gap:8px">
            <span class="muted" style="font-size:11.5px">مرتب‌سازی</span>
            <select class="select" style="min-height:36px;width:auto;padding:4px 12px;padding-left:32px;font-size:12px" data-change="search-sort" aria-label="مرتب‌سازی نتایج">${sortOptions}</select>
          </div>
        </div>
      </div>
      <div class="card" style="padding:16px"><div id="searchResults">${searchResultsHtml()}</div></div>`;
  }

  function renderSearchArea() {
    if (S.page !== 'search' || S.view !== 'app') return;
    const tabs = document.getElementById('searchTabs');
    const results = document.getElementById('searchResults');
    if (tabs) tabs.innerHTML = searchTabsHtml();
    if (results) results.innerHTML = searchResultsHtml();
  }

  async function runSearch() {
    const q = S.search.q.trim();
    if (!q) { toast('عبارت جستجو را وارد کن.', 'warn'); return; }
    const seq = ++S.search.seq;
    S.search.loading = true;
    S.search.error = '';
    S.search.needsCredentials = false;
    S.search.searched = true;
    S.search.results = [];
    renderSearchArea();
    try {
      const configured = S.settings && Number(S.settings.searchLimit);
      const limitPart = configured > 0 ? `&limit=${encodeURIComponent(configured)}` : '';
      const r = await api(`/search?source=${encodeURIComponent(S.search.source)}&q=${encodeURIComponent(q)}&sort=${encodeURIComponent(S.search.sort)}${limitPart}`);
      if (seq !== S.search.seq) return;
      S.search.results = Array.isArray(r.results) ? r.results : [];
      S.search.needsCredentials = !!r.needsCredentials;
      S.search.error = r.error || '';
    } catch (err) {
      if (seq !== S.search.seq) return;
      S.search.results = [];
      S.search.error = err.message || 'جستجو ناموفق بود.';
    } finally {
      if (seq === S.search.seq) {
        S.search.loading = false;
        renderSearchArea();
      }
    }
  }

  // -------------------------------------------------------------------------
  //  Radio page
  // -------------------------------------------------------------------------

  function radioGridHtml() {
    if (S.radioError && S.radios === null) {
      return `<div class="card">${emptyState('alert', 'لیست رادیو دریافت نشد', S.radioError, `<button class="btn btn-outline btn-sm" type="button" data-act="radio-refresh">${icon('refresh')} تلاش دوباره</button>`)}</div>`;
    }
    if (S.radios === null) return `<div class="card">${loadingHtml('در حال دریافت ایستگاه‌های رادیو...')}</div>`;
    if (!S.radios.length) {
      return `<div class="card">${emptyState('radio', 'رادیویی موجود نیست', 'هنوز رادیویی ثبت نشده است. اولین رادیوی دلخواهت را اضافه کن.', `<button class="btn btn-primary btn-sm" type="button" data-act="radio-add">${icon('plus')} افزودن رادیو</button>`)}</div>`;
    }
    return `<div class="radio-grid">${S.radios.map(radioCardHtml).join('')}</div>`;
  }

  function radioCardHtml(st) {
    const p = S.status && S.status.playback;
    const playing = !!(p && p.playing && p.radioSlug === st.slug);
    const now = st.now || null;
    const nowText = now ? (now.text || [now.artist, now.title].filter(Boolean).join(' - ')) : '';
    const nowArt = artHtml((now && now.art) || '', '', 'music', st.name || '');
    const coverArt = artHtml((now && now.art) || '', 'radio-live-cover', 'radio', st.name || '');
    const label = st.label || (st.builtin ? 'رادیوی ثابت radiox' : 'رادیوی دلخواه');
    return `<article class="radio-card${playing ? ' playing' : ''}">
      <div class="radio-cover">
        ${coverArt}
        <div class="radio-cover-top">
          ${playing
            ? `<span class="radio-badge-buzz"><span class="eq" style="height:9px"><i></i><i></i><i></i></span> در حال پخش</span>`
            : `<span class="live-badge"><i></i> پخش زنده</span>`}
          <span class="radio-badge-buzz">${icon('headphones', 'ic-sm')} ${faNum(st.listeners || 0)}</span>
        </div>
        <div class="radio-cover-title">
          <div class="r-name">${esc(st.name || 'رادیو')}</div>
          <div class="r-label">${esc(label)}</div>
        </div>
      </div>
      <div class="radio-body">
        <div class="radio-now">
          ${nowArt}
          <div class="rn-text">
            <div class="rn-main" title="${esc(nowText || '')}">${nowText ? esc(nowText) : 'پخش زنده و بدون وقفه'}</div>
            <div class="rn-sub">${nowText ? 'هم‌اکنون در حال پخش' : 'اطلاعات زنده رادیو در دسترس نیست'}</div>
          </div>
        </div>
        <div class="radio-foot">
          <span class="listeners">${icon('headphones')} ${faNum(st.listeners || 0)} شنونده</span>
          <div class="r-actions">
            ${!st.builtin ? `<button class="icon-btn" type="button" data-act="radio-edit" data-slug="${esc(st.slug)}" title="ویرایش رادیو" aria-label="ویرایش رادیو">${icon('edit')}</button>
            <button class="icon-btn danger" type="button" data-act="radio-delete" data-slug="${esc(st.slug)}" title="حذف رادیو" aria-label="حذف رادیو">${icon('trash')}</button>` : ''}
            <button class="btn btn-sm ${playing ? 'btn-outline green' : 'btn-primary'}" type="button" data-act="radio-play" data-slug="${esc(st.slug)}">${icon('play')}<span>${playing ? 'پخش مجدد' : 'پخش'}</span></button>
          </div>
        </div>
      </div>
    </article>`;
  }

  function radioPageHtml() {
    return `
      <div class="page-head">
        <div><h2>رادیو زنده رادیوکس</h2><p>۸ ایستگاه ثابت و همیشگی رادیوکس به‌همراه رادیوهای دلخواه خودت؛ اطلاعات زنده، کاور و تعداد شنوندگان هر ۱۲ ثانیه تازه می‌شود.</p></div>
        <div class="actions">
          <button class="btn btn-outline btn-sm" type="button" data-act="radio-refresh">${icon('refresh')} تازه‌سازی</button>
          <button class="btn btn-primary btn-sm" type="button" data-act="radio-add">${icon('plus')} افزودن رادیو دلخواه</button>
        </div>
      </div>
      <div id="radioGridWrap">${radioGridHtml()}</div>
      <div class="help-box">
        ${icon('info')}
        <div>برای پخش رادیو در چت هم می‌توانی از دستور <b>!radio &lt;نام&gt;</b> استفاده کنی؛ مثلاً <b>!radio rapfa</b>. رادیوهای پیش‌فرض radiox ثابت هستند و حذف نمی‌شوند، اما می‌توانی هر تعداد استریم دلخواه با لینک مستقیم اضافه کنی.</div>
      </div>`;
  }

  function updateRadioGrid() {
    const wrap = document.getElementById('radioGridWrap');
    if (wrap) wrap.innerHTML = radioGridHtml();
  }

  async function loadRadios(silent = false) {
    if (!silent) {
      S.radioError = '';
      if (S.radios === null && S.page === 'radio') updateRadioGrid();
    }
    try {
      const r = await api('/radio');
      S.radios = Array.isArray(r.stations) ? r.stations : [];
      S.radioError = '';
      if (S.page === 'radio') {
        const fresh = S.status && S.status.playback && S.status.playback.playing ? ('p:' + (S.status.playback.radioSlug || 'track')) : 'idle';
        S.lastRadioKey = fresh;
        updateRadioGrid();
      }
    } catch (err) {
      if (!silent) {
        S.radioError = err.message || 'دریافت لیست رادیو ناموفق بود.';
        if (S.radios === null && S.page === 'radio') updateRadioGrid();
        toast(S.radioError, 'err');
      }
    }
  }

  function stopRadioPolling() {
    if (S.radioTimer) { clearInterval(S.radioTimer); S.radioTimer = null; }
  }

  function startRadioPolling() {
    stopRadioPolling();
    S.radioTimer = setInterval(() => {
      if (S.view === 'app' && S.page === 'radio') loadRadios(true);
    }, 12000);
  }

  // -------------------------------------------------------------------------
  //  Playlists
  // -------------------------------------------------------------------------

  function playlistsPageHtml() {
    return `
      <div class="page-head">
        <div><h2>پلی‌لیست‌های من</h2><p>پلی‌لیست بساز، آهنگ‌ها را از جستجو یا کتابخانه اضافه کن، یا یک پلی‌لیست اسپاتیفای / یوتیوب را مستقیم وارد کن.</p></div>
        <div class="actions">
          <button class="btn btn-outline btn-sm" type="button" data-act="playlist-import">${icon('import')} ورود پلی‌لیست از لینک</button>
          <button class="btn btn-primary btn-sm" type="button" data-act="playlist-new">${icon('plus')} پلی‌لیست جدید</button>
        </div>
      </div>
      <div id="plGridWrap">${playlistGridHtml()}</div>`;
  }

  function playlistGridHtml() {
    if (S.plError && S.playlists === null) {
      return `<div class="card">${emptyState('alert', 'لیست پلی‌لیست‌ها دریافت نشد', S.plError, `<button class="btn btn-outline btn-sm" type="button" data-act="refresh-page">${icon('refresh')} تلاش دوباره</button>`)}</div>`;
    }
    if (S.playlists === null) return `<div class="card">${loadingHtml('در حال دریافت پلی‌لیست‌ها...')}</div>`;
    if (!S.playlists.length) {
      return `<div class="card">${emptyState('queue', 'هنوز پلی‌لیستی نداری', 'می‌توانی یک پلی‌لیست خالی بسازی یا مثلاً پلی‌لیست اسپاتیفای را با یک لینک وارد کنی. پلی‌لیست نمونه: 4sKoBExxkkudjRour4Xe5v', `<div class="row wrap" style="justify-content:center;margin-top:8px"><button class="btn btn-primary btn-sm" type="button" data-act="playlist-new">${icon('plus')} پلی‌لیست جدید</button><button class="btn btn-outline btn-sm" type="button" data-act="playlist-import">${icon('import')} ورود از لینک</button></div>`)}</div>`;
    }
    return `<div class="playlist-grid">${S.playlists.map((p) => {
      const art = proxyArt(p.art);
      return `<div class="pl-card" data-act="open-playlist" data-id="${esc(p.id)}" role="link" tabindex="0" aria-label="باز کردن پلی‌لیست ${esc(p.name)}">
        <div class="pl-cover">
          ${art ? `<img src="${esc(art)}" alt="" loading="lazy" decoding="async">` : `<span class="pl-stack">${icon('music')}${icon('queue')}</span>`}
          <span class="chip pl-count">${icon('music', 'ic-sm')} ${faNum(p.count || 0)} آهنگ</span>
          <button class="pl-play" type="button" data-act="playlist-play" data-id="${esc(p.id)}" title="پخش کل پلی‌لیست" aria-label="پخش کل پلی‌لیست">${icon('play')}</button>
        </div>
        <div class="pl-name" title="${esc(p.name)}">${esc(p.name || 'پلی‌لیست')}</div>
        <div class="pl-meta"><span>${faNum(p.count || 0)} آهنگ</span><span class="dim">•</span><span>${p.duration ? fmtLongShort(p.duration) : 'بدون مدت'}</span></div>
      </div>`;
    }).join('')}</div>`;
  }

  function updatePlGrid() {
    const wrap = document.getElementById('plGridWrap');
    if (wrap) wrap.innerHTML = playlistGridHtml();
  }

  function playlistDetailHtml() {
    const pl = S.playlist;
    if (!pl) {
      if (S.playlistError) {
        return `<div class="card">${emptyState('alert', 'پلی‌لیست دریافت نشد', S.playlistError, `<div class="row wrap" style="justify-content:center;margin-top:8px"><button class="btn btn-outline btn-sm" type="button" data-act="refresh-page">${icon('refresh')} تلاش دوباره</button><button class="btn btn-ghost btn-sm" type="button" data-act="go" data-page="playlists">${icon('chevron-right')} همه پلی‌لیست‌ها</button></div>`)}</div>`;
      }
      return loadingHtml('در حال دریافت پلی‌لیست...');
    }
    const items = Array.isArray(pl.items) ? pl.items : [];
    const art = artHtml(pl.art || (items[0] && items[0].art) || '', 'pl-big-art', 'queue', pl.name || '');
    return `
      <div class="row-between wrap" style="margin-bottom:-4px">
        <button class="btn btn-ghost btn-sm" type="button" data-act="go" data-page="playlists">${icon('chevron-right')} بازگشت به پلی‌لیست‌ها</button>
        <div class="row">
          <button class="btn btn-outline btn-sm" type="button" data-act="playlist-edit" data-id="${esc(pl.id)}">${icon('edit')} ویرایش نام</button>
          <button class="btn btn-danger btn-sm" type="button" data-act="playlist-delete" data-id="${esc(pl.id)}">${icon('trash')} حذف پلی‌لیست</button>
        </div>
      </div>
      <div class="pl-detail-head">
        ${art}
        <div class="pl-detail-info">
          <span class="muted" style="font-size:11px;font-weight:600">پلی‌لیست NOVA</span>
          <h2>${esc(pl.name || 'پلی‌لیست')}</h2>
          ${pl.description ? `<p>${esc(pl.description)}</p>` : ''}
          <div class="row wrap" style="margin-top:10px">
            <span class="chip">${icon('music')} ${faNum(pl.count != null ? pl.count : items.length)} آهنگ</span>
            <span class="chip">${icon('clock')} ${fmtLongShort(pl.duration || 0)}</span>
            ${pl.updatedAt ? `<span class="chip">${icon('refresh')} ${esc(fmtWhen(pl.updatedAt))}</span>` : ''}
          </div>
          <div class="actions">
            <button class="btn btn-primary btn-sm" type="button" data-act="playlist-play" data-id="${esc(pl.id)}"${items.length ? '' : ' disabled'}>${icon('play')} پخش همه</button>
            <button class="btn btn-outline btn-sm" type="button" data-act="playlist-queue" data-id="${esc(pl.id)}"${items.length ? '' : ' disabled'}>${icon('queue')} افزودن همه به صف</button>
            <button class="btn btn-outline btn-sm" type="button" data-act="playlist-import">${icon('import')} ورود پلی‌لیست دیگر</button>
          </div>
        </div>
      </div>
      <div class="card" style="padding:14px">
        <div class="card-head" style="padding:2px 4px 0">
          <h3>${icon('list')} آهنگ‌های پلی‌لیست</h3>
          <span class="sub">${faNum(items.length)} آهنگ</span>
        </div>
        ${items.length
          ? `<div class="results">${items.map((it, i) => trackRowHtml(it, 'pl', i)).join('')}</div>`
          : emptyState('music', 'این پلی‌لیست خالی است', 'از صفحه جستجو، آهنگ‌ها را با دکمه + به این پلی‌لیست اضافه کن یا یک پلی‌لیست آماده را وارد کن.', `<button class="btn btn-soft-green btn-sm" type="button" data-act="go" data-page="search">${icon('search')} رفتن به جستجو</button>`)}
      </div>`;
  }

  // -------------------------------------------------------------------------
  //  Library page (likes / history / stats)
  // -------------------------------------------------------------------------

  async function loadLikes() {
    try {
      const r = await api('/library/likes');
      S.library.likes = Array.isArray(r && r.items) ? r.items : [];
      if (S.page === 'search' && S.view === 'app') renderSearchArea();
    } catch (_) { /* heart states are non-critical */ }
  }

  async function loadLibrary() {
    const L = S.library;
    if (L.loading) return;
    const hadData = !!L.loaded;
    L.loading = true;
    L.error = '';
    if (S.page === 'library') renderPage(false);
    try {
      const [likes, history, stats] = await Promise.all([
        api('/library/likes'),
        api('/library/history'),
        api('/library/stats'),
      ]);
      L.likes = Array.isArray(likes && likes.items) ? likes.items : [];
      L.history = Array.isArray(history && history.items) ? history.items : [];
      L.stats = (stats && stats.stats) || {};
      L.counts = (stats && stats.counts) || null;
      L.loaded = true;
    } catch (err) {
      L.error = (err && err.message) || 'دریافت کتابخانه ناموفق بود.';
      if (hadData && S.page === 'library') toast(L.error, 'err');
    } finally {
      L.loading = false;
    }
    if (S.page === 'library') renderPage(false);
  }

  function libraryTabsHtml() {
    const tabs = [
      ['likes', 'علاقه‌مندی‌ها', 'heart'],
      ['history', 'تاریخچه پخش', 'clock'],
      ['stats', 'آمار شنیدن', 'headphones'],
    ];
    return tabs.map(([id, label, ic]) => `<button class="tab${S.library.tab === id ? ' active' : ''}" type="button" role="tab" aria-selected="${S.library.tab === id}" data-act="lib-tab" data-tab="${id}">${icon(ic)}<span>${label}</span></button>`).join('');
  }

  function libraryStatsHtml() {
    const L = S.library;
    const st = L.stats || {};
    const counts = L.counts || {};
    const bySource = st.bySource && typeof st.bySource === 'object' ? st.bySource : {};
    const entries = Object.keys(bySource)
      .map((k) => [k, Math.max(0, Number(bySource[k]) || 0)])
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((sum, [, n]) => sum + n, 0);
    const likesCount = counts.likes != null ? counts.likes : L.likes.length;
    const playlistsCount = counts.playlists != null ? counts.playlists : 0;
    const radiosCount = counts.radios != null ? counts.radios : 0;
    const bars = entries.length
      ? `<div class="source-bars">${entries.map(([src, n]) => {
        const pct = total > 0 ? (n / total) * 100 : 0;
        const meta = srcMeta(src);
        return `<div class="source-bar">
          <div class="sb-top">
            <span><span class="src-dot ${meta.dot}" style="display:inline-block;width:7px;height:7px;border-radius:50%;margin-left:6px"></span>${esc(srcLabel(src) || 'نامشخص')}</span>
            <span>${faNum(n)} پخش • ${faNum(Number(pct.toFixed(1)))}٪</span>
          </div>
          <div class="sb-track"><div class="sb-fill" style="width:${Math.max(2, Math.round(pct))}%"></div></div>
        </div>`;
      }).join('')}</div>`
      : emptyState('list', 'هنوز آماری برای نمایش نیست', 'به‌محض پخش اولین آهنگ، آمار شنیدن و تفکیک منبع‌ها اینجا نمایش داده می‌شود.');
    return `
      <div class="big-stats">
        <div class="big-stat">
          <span class="bs-label">${icon('headphones')} آهنگ‌های پخش‌شده</span>
          <b>${faNum(st.tracksPlayed || 0)}</b>
          <span class="bs-sub">از اولین اجرای ربات تا الان</span>
        </div>
        <div class="big-stat">
          <span class="bs-label">${icon('clock')} زمان شنیدن</span>
          <b>${esc(fmtLongShort(st.listenSeconds || 0))}</b>
          <span class="bs-sub">مجموع زمان پخش فعال ربات</span>
        </div>
        <div class="big-stat">
          <span class="bs-label">${icon('heart')} علاقه‌مندی‌ها</span>
          <b>${faNum(likesCount)}</b>
          <span class="bs-sub">${faNum(playlistsCount)} پلی‌لیست • ${faNum(radiosCount)} رادیو</span>
        </div>
      </div>
      <div class="card card-flat" style="margin-top:14px">
        <div class="card-head" style="padding:2px 4px 12px"><h3>${icon('music')} پخش بر اساس منبع</h3><span class="sub">${faNum(total)} آهنگ</span></div>
        ${bars}
      </div>`;
  }

  function libraryBodyHtml() {
    const L = S.library;
    if (L.loading && !L.loaded) return loadingHtml('در حال دریافت کتابخانه...');
    if (L.error && !L.loaded) {
      return emptyState('alert', 'دریافت کتابخانه ناموفق بود', L.error, `<button class="btn btn-outline btn-sm" type="button" data-act="library-refresh">${icon('refresh')} تلاش دوباره</button>`);
    }
    if (L.tab === 'stats') return libraryStatsHtml();
    if (L.tab === 'history') {
      const items = L.history || [];
      if (!items.length) {
        return emptyState('clock', 'تاریخچه پخش خالی است', 'هر آهنگی که ربات پخش کند اینجا ثبت می‌شود تا بعداً راحت پیدایش کنی.', `<button class="btn btn-soft-green btn-sm" type="button" data-act="go" data-page="search">${icon('search')} جستجوی آهنگ</button>`);
      }
      return `<div class="row-between wrap" style="margin-bottom:10px">
          <span class="muted" style="font-size:12px">${faNum(items.length)} آهنگ پخش‌شده (جدیدترین اول)</span>
          <button class="btn btn-outline btn-sm" type="button" data-act="history-clear">${icon('trash')} پاک کردن تاریخچه</button>
        </div>
        <div class="results">${items.map((it, i) => trackRowHtml(it, 'hist', i, { note: fmtWhen(it.at) })).join('')}</div>`;
    }
    const likes = L.likes || [];
    if (!likes.length) {
      return emptyState('heart', 'هنوز آهنگی را لایک نکرده‌ای', 'در صفحه جستجو روی آیکون قلب بزن تا آهنگ‌های محبوبت اینجا ذخیره شوند.', `<button class="btn btn-soft-green btn-sm" type="button" data-act="go" data-page="search">${icon('search')} رفتن به جستجو</button>`);
    }
    return `<div class="row-between wrap" style="margin-bottom:10px">
        <span class="muted" style="font-size:12px">${faNum(likes.length)} آهنگ مورد علاقه</span>
        <span class="dim" style="font-size:11px">دکمه سبز = پخش فوری • قلب = حذف از علاقه‌مندی‌ها</span>
      </div>
      <div class="results">${likes.map((it, i) => trackRowHtml(it, 'like', i)).join('')}</div>`;
  }

  function libraryPageHtml() {
    const L = S.library;
    return `
      <div class="page-head">
        <div><h2>کتابخانه موسیقی</h2><p>آهنگ‌های مورد علاقه، تاریخچه پخش و آمار شنیدن ربات را یک‌جا ببین و مدیریت کن.</p></div>
        <div class="actions">
          <button class="btn btn-outline btn-sm" type="button" data-act="library-refresh"${L.loading ? ' disabled' : ''}>${icon('refresh')} تازه‌سازی</button>
        </div>
      </div>
      <div class="card" style="padding:16px">
        <div class="lib-tabs" role="tablist" aria-label="بخش‌های کتابخانه" style="margin-bottom:14px">${libraryTabsHtml()}</div>
        <div id="libraryBody">${libraryBodyHtml()}</div>
      </div>`;
  }

  // -------------------------------------------------------------------------
  //  Bot page + live console
  // -------------------------------------------------------------------------

  function botPageHtml() {
    return `
      <div class="page-head">
        <div><h2>ربات و وضعیت زنده</h2><p>اتصال ربات به TeamSpeak، مشخصات، پخش فعلی، شنوندگان و کنسول لحظه‌ای سرویس.</p></div>
        <div class="actions">
          <button class="btn btn-outline btn-sm" type="button" data-act="refresh-page">${icon('refresh')} تازه‌سازی</button>
          <button class="btn btn-outline btn-sm" type="button" data-act="bot-reconnect">${icon('power')} اتصال مجدد</button>
          <button class="btn btn-danger btn-sm" type="button" data-act="bot-disconnect">${icon('power')} قطع اتصال</button>
        </div>
      </div>
      <div id="botLive">${botLiveHtml()}</div>
      <div class="console">
        <div class="console-head">
          <span class="dots"><i></i><i></i><i></i></span>
          <span class="mono" style="direction:ltr">NOVA · live console</span>
          <span class="grow"></span>
          <button class="btn btn-ghost btn-sm" type="button" data-act="console-autoscroll" id="consoleAutoBtn"></button>
          <button class="btn btn-ghost btn-sm" type="button" data-act="console-clear">${icon('trash')} پاک کردن نمایش</button>
        </div>
        <div class="console-body" id="consoleBody" dir="ltr"></div>
      </div>`;
  }

  function logTimeText(t) {
    try {
      const d = new Date(t);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleTimeString('en-GB', { hour12: false });
    } catch (_) { return ''; }
  }

  function logLevelOf(e) {
    const lv = String((e && e.level) || 'info').toLowerCase();
    return ['info', 'warn', 'error', 'debug'].includes(lv) ? lv : 'info';
  }

  function logLineHtml(e) {
    if (!e) return '';
    const lv = logLevelOf(e);
    const src = String(e.source || 'nova').toUpperCase();
    return `<div class="log-line ${lv}"><span class="lt">${esc(logTimeText(e.t))}</span><span class="ls">[${esc(src)}]</span><span class="lm">${esc(e.msg || '')}</span></div>`;
  }

  function renderConsoleBody() {
    if (S.page !== 'bot' || S.view !== 'app') return;
    const body = document.getElementById('consoleBody');
    if (!body) return;
    const logs = Array.isArray(S.logs) ? S.logs : [];
    if (!logs.length) {
      body.innerHTML = '<div class="log-empty">هنوز لاگی ثبت نشده است؛ به‌محض شروع فعالیت ربات، رویدادها اینجا به‌صورت زنده نمایش داده می‌شوند.</div>';
    } else {
      body.innerHTML = logs.map(logLineHtml).join('');
    }
    updateConsoleAutoBtn();
    if (S.logsAutoScroll) scrollConsoleBottom();
  }

  function appendLogLine(entry) {
    if (S.page !== 'bot' || S.view !== 'app') return;
    const body = document.getElementById('consoleBody');
    if (!body) return;
    const empty = body.querySelector('.log-empty');
    if (empty) empty.remove();
    body.insertAdjacentHTML('beforeend', logLineHtml(entry));
    while (body.children.length > 420) body.removeChild(body.firstElementChild);
    if (S.logsAutoScroll) scrollConsoleBottom();
  }

  function scrollConsoleBottom() {
    const body = document.getElementById('consoleBody');
    if (body) body.scrollTop = body.scrollHeight;
  }

  function updateConsoleAutoBtn() {
    const btn = document.getElementById('consoleAutoBtn');
    if (!btn) return;
    btn.innerHTML = `${icon(S.logsAutoScroll ? 'check' : 'close')} اسکرول خودکار: ${S.logsAutoScroll ? 'روشن' : 'خاموش'}`;
    btn.title = S.logsAutoScroll ? 'اسکرول خودکار به آخرین لاگ روشن است' : 'اسکرول خودکار خاموش است';
  }

  async function loadLogs() {
    try {
      const r = await api('/logs?limit=350');
      S.logs = Array.isArray(r && r.lines) ? r.lines.slice(-350) : [];
      if (S.page === 'bot') renderConsoleBody();
    } catch (_) { /* the console still receives live lines over websocket */ }
  }

  // -------------------------------------------------------------------------
  //  Settings page
  // -------------------------------------------------------------------------

  const ENV_LABELS = [
    ['PANEL_PASSWORD', 'رمز عبور پنل (اولویت همیشگی)'],
    ['SESSION_SECRET', 'کلید امضای نشست'],
    ['TS_SERVER_ADDRESS', 'آدرس سرور TeamSpeak'],
    ['TS_SERVER_PORT', 'پورت سرور TeamSpeak'],
    ['TS_SERVER_PASSWORD', 'رمز سرور TeamSpeak'],
    ['TS_ADMIN_UID', 'UID ادمین'],
    ['TS_BOT_NAME', 'نام ربات'],
    ['TS_DEFAULT_CHANNEL', 'کانال پیش‌فرض'],
    ['TS_CHANNEL_PASSWORD', 'رمز کانال پیش‌فرض'],
    ['COME_MODE', 'حالت دستور !come'],
    ['SPOTIFY_CLIENT_ID', 'Spotify Client ID'],
    ['SPOTIFY_CLIENT_SECRET', 'Spotify Client Secret'],
    ['SPOTIFY_PLAYLIST_LIMIT', 'سقف پلی‌لیست اسپاتیفای'],
  ];

  function settingsEnvCardHtml(s) {
    const env = s.envVars || {};
    return `<div class="card settings-side-span" style="padding:16px">
      <div class="card-head" style="padding:0 0 10px"><h3>${icon('terminal')} متغیرهای محیطی</h3></div>
      <div class="env-list">
        ${ENV_LABELS.map(([key, label]) => `<div class="env-item"><span style="flex:1;min-width:0">${esc(label)}</span>${env[key] ? '<span class="chip chip-green" style="height:21px;padding:0 8px;font-size:10px">تنظیم شده</span>' : '<span class="dim">تنظیم نشده</span>'}<code>${key}</code></div>`).join('')}
      </div>
      <p class="muted" style="font-size:11px;line-height:1.9;margin-top:12px">مقادیر <code>TS_*</code> و <code>SPOTIFY_*</code> فقط در اولین اجرا (وقتی تنظیمات خالی است) به‌عنوان مقدار اولیه اعمال می‌شوند؛ بعد از آن تنظیمات پنل ذخیره می‌شود. <code>PANEL_PASSWORD</code> همیشه بر رمز پنل اولویت دارد.</p>
    </div>`;
  }

  function settingsPageHtml() {
    if (S.settingsError && !S.settings) {
      return `<div class="card">${emptyState('alert', 'دریافت تنظیمات ناموفق بود', S.settingsError, `<button class="btn btn-outline btn-sm" type="button" data-act="settings-refresh">${icon('refresh')} تلاش دوباره</button>`)}</div>`;
    }
    if (!S.settings) return loadingHtml('در حال دریافت تنظیمات...');
    const s = S.settings;
    const panel = s.panel || {};
    const envLocked = !!panel.envLocked;
    const pwSource = panel.passwordSource || 'generated';
    const pwSourceText = envLocked
      ? 'از متغیر محیطی PANEL_PASSWORD'
      : (pwSource === 'file' ? 'ذخیره‌شده در فایل داده (/data/panel-password.txt)' : 'تولیدشده خودکار در اولین اجرا (در لاگ‌های سرویس چاپ شده)');
    const comeOpts = [
      ['everyone', 'همه اعضا — هر کسی با !come ربات را به کانال خودش می‌آورد'],
      ['admin', 'فقط ادمین — فقط UID ادمین می‌تواند از !come استفاده کند'],
      ['off', 'غیرفعال — دستور !come کار نمی‌کند'],
    ].map(([v, l]) => `<option value="${v}"${s.comeMode === v ? ' selected' : ''}>${l}</option>`).join('');

    return `
      <div class="page-head">
        <div><h2>تنظیمات ربات</h2><p>تغییرات پس از ذخیره، فایل‌های کانفیگ ربات را بازسازی می‌کند و ربات به‌صورت خودکار ری‌استارت می‌شود.</p></div>
        <div class="actions">
          <button class="btn btn-outline btn-sm" type="button" data-act="settings-refresh">${icon('refresh')} بازخوانی از سرور</button>
        </div>
      </div>
      <div class="settings-layout">
        <form class="card" data-form="settings" autocomplete="off" novalidate style="padding:20px">
          <div class="auth-error hidden" data-role="form-error" style="margin-bottom:16px">${icon('alert')}<span></span></div>

          <section class="settings-section">
            <div class="settings-section-head">
              <span class="ss-ic">${icon('bot')}</span>
              <div><h3>اتصال TeamSpeak و هویت ربات</h3><p>آدرس سرور، رمزها، نام ربات و UID ادمین. ربات همیشه در کانال پیش‌فرض (یا کانال پیش‌فرض سرور) وارد می‌شود.</p></div>
            </div>
            <div class="settings-section-body form-grid">
              <div class="field">
                <label>آدرس سرور TeamSpeak <span class="req">*</span></label>
                <input class="input ltr" name="tsHost" value="${esc(s.tsHost)}" placeholder="1.2.3.4 یا ts.example.com" autocomplete="off" spellcheck="false" required>
                <span class="hint">نام میزبان یا IP سرور (بدون پورت).</span>
              </div>
              <div class="field">
                <label>پورت سرور <span class="req">*</span></label>
                <input class="input ltr" name="tsPort" value="${esc(s.tsPort)}" inputmode="numeric" placeholder="9987" autocomplete="off" required>
                <span class="hint">پورت پیش‌فرض TeamSpeak ۳ برابر ۹۹۸۷ است.</span>
              </div>
              <div class="field">
                <label>رمز سرور</label>
                <input class="input ltr" type="password" name="serverPassword" value="" placeholder="${s.hasServerPassword ? 'ذخیره شده — برای تغییر مقدار جدید وارد کن' : 'سرور رمز ندارد'}" autocomplete="new-password" maxlength="100">
                ${s.hasServerPassword ? `<label class="check"><input type="checkbox" name="clearServerPassword"><span>پاک کردن رمز سرور ذخیره‌شده</span></label>` : ''}
              </div>
              <div class="field">
                <label>UID ادمین <span class="req">*</span></label>
                <input class="input ltr" name="adminUid" value="${esc(s.adminUid)}" placeholder="Unique Identifier" autocomplete="off" spellcheck="false" required>
                <span class="hint">از TeamSpeak: Settings ← Identities ← Unique Identifier یا دستور <code>!uid</code> در چت سرور.</span>
              </div>
              <div class="field">
                <label>نام ربات <span class="req">*</span></label>
                <input class="input" name="botName" value="${esc(s.botName)}" maxlength="60" placeholder="Nova" autocomplete="off" required>
                <span class="hint">نامی که در لیست کاربران TeamSpeak نمایش داده می‌شود.</span>
              </div>
              <div class="field">
                <label>کانال پیش‌فرض</label>
                <input class="input" name="defaultChannel" value="${esc(s.defaultChannel)}" maxlength="128" placeholder="خالی = کانال پیش‌فرض سرور" autocomplete="off">
                <span class="hint">ربات بعد از اتصال به این کانال منتقل می‌شود.</span>
              </div>
              <div class="field span-2">
                <label>رمز کانال پیش‌فرض</label>
                <input class="input ltr" type="password" name="channelPassword" value="" placeholder="${s.hasChannelPassword ? 'ذخیره شده — برای تغییر مقدار جدید وارد کن' : 'کانال رمز ندارد'}" autocomplete="new-password" maxlength="100">
                ${s.hasChannelPassword ? `<label class="check"><input type="checkbox" name="clearChannelPassword"><span>پاک کردن رمز کانال ذخیره‌شده</span></label>` : ''}
                <span class="hint">فقط اگر کانال پیش‌فرض رمز عبور دارد لازم است.</span>
              </div>
            </div>
          </section>

          <section class="settings-section">
            <div class="settings-section-head">
              <span class="ss-ic">${icon('volume')}</span>
              <div><h3>رفتار ربات و پخش</h3><p>نحوه کار دستور <code>!come</code> و میزان صدای اولیه ربات.</p></div>
            </div>
            <div class="settings-section-body form-grid">
              <div class="field span-2">
                <label>حالت دستور <code>!come</code></label>
                <select class="select" name="comeMode">${comeOpts}</select>
                <span class="hint">دستور <code>!come</code> در چت، ربات را به کانال فرستنده منتقل می‌کند.</span>
              </div>
              <div class="field">
                <label>صدای پیش‌فرض (۰ تا ۱۰۰)</label>
                <input class="input ltr" name="volumeDefault" value="${esc(s.volumeDefault)}" inputmode="numeric" placeholder="50" autocomplete="off">
                <span class="hint">صدای اولیه ربات بعد از هر اتصال یا ری‌استارت. از داشبورد هم قابل تغییر است.</span>
              </div>
            </div>
          </section>

          <section class="settings-section">
            <div class="settings-section-head">
              <span class="ss-ic">${icon('power')}</span>
              <div><h3>امنیت پنل مدیریت</h3><p>رمز ورود به همین پنل. فقط یک مدیر برای پنل وجود دارد.</p></div>
            </div>
            <div class="settings-section-body form-grid">
              <div class="field span-2">
                <label>منبع فعلی رمز عبور پنل</label>
                <div class="row wrap">
                  <span class="chip ${envLocked ? 'chip-green' : ''}">${icon(envLocked ? 'check' : 'info')} ${esc(pwSourceText)}</span>
                </div>
              </div>
              <div class="field span-2">
                <label>رمز جدید پنل</label>
                <input class="input ltr" type="password" name="newPanelPassword" value="" placeholder="${envLocked ? 'با متغیر PANEL_PASSWORD در Railway مدیریت می‌شود' : 'حداقل ۶ کاراکتر — خالی یعنی بدون تغییر'}" autocomplete="new-password" maxlength="128"${envLocked ? ' disabled' : ''}>
                <span class="hint">${envLocked
                  ? 'رمز پنل از متغیر محیطی <code>PANEL_PASSWORD</code> خوانده می‌شود؛ برای تغییر آن، متغیر را در تنظیمات سرویس (Railway ← Variables) ویرایش کن.'
                  : 'بعد از تغییر رمز، نشست فعلی‌ات حفظ می‌شود و ورودهای بعدی باید با رمز جدید انجام شوند.'}</span>
              </div>
            </div>
          </section>

          <section class="settings-section">
            <div class="settings-section-head">
              <span class="ss-ic">${icon('music')}</span>
              <div><h3>اسپاتیفای و محدودیت‌های کتابخانه</h3><p>پخش لینک‌های اسپاتیفای بدون هیچ کلیدی فعال است؛ کلیدها فقط برای جستجوی اسپاتیفای و API کامل لازم‌اند.</p></div>
            </div>
            <div class="settings-section-body form-grid">
              <div class="field">
                <label>Spotify Client ID (اختیاری)</label>
                <input class="input ltr" name="spotifyClientId" value="${esc(s.spotifyClientId || '')}" placeholder="Client ID" autocomplete="off" spellcheck="false" maxlength="200">
              </div>
              <div class="field">
                <label>Spotify Client Secret (اختیاری)</label>
                <input class="input ltr" type="password" name="spotifyClientSecret" value="" placeholder="${s.hasSpotifyClientSecret ? 'ذخیره شده — برای تغییر مقدار جدید وارد کن' : 'Client Secret'}" autocomplete="new-password" maxlength="200">
                ${s.hasSpotifyClientSecret ? `<label class="check"><input type="checkbox" name="clearSpotifySecret"><span>پاک کردن Client Secret ذخیره‌شده</span></label>` : ''}
              </div>
              <div class="field span-2">
                <div class="help-box">
                  ${icon('info')}
                  <div>
                    <b>پخش هوشمند اسپاتیفای:</b> ترک، آلبوم و پلی‌لیست‌های اسپاتیفای (مثل پلی‌لیست نمونه <code>4sKoBExxkkudjRour4Xe5v</code>) اول از ساندکلاد و در صورت پیدا نشدن از یوتیوب پخش می‌شوند. جستجو در تب اسپاتیفای به Client ID و Client Secret نیاز دارد.
                  </div>
                </div>
              </div>
              <div class="field">
                <label>سقف آهنگ‌های پلی‌لیست اسپاتیفای</label>
                <input class="input ltr" name="spotifyPlaylistLimit" value="${esc(s.spotifyPlaylistLimit)}" inputmode="numeric" placeholder="100" autocomplete="off">
                <span class="hint">حداکثر آهنگ‌هایی که از هر پلی‌لیست یا آلبوم اسپاتیفای وارد می‌شود (۱ تا ۳۰۰).</span>
              </div>
              <div class="field">
                <label>سقف آهنگ‌های پلی‌لیست یوتیوب و ساندکلاد</label>
                <input class="input ltr" name="playlistLimit" value="${esc(s.playlistLimit)}" inputmode="numeric" placeholder="100" autocomplete="off">
                <span class="hint">حداکثر آهنگ‌های واردشده از پلی‌لیست‌های یوتیوب یا ساندکلاد (۱ تا ۳۰۰).</span>
              </div>
              <div class="field">
                <label>تعداد نتایج جستجو</label>
                <input class="input ltr" name="searchLimit" value="${esc(s.searchLimit)}" inputmode="numeric" placeholder="12" autocomplete="off">
                <span class="hint">تعداد نتیجه‌های نمایش‌داده‌شده در صفحه جستجو (۳ تا ۲۴).</span>
              </div>
            </div>
          </section>

          <div class="save-bar">
            <div class="sb-note">${icon('info')}<span>با ذخیره تنظیمات، کانفیگ ربات بازسازی و اتصال به TeamSpeak به‌صورت خودکار دوباره برقرار می‌شود.</span></div>
            <button class="btn btn-primary btn-lg" type="submit">${icon('check')}<span>ذخیره و اعمال تنظیمات</span></button>
          </div>
        </form>
        <aside class="settings-side">
          ${settingsEnvCardHtml(s)}
          <div class="card danger-zone">
            <div class="card-head" style="padding-bottom:6px"><h3>${icon('power')} کنترل اتصال ربات</h3></div>
            <div class="dz-row">
              <div><b>اتصال مجدد ربات</b><span>کانفیگ بازسازی و ربات دوباره راه‌اندازی می‌شود.</span></div>
              <button class="btn btn-outline btn-sm" type="button" data-act="bot-reconnect">${icon('refresh')} اتصال مجدد</button>
            </div>
            <div class="dz-row">
              <div><b>قطع اتصال ربات</b><span>ربات از سرور TeamSpeak خارج می‌شود و پخش متوقف می‌شود.</span></div>
              <button class="btn btn-danger btn-sm" type="button" data-act="bot-disconnect">${icon('power')} قطع اتصال</button>
            </div>
          </div>
        </aside>
      </div>`;
  }

  async function loadSettings(force = false) {
    try {
      const r = await api('/settings');
      S.settings = (r && r.settings) || null;
      S.settingsError = '';
      if (S.page === 'settings' && (force || !S.settingsDirty)) renderPage(false);
    } catch (err) {
      S.settingsError = (err && err.message) || 'دریافت تنظیمات ناموفق بود.';
      if (!S.settings) {
        if (S.page === 'settings') renderPage(false);
      } else if (force) {
        if (S.page === 'settings') renderPage(false);
      } else {
        toast(S.settingsError, 'err');
      }
    }
  }

  async function submitSettings(form) {
    const fd = new FormData(form);
    const val = (k) => String(fd.get(k) == null ? '' : fd.get(k));
    const s = S.settings || {};
    const panel = s.panel || {};
    const envLocked = !!panel.envLocked;

    const tsHost = val('tsHost').trim();
    if (!tsHost) throw new Error('آدرس سرور TeamSpeak را وارد کن.');
    if (tsHost.length > 120 || !/^[A-Za-z0-9._:\-]+$/.test(tsHost)) throw new Error('آدرس سرور TeamSpeak معتبر نیست. نمونه: 1.2.3.4 یا ts.example.com');
    const tsPort = Number(faDigitsOnly(val('tsPort')).trim());
    if (!Number.isInteger(tsPort) || tsPort < 1 || tsPort > 65535) throw new Error('پورت سرور TeamSpeak باید عددی بین ۱ تا ۶۵۵۳۵ باشد.');

    const adminUid = val('adminUid').trim();
    if (!adminUid) throw new Error('UID ادمین را وارد کن.');
    if (adminUid.length < 4 || adminUid.length > 128 || /\s/.test(adminUid)) throw new Error('UID ادمین معتبر نیست؛ مقدار Unique Identifier را کامل کپی کن.');

    const botName = val('botName').trim();
    if (!botName) throw new Error('نام ربات را وارد کن.');
    if (botName.length > 60) throw new Error('نام ربات نباید بیشتر از ۶۰ کاراکتر باشد.');
    const defaultChannel = val('defaultChannel').trim();
    if (defaultChannel.length > 128) throw new Error('نام کانال پیش‌فرض طولانی است.');

    const comeMode = ['everyone', 'admin', 'off'].includes(val('comeMode')) ? val('comeMode') : 'admin';
    const volumeDefault = Math.round(Number(faDigitsOnly(val('volumeDefault')).trim()));
    if (!Number.isFinite(volumeDefault) || volumeDefault < 0 || volumeDefault > 100) throw new Error('صدای پیش‌فرض باید عددی بین ۰ تا ۱۰۰ باشد.');

    const intField = (name, min, max, label) => {
      const n = Math.round(Number(faDigitsOnly(val(name)).trim()));
      if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${label} باید عددی بین ${faNum(min)} تا ${faNum(max)} باشد.`);
      return n;
    };
    const spotifyPlaylistLimit = intField('spotifyPlaylistLimit', 1, 300, 'سقف آهنگ‌های پلی‌لیست اسپاتیفای');
    const playlistLimit = intField('playlistLimit', 1, 300, 'سقف آهنگ‌های پلی‌لیست');
    const searchLimit = intField('searchLimit', 3, 24, 'تعداد نتایج جستجو');

    const spotifyClientId = val('spotifyClientId').trim();
    if (spotifyClientId.length > 200) throw new Error('Spotify Client ID طولانی است.');

    const newPanelPassword = val('newPanelPassword');
    if (newPanelPassword) {
      if (envLocked) throw new Error('رمز پنل از طریق متغیر محیطی PANEL_PASSWORD تعیین شده و از اینجا قابل تغییر نیست.');
      if (newPanelPassword.length < 6) throw new Error('رمز جدید پنل باید حداقل ۶ کاراکتر باشد.');
      if (newPanelPassword.length > 128) throw new Error('رمز جدید پنل طولانی است.');
    }

    const body = {
      tsHost, tsPort, adminUid, botName, defaultChannel, comeMode, volumeDefault,
      spotifyClientId, spotifyPlaylistLimit, playlistLimit, searchLimit,
    };

    if (fd.get('clearServerPassword')) body.serverPassword = '';
    else { const p = val('serverPassword'); if (p) body.serverPassword = p; }
    if (fd.get('clearChannelPassword')) body.channelPassword = '';
    else { const p = val('channelPassword'); if (p) body.channelPassword = p; }
    if (fd.get('clearSpotifySecret')) body.spotifyClientSecret = '';
    else { const p = val('spotifyClientSecret').trim(); if (p) body.spotifyClientSecret = p; }
    if (newPanelPassword) body.newPanelPassword = newPanelPassword;

    const r = await api('/settings', { method: 'PUT', body });
    if (r && r.settings) S.settings = r.settings;
    S.settingsDirty = false;
    toast('تنظیمات ذخیره شد؛ ربات در حال راه‌اندازی مجدد و اتصال به سرور است...', 'ok', 5200);
    if (S.page === 'settings') renderPage(false);
    fetchStatus();
  }

  // -------------------------------------------------------------------------
  //  Modals: radio, playlists, import, playlist picker
  // -------------------------------------------------------------------------

  function openRadioModal(station) {
    const editing = !!(station && station.slug);
    openModal(`
      ${modalHead(editing ? 'ویرایش رادیو دلخواه' : 'افزودن رادیو دلخواه', editing ? 'edit' : 'radio-add')}
      <form data-form="radio" data-slug="${esc(editing ? station.slug : '')}" autocomplete="off" novalidate>
        <div class="modal-body">
          <div class="auth-error hidden" data-role="form-error">${icon('alert')}<span></span></div>
          <p>نام و لینک پخش مستقیم رادیو را وارد کن. این رادیو در کنار ۸ ایستگاه ثابت رادیوکس در صفحه رادیو نمایش داده می‌شود.</p>
          <div class="field">
            <label>نام رادیو <span class="req">*</span></label>
            <input class="input" name="name" maxlength="60" value="${esc(editing ? station.name : '')}" placeholder="مثلاً رادیو سنتی" required autofocus>
          </div>
          <div class="field">
            <label>توضیح کوتاه (اختیاری)</label>
            <input class="input" name="label" maxlength="80" value="${esc(editing ? (station.label || '') : '')}" placeholder="مثلاً موسیقی سنتی و فولکلور">
          </div>
          <div class="field">
            <label>لینک پخش مستقیم (stream) <span class="req">*</span></label>
            <input class="input ltr" name="stream" maxlength="500" value="${esc(editing ? (station.stream || '') : '')}" placeholder="https://example.com/stream.mp3" autocomplete="off" spellcheck="false" required>
            <span class="hint">لینک باید مستقیم به جریان صوتی (MP3، AAC، OGG یا HLS با پسوند m3u8) اشاره کند.</span>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-outline" type="button" data-act="modal-close">انصراف</button>
          <button class="btn btn-primary" type="submit">${icon('check')}<span>${editing ? 'ذخیره تغییرات' : 'افزودن رادیو'}</span></button>
        </div>
      </form>`);
  }

  async function submitRadioForm(form) {
    const slug = form.dataset.slug || '';
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    const label = String(fd.get('label') || '').trim();
    const stream = String(fd.get('stream') || '').trim();
    if (!name) throw new Error('نام رادیو را وارد کن.');
    if (name.length > 60) throw new Error('نام رادیو نباید بیشتر از ۶۰ کاراکتر باشد.');
    if (label.length > 80) throw new Error('توضیح کوتاه رادیو طولانی است.');
    if (!/^https?:\/\/\S+$/i.test(stream)) throw new Error('لینک پخش رادیو باید با http:// یا https:// شروع شود و فاصله نداشته باشد.');
    const body = { name, label, stream };
    if (slug) await api('/radio/' + encodeURIComponent(slug), { method: 'PUT', body });
    else await api('/radio', { method: 'POST', body });
    closeModal();
    toast(slug ? 'رادیو ویرایش شد.' : 'رادیوی جدید اضافه شد.', 'ok');
    await loadRadios();
  }

  function confirmDeleteRadio(slug) {
    const st = (S.radios || []).find((x) => x.slug === slug);
    if (!st) return;
    if (st.builtin) { toast('رادیوهای پیش‌فرض radiox قابل حذف یا ویرایش نیستند.', 'warn'); return; }
    confirmDialog({
      title: 'حذف رادیو',
      text: `رادیوی <b>«${esc(st.name || slug)}»</b> برای همیشه از لیست رادیوهای دلخواه حذف می‌شود. رادیوهای ثابت رادیوکس دست‌نخورده می‌مانند.`,
      confirmText: 'حذف رادیو',
      danger: true,
      iconName: 'trash',
      onConfirm: async () => {
        await api('/radio/' + encodeURIComponent(slug), { method: 'DELETE' });
        toast('رادیو حذف شد.', 'ok');
        await loadRadios();
      },
    });
  }

  function openPlaylistFormModal(pl) {
    const editing = !!(pl && pl.id);
    openModal(`
      ${modalHead(editing ? 'ویرایش پلی‌لیست' : 'ساخت پلی‌لیست جدید', editing ? 'edit' : 'plus')}
      <form data-form="playlist-form" data-id="${esc(editing ? pl.id : '')}" autocomplete="off" novalidate>
        <div class="modal-body">
          <div class="auth-error hidden" data-role="form-error">${icon('alert')}<span></span></div>
          <div class="field">
            <label>نام پلی‌لیست <span class="req">*</span></label>
            <input class="input" name="name" maxlength="80" value="${esc(editing ? (pl.name || '') : '')}" placeholder="مثلاً آهنگ‌های شبانه" required autofocus>
          </div>
          <div class="field">
            <label>توضیح (اختیاری)</label>
            <textarea class="textarea" name="description" maxlength="300" placeholder="یک توضیح کوتاه درباره این پلی‌لیست...">${esc(editing ? (pl.description || '') : '')}</textarea>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-outline" type="button" data-act="modal-close">انصراف</button>
          <button class="btn btn-primary" type="submit">${icon('check')}<span>${editing ? 'ذخیره تغییرات' : 'ساخت پلی‌لیست'}</span></button>
        </div>
      </form>`);
  }

  async function submitPlaylistForm(form) {
    const id = form.dataset.id || '';
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    const description = String(fd.get('description') || '').trim();
    if (!name) throw new Error('نام پلی‌لیست را وارد کن.');
    if (name.length > 80) throw new Error('نام پلی‌لیست نباید بیشتر از ۸۰ کاراکتر باشد.');
    if (description.length > 300) throw new Error('توضیح پلی‌لیست نباید بیشتر از ۳۰۰ کاراکتر باشد.');
    if (id) {
      const r = await api('/playlists/' + encodeURIComponent(id), { method: 'PUT', body: { name, description } });
      closeModal();
      toast('مشخصات پلی‌لیست ویرایش شد.', 'ok');
      if (S.playlist && S.playlist.id === id) {
        S.playlist.name = (r && r.playlist && r.playlist.name) || name;
        S.playlist.description = (r && r.playlist && r.playlist.description) || description;
        if (S.page === 'playlists' && S.param === id) renderPage(false);
      }
      await loadPlaylists(true);
      return;
    }
    const r = await api('/playlists', { method: 'POST', body: { name, description } });
    closeModal();
    toast('پلی‌لیست جدید ساخته شد؛ حالا از جستجو آهنگ به آن اضافه کن.', 'ok', 4500);
    await loadPlaylists(true);
    const newId = r && r.playlist && r.playlist.id;
    if (newId && S.page === 'playlists') {
      if (S.param !== newId) goTo('playlists', newId);
    } else if (S.page === 'playlists' && !S.param) {
      updatePlGrid();
    }
  }

  function openImportPlaylistModal() {
    openModal(`
      ${modalHead('ورود پلی‌لیست از لینک', 'import')}
      <form data-form="playlist-import" autocomplete="off" novalidate>
        <div class="modal-body">
          <div class="auth-error hidden" data-role="form-error">${icon('alert')}<span></span></div>
          <p>لینک پلی‌لیست، آلبوم یا ست <b>اسپاتیفای</b>، <b>یوتیوب</b> یا <b>ساندکلاد</b> را وارد کن؛ آهنگ‌ها پیدا و به‌صورت یک پلی‌لیست در پنل ذخیره می‌شوند.</p>
          <div class="field">
            <label>لینک پلی‌لیست <span class="req">*</span></label>
            <input class="input ltr" name="url" placeholder="https://open.spotify.com/playlist/..." autocomplete="off" spellcheck="false" required autofocus>
          </div>
          <button class="chip chip-btn" type="button" data-act="fill-sample-spotify" style="align-self:flex-start">${icon('music')} استفاده از پلی‌لیست نمونه اسپاتیفای</button>
          <div class="field">
            <label>نام پلی‌لیست (اختیاری)</label>
            <input class="input" name="name" maxlength="80" placeholder="خالی = نام اصلی پلی‌لیست">
          </div>
          <div class="help-box" data-role="import-status">
            ${icon('info')}
            <div>مرحله تبدیل ممکن است کمی طول بکشد؛ برای پلی‌لیست‌های بزرگ اسپاتیفای تا حدود <b>۲ دقیقه</b> زمان لازم است. تا پایان کار صبر کن و پنجره را نبند.</div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-outline" type="button" data-act="modal-close">انصراف</button>
          <button class="btn btn-primary" type="submit">${icon('import')}<span>ورود پلی‌لیست</span></button>
        </div>
      </form>`);
  }

  async function submitPlaylistImport(form) {
    const fd = new FormData(form);
    const url = String(fd.get('url') || '').trim();
    const name = String(fd.get('name') || '').trim();
    if (!url) throw new Error('لینک پلی‌لیست را وارد کن.');
    if (!/^https?:\/\/\S+$/i.test(url) && !/^spotify:/i.test(url)) throw new Error('لینک پلی‌لیست معتبر نیست؛ آدرس کامل را با https:// وارد کن.');
    if (name.length > 80) throw new Error('نام پلی‌لیست نباید بیشتر از ۸۰ کاراکتر باشد.');
    const statusEl = form.querySelector('[data-role="import-status"] > div');
    const baseHtml = statusEl ? statusEl.innerHTML : '';
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (!statusEl) return;
      const sec = Math.max(1, Math.floor((Date.now() - startedAt) / 1000));
      statusEl.innerHTML = `<b>در حال دریافت و تبدیل آهنگ‌های پلی‌لیست...</b> (${faNum(sec)} ثانیه گذشته) برای پلی‌لیست‌های بزرگ اسپاتیفای این مرحله ممکن است تا ۲ دقیقه طول بکشد؛ لطفاً صبر کن و پنجره را نبند.`;
    }, 1000);
    try {
      const body = { url };
      if (name) body.name = name;
      const r = await api('/playlists/import', { method: 'POST', body });
      clearInterval(timer);
      const plName = (r && r.playlist && r.playlist.name) || name || 'پلی‌لیست جدید';
      const imported = (r && r.imported) || 0;
      closeModal();
      toast(`پلی‌لیست «${plName}» با ${faNum(imported)} آهنگ وارد شد.`, 'ok', 5600);
      await loadPlaylists(true);
      const newId = r && r.playlistId;
      if (newId && S.page === 'playlists') {
        if (S.param === newId) loadPlaylist(newId, true);
        else goTo('playlists', newId);
      }
    } catch (err) {
      clearInterval(timer);
      if (statusEl) statusEl.innerHTML = baseHtml;
      throw err;
    }
  }

  function findItem(kind, idx) {
    const i = Number(idx);
    if (!Number.isInteger(i) || i < 0) return null;
    switch (kind) {
      case 'track': return S.search.results[i] || null;
      case 'like': return S.library.likes[i] || null;
      case 'hist': return S.library.history[i] || null;
      case 'pl': return (S.playlist && Array.isArray(S.playlist.items) && S.playlist.items[i]) || null;
      default: return null;
    }
  }

  function payloadForItem(item) {
    if (!item) return null;
    const c = cleanItem(item);
    if (!c) return null;
    if (item.radioSlug || item.source === 'radio') {
      const slug = String(item.radioSlug || item.slug || (item.id && String(item.id).startsWith('radio:') ? String(item.id).slice(6) : '') || '').trim();
      if (slug) {
        return {
          source: 'radio', radioSlug: slug, slug,
          url: c.url || '', title: c.title || slug, artist: c.artist || '', art: c.art || '', duration: 0,
        };
      }
    }
    if (!c.url) return null;
    return c;
  }

  function showModalFormError(message) {
    const el = modalRoot.querySelector('[data-role="form-error"]');
    if (!el) { toast(message, 'err'); return; }
    const span = el.querySelector('span');
    if (span) span.textContent = String(message || 'خطایی رخ داد.');
    else el.textContent = String(message || 'خطایی رخ داد.');
    el.classList.remove('hidden');
  }

  async function openPlaylistPicker(kind, idx, btn) {
    const item = findItem(kind, idx);
    if (!item) { toast('آیتم مورد نظر پیدا نشد؛ صفحه را تازه‌سازی کن.', 'warn'); return; }
    const payload = payloadForItem(item);
    if (!payload) { toast('اطلاعات این آهنگ کامل نیست و قابل ذخیره در پلی‌لیست نیست.', 'warn'); return; }
    await withBusy(btn, async () => {
      try {
        const r = await api('/playlists');
        S.playlists = Array.isArray(r && r.playlists) ? r.playlists : [];
      } catch (err) {
        toast((err && err.message) || 'دریافت پلی‌لیست‌ها ناموفق بود.', 'err');
        return;
      }
      S.pickerItem = payload;
      const list = S.playlists || [];
      const pickerHtml = list.length
        ? `<div class="picker-list">${list.map((p) => `<button class="picker-item" type="button" data-act="picker-choose" data-id="${esc(p.id)}"><span class="pi-ic">${icon('queue')}</span><span style="min-width:0"><b>${esc(p.name || 'پلی‌لیست')}</b><span>${faNum(p.count || 0)} آهنگ</span></span><span class="pi-plus">${icon('plus')}</span></button>`).join('')}</div>`
        : '<p class="muted" style="font-size:12px;text-align:center;padding:4px 0">هنوز پلی‌لیستی نداری؛ از بخش پایین یک پلی‌لیست جدید بساز.</p>';
      openModal(`
        ${modalHead('افزودن به پلی‌لیست', 'plus')}
        <div class="modal-body">
          <div class="auth-error hidden" data-role="form-error">${icon('alert')}<span></span></div>
          <div class="modal-track">
            ${artHtml(payload.art, '', payload.source === 'radio' ? 'radio' : 'music', payload.title || '')}
            <div style="min-width:0"><b>${esc(payload.title || 'بدون عنوان')}</b><span>${esc(payload.artist || srcLabel(payload.source) || '')}</span></div>
          </div>
          <div class="field-label" style="margin-bottom:-4px">انتخاب از پلی‌لیست‌های موجود</div>
          ${pickerHtml}
          <div class="divider-or">یا پلی‌لیست جدید بساز</div>
          <form data-form="picker-new" autocomplete="off" novalidate style="display:flex;flex-direction:column;gap:10px">
            <div class="auth-error hidden" data-role="form-error">${icon('alert')}<span></span></div>
            <div class="row" style="gap:8px;align-items:stretch">
              <input class="input" name="name" maxlength="80" placeholder="نام پلی‌لیست جدید" required style="flex:1">
              <button class="btn btn-primary" type="submit">${icon('plus')}<span>ساخت و افزودن</span></button>
            </div>
          </form>
        </div>
        <div class="modal-foot"><button class="btn btn-outline" type="button" data-act="modal-close">بستن</button></div>`);
    });
  }

  async function refreshPlaylistViews() {
    await loadPlaylists(true);
    if (S.page === 'playlists' && S.param) await loadPlaylist(S.param, true);
  }

  async function choosePlaylistForItem(id, btn) {
    const item = S.pickerItem;
    if (!item) { closeModal(); return; }
    await withBusy(btn, async () => {
      try {
        const r = await api('/playlists/' + encodeURIComponent(id) + '/items', { method: 'POST', body: { item } });
        const pl = (S.playlists || []).find((p) => p.id === id);
        S.pickerItem = null;
        closeModal();
        toast(`«${item.title || 'آهنگ'}» به پلی‌لیست «${(pl && pl.name) || 'انتخاب‌شده'}» اضافه شد${r && r.skipped ? ' (موارد تکراری نادیده گرفته شد)' : ''}.`, 'ok', 4200);
        await refreshPlaylistViews();
      } catch (err) {
        const msg = (err && err.message) || 'افزودن به پلی‌لیست ناموفق بود.';
        showModalFormError(msg);
        toast(msg, 'err');
      }
    });
  }

  async function submitPickerNew(form) {
    const item = S.pickerItem;
    if (!item) throw new Error('آیتم انتخاب‌شده در دسترس نیست؛ پنجره را ببند و دوباره تلاش کن.');
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    if (!name) throw new Error('نام پلی‌لیست جدید را وارد کن.');
    if (name.length > 80) throw new Error('نام پلی‌لیست نباید بیشتر از ۸۰ کاراکتر باشد.');
    let pid = form.dataset.createdId || '';
    if (!pid) {
      const r = await api('/playlists', { method: 'POST', body: { name, description: '' } });
      pid = (r && r.playlist && r.playlist.id) || '';
      if (!pid) throw new Error('ساخت پلی‌لیست ناموفق بود.');
      form.dataset.createdId = pid;
    }
    await api('/playlists/' + encodeURIComponent(pid) + '/items', { method: 'POST', body: { item } });
    S.pickerItem = null;
    closeModal();
    toast(`پلی‌لیست «${name}» ساخته شد و آهنگ به آن اضافه شد.`, 'ok', 4200);
    await refreshPlaylistViews();
  }

  async function removePlaylistItem(idx, btn) {
    const pl = S.playlist;
    const i = Number(idx);
    if (!pl || !pl.id || !Number.isInteger(i)) return;
    await withBusy(btn, async () => {
      try {
        const r = await api('/playlists/' + encodeURIComponent(pl.id) + '/items/' + i, { method: 'DELETE' });
        if (Array.isArray(pl.items)) pl.items.splice(i, 1);
        if (r && r.playlist) {
          pl.count = r.playlist.count;
          pl.duration = r.playlist.duration;
          pl.updatedAt = r.playlist.updatedAt;
          pl.art = r.playlist.art;
        }
        toast('آهنگ از پلی‌لیست حذف شد.', 'ok', 2600);
        if (S.page === 'playlists' && S.param === pl.id) renderPage(false);
        await loadPlaylists(true);
      } catch (err) {
        toast((err && err.message) || 'حذف آهنگ از پلی‌لیست ناموفق بود.', 'err');
      }
    });
  }

  // -------------------------------------------------------------------------
  //  Action helpers
  // -------------------------------------------------------------------------

  async function withBusy(btn, fn) {
    let restore = null;
    if (btn && btn.tagName === 'BUTTON' && !btn.disabled) {
      const isBtn = btn.classList.contains('btn');
      btn.disabled = true;
      if (isBtn) btn.classList.add('is-busy');
      else btn.style.opacity = '0.5';
      restore = () => {
        btn.disabled = false;
        if (isBtn) btn.classList.remove('is-busy');
        else btn.style.opacity = '';
      };
    }
    try { return await fn(); } finally { if (restore) restore(); }
  }

  function fetchStatusSoon(delay = 400) {
    setTimeout(() => { fetchStatus(); }, delay);
  }

  function botConnected() {
    return !!(S.status && S.status.bot && S.status.bot.connected);
  }

  function requireConnected() {
    if (!S.status) return true; // no status yet: let the server decide
    if (botConnected()) return true;
    const bot = S.status.bot || {};
    if (bot.phase === 'not_configured') {
      toast('ربات هنوز پیکربندی نشده است؛ ابتدا تنظیمات سرور TeamSpeak را کامل کن.', 'warn', 4200);
    } else if (bot.manualOffline) {
      toast('ربات به‌صورت دستی قطع شده است؛ ابتدا از صفحه ربات آن را دوباره وصل کن.', 'warn', 4200);
    } else if (bot.connecting || bot.phase === 'starting' || bot.phase === 'restarting') {
      toast('ربات در حال اتصال به سرور TeamSpeak است؛ چند لحظه دیگر دوباره تلاش کن.', 'warn', 3800);
    } else {
      toast('ربات در حال حاضر به سرور TeamSpeak متصل نیست؛ وضعیت اتصال را در صفحه ربات بررسی کن.', 'warn', 4200);
    }
    return false;
  }

  const controlLocks = Object.create(null);

  async function controlAction(btn) {
    const control = btn.dataset.control || '';
    if (!['pause', 'resume', 'stop', 'next', 'previous', 'repeat', 'random'].includes(control)) return;
    if (!requireConnected()) return;
    const rawValue = btn.dataset.value;
    const lockKey = control + ':' + (rawValue || '');
    const now = Date.now();
    if (controlLocks[lockKey] && now - controlLocks[lockKey] < 700) return;
    controlLocks[lockKey] = now;
    let body = {};
    if (control === 'random') body = { value: rawValue === 'true' };
    else if (control === 'repeat') body = { value: ['off', 'one', 'all'].includes(rawValue) ? rawValue : 'off' };
    try {
      await api('/control/' + control, { method: 'POST', body });
      if (control === 'repeat') toast(`حالت تکرار: ${REPEAT_LABEL[body.value] || body.value}`, 'info', 2000);
      else if (control === 'random') toast(body.value ? 'پخش تصادفی روشن شد.' : 'پخش تصادفی خاموش شد.', 'info', 2000);
      fetchStatusSoon(250);
    } catch (err) {
      delete controlLocks[lockKey];
      toast((err && err.message) || 'دستور کنترل ناموفق بود.', 'err', 5000);
    }
  }

  async function reconnectBot(btn) {
    await withBusy(btn, async () => {
      try {
        await api('/bot/restart', { method: 'POST' });
        toast('ربات در حال راه‌اندازی مجدد و اتصال به سرور TeamSpeak است...', 'ok', 4200);
        fetchStatusSoon(600);
        fetchStatusSoon(2200);
      } catch (err) {
        toast((err && err.message) || 'اتصال مجدد ربات ناموفق بود.', 'err', 5200);
      }
    });
  }

  function confirmDisconnect() {
    const bot = S.status && S.status.bot;
    if (!bot || bot.phase === 'not_configured') {
      toast('ربات هنوز پیکربندی نشده است.', 'warn');
      return;
    }
    if (bot.manualOffline) {
      toast('ربات از قبل به‌صورت دستی قطع شده است.', 'info', 2800);
      return;
    }
    confirmDialog({
      title: 'قطع اتصال ربات',
      danger: true,
      iconName: 'power',
      confirmText: 'قطع اتصال',
      text: 'ربات از سرور TeamSpeak خارج می‌شود و پخش متوقف خواهد شد. تا وقتی دوباره دکمه «اتصال مجدد» را نزنی، ربات به‌صورت خودکار وصل نمی‌شود.',
      onConfirm: async () => {
        await api('/bot/disconnect', { method: 'POST' });
        toast('ربات از سرور TeamSpeak قطع شد.', 'ok', 3200);
        fetchStatusSoon(300);
        fetchStatusSoon(1200);
      },
    });
  }

  async function playItem(item, btn) {
    const payload = payloadForItem(item);
    if (!payload) { toast('این آهنگ لینک پخش معتبری ندارد.', 'warn'); return; }
    if (!requireConnected()) return;
    await withBusy(btn, async () => {
      try {
        await api('/play/track', { method: 'POST', body: { item: payload } });
        toast(`«${payload.title || 'آهنگ'}» به پخش ارسال شد.`, 'ok', 2600);
        fetchStatusSoon(500);
        fetchStatusSoon(1800);
      } catch (err) {
        toast((err && err.message) || 'پخش آهنگ ناموفق بود.', 'err', 5200);
      }
    });
  }

  async function queueAdd(item, btn) {
    const payload = payloadForItem(item);
    if (!payload) { toast('این آهنگ لینک پخش معتبری ندارد.', 'warn'); return; }
    if (!requireConnected()) return;
    await withBusy(btn, async () => {
      try {
        await api('/queue/add', { method: 'POST', body: { item: payload } });
        toast(`«${payload.title || 'آهنگ'}» به صف پخش اضافه شد.`, 'ok', 2800);
        fetchStatusSoon(500);
      } catch (err) {
        toast((err && err.message) || 'افزودن به صف پخش ناموفق بود.', 'err', 5000);
      }
    });
  }

  async function toggleLike(item, btn) {
    const payload = cleanItem(item);
    if (!payload) return;
    await withBusy(btn, async () => {
      try {
        const r = await api('/library/likes/toggle', { method: 'POST', body: { item: payload } });
        const L = S.library;
        if (r && r.liked) {
          const added = (r && r.item) || payload;
          if (!L.likes.some((x) => sameTrackLocal(x, added) || sameTrackLocal(x, payload))) L.likes.unshift(added);
        } else {
          L.likes = L.likes.filter((x) => !sameTrackLocal(x, payload) && !(r && r.removed && x.id === r.removed));
        }
        if (S.status && S.status.stats) S.status.stats.likes = L.likes.length;
        toast(r && r.liked ? 'به علاقه‌مندی‌ها اضافه شد.' : 'از علاقه‌مندی‌ها حذف شد.', r && r.liked ? 'ok' : 'info', 2400);
        if (S.page === 'search') renderSearchArea();
        else if (S.page === 'library') {
          if (L.tab === 'likes') renderPage(false);
          else loadLibrary();
        } else if (S.page === 'playlists' && S.param) renderPage(false);
      } catch (err) {
        toast((err && err.message) || 'ذخیره علاقه‌مندی ناموفق بود.', 'err', 4600);
      }
    });
  }

  async function playRadioBySlug(slug, btn) {
    if (!slug) return;
    if (!requireConnected()) return;
    const st = (S.radios || []).find((x) => x.slug === slug);
    await withBusy(btn, async () => {
      try {
        await api('/radio/play', { method: 'POST', body: { slug } });
        toast(`رادیوی «${(st && st.name) || slug}» در حال پخش زنده است.`, 'ok', 3000);
        fetchStatusSoon(500);
        fetchStatusSoon(1800);
      } catch (err) {
        toast((err && err.message) || 'پخش رادیو ناموفق بود.', 'err', 5200);
      }
    });
  }

  async function playPlaylistById(id, btn) {
    if (!id) return;
    if (!requireConnected()) return;
    await withBusy(btn, async () => {
      try {
        const r = await api('/playlists/' + encodeURIComponent(id) + '/play', { method: 'POST', body: {} });
        const n = (r && r.playing) || 0;
        toast(`پخش پلی‌لیست شروع شد${n ? ` (${faNum(n)} آهنگ)` : ''}.`, 'ok', 3400);
        fetchStatusSoon(600);
        fetchStatusSoon(2200);
      } catch (err) {
        toast((err && err.message) || 'پخش پلی‌لیست ناموفق بود.', 'err', 5200);
      }
    });
  }

  async function queuePlaylistById(id, btn) {
    if (!id) return;
    if (!requireConnected()) return;
    await withBusy(btn, async () => {
      try {
        const r = await api('/playlists/' + encodeURIComponent(id) + '/queue', { method: 'POST', body: {} });
        const n = (r && r.queued) || 0;
        toast(`آهنگ‌های پلی‌لیست به صف پخش اضافه شد${n ? ` (${faNum(n)} آهنگ)` : ''}.`, 'ok', 3400);
        fetchStatusSoon(600);
      } catch (err) {
        toast((err && err.message) || 'افزودن پلی‌لیست به صف ناموفق بود.', 'err', 5200);
      }
    });
  }

  function confirmDeletePlaylist(id) {
    if (!id) return;
    const pl = (S.playlist && S.playlist.id === id) ? S.playlist : ((S.playlists || []).find((p) => p.id === id) || null);
    const name = (pl && pl.name) || 'این پلی‌لیست';
    confirmDialog({
      title: 'حذف پلی‌لیست',
      danger: true,
      iconName: 'trash',
      confirmText: 'حذف پلی‌لیست',
      text: `پلی‌لیست <b>«${esc(name)}»</b> و همه آهنگ‌های داخل آن برای همیشه حذف می‌شوند. فایل‌های اصلی روی ساندکلاد یا یوتیوب دست‌نخورده می‌مانند.`,
      onConfirm: async () => {
        await api('/playlists/' + encodeURIComponent(id), { method: 'DELETE' });
        S.playlists = (S.playlists || []).filter((p) => p.id !== id);
        if (S.playlist && S.playlist.id === id) S.playlist = null;
        toast('پلی‌لیست حذف شد.', 'ok', 2800);
        if (S.page === 'playlists' && S.param === id) {
          goTo('playlists');
          return;
        }
        await loadPlaylists(true);
      },
    });
  }

  function confirmClearHistory() {
    confirmDialog({
      title: 'پاک کردن تاریخچه پخش',
      danger: true,
      iconName: 'trash',
      confirmText: 'پاک کردن تاریخچه',
      text: 'همه آهنگ‌های ثبت‌شده در تاریخچه پخش حذف می‌شوند. علاقه‌مندی‌ها، پلی‌لیست‌ها و آمار کلی دست‌نخورده می‌مانند. این کار قابل بازگشت نیست.',
      onConfirm: async () => {
        await api('/library/history', { method: 'DELETE' });
        toast('تاریخچه پخش پاک شد.', 'ok', 2800);
        await loadLibrary();
      },
    });
  }

  function setSearchSource(src) {
    if (!['soundcloud', 'youtube', 'spotify'].includes(src)) return;
    if (S.search.source === src) return;
    S.search.source = src;
    S.search.results = [];
    S.search.error = '';
    S.search.needsCredentials = false;
    S.search.searched = false;
    S.search.loading = false;
    S.search.seq += 1; // invalidate any in-flight search
    renderSearchArea();
  }

  function fillSampleSpotify() {
    const input = modalRoot.querySelector('input[name="url"]');
    if (!input) return;
    input.value = SAMPLE_SPOTIFY_PLAYLIST;
    try { input.focus(); input.setSelectionRange(0, input.value.length); } catch (_) { /* ignore */ }
  }

  function refreshCurrentPage() {
    switch (S.page) {
      case 'home': fetchStatus(); break;
      case 'search': if (S.search.q && S.search.searched && !S.search.loading) runSearch(); else renderPage(false); break;
      case 'radio': loadRadios(); break;
      case 'playlists': if (S.param) loadPlaylist(S.param); else loadPlaylists(); break;
      case 'library': loadLibrary(); break;
      case 'bot': fetchStatus(); loadLogs(); break;
      case 'settings': S.settingsDirty = false; S.settingsError = ''; loadSettings(true); break;
      default: break;
    }
  }

  async function doLogout() {
    try { await api('/auth/logout', { method: 'POST' }); } catch (_) { /* cookie might already be gone */ }
    stopWS();
    stopRadioPolling();
    closeModal();
    closeMobileNav();
    const version = (S.me && S.me.version) || '1.0.0';
    const envPanelPassword = !!(S.me && S.me.envPanelPassword);
    S.me = { authed: false, setupDone: false, version, envPanelPassword };
    S.status = null;
    S.logs = [];
    S.logsAutoScroll = true;
    S.page = 'home';
    S.param = null;
    S.radios = null;
    S.radioError = '';
    S.playlists = null;
    S.plError = '';
    S.playlist = null;
    S.playlistError = '';
    S.pickerItem = null;
    S.settings = null;
    S.settingsError = '';
    S.settingsDirty = false;
    S.library = { tab: 'likes', likes: [], history: [], stats: null, counts: null, loaded: false, loading: false, error: '' };
    S.search = { source: 'soundcloud', q: '', sort: 'relevance', results: [], loading: false, error: '', needsCredentials: false, searched: false, seq: 0 };
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) { /* ignore */ }
    renderLogin('');
    toast('از حساب خارج شدی.', 'info', 2600);
  }

  // -------------------------------------------------------------------------
  //  Confirm helper, password toggle, playlist loading, page entry
  // -------------------------------------------------------------------------

  async function runConfirm(btn) {
    const fn = S.confirmAction;
    if (typeof fn !== 'function') { closeModal(); return; }
    if (btn.dataset.running === '1') return;
    btn.dataset.running = '1';
    const html = btn.innerHTML;
    btn.classList.add('is-busy');
    btn.disabled = true;
    try {
      await fn();
      S.confirmAction = null;
      closeModal();
    } catch (err) {
      btn.classList.remove('is-busy');
      btn.disabled = false;
      btn.innerHTML = html;
      btn.dataset.running = '';
      toast((err && err.message) || 'عملیات ناموفق بود.', 'err', 5000);
    }
  }

  function togglePassword(btn) {
    const wrap = btn.closest('.input-wrap');
    const input = wrap && wrap.querySelector('input');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.innerHTML = icon(show ? 'eye-off' : 'eye');
    btn.setAttribute('aria-label', show ? 'پنهان کردن رمز' : 'نمایش رمز');
    try { input.focus(); } catch (_) { /* ignore */ }
  }

  async function loadPlaylists(silent = false) {
    if (!silent) {
      S.plError = '';
      if (S.playlists === null && S.page === 'playlists' && !S.param) updatePlGrid();
    }
    try {
      const r = await api('/playlists');
      S.playlists = Array.isArray(r && r.playlists) ? r.playlists : [];
      S.plError = '';
      if (S.page === 'playlists' && !S.param) updatePlGrid();
    } catch (err) {
      if (!silent) {
        S.plError = (err && err.message) || 'دریافت پلی‌لیست‌ها ناموفق بود.';
        if (S.page === 'playlists' && !S.param) updatePlGrid();
        toast(S.plError, 'err', 4600);
      }
    }
  }

  async function loadPlaylist(id, silent = false) {
    const want = String(id || '');
    if (!want) return;
    const changed = !S.playlist || S.playlist.id !== want;
    if (changed) {
      S.playlist = null;
      S.playlistError = '';
      if (S.page === 'playlists' && S.param === want && !silent) renderPage(false);
    }
    try {
      const r = await api('/playlists/' + encodeURIComponent(want));
      if (S.page !== 'playlists' || S.param !== want) return;
      S.playlist = (r && r.playlist) || null;
      S.playlistError = '';
      renderPage(false);
    } catch (err) {
      if (S.page !== 'playlists' || S.param !== want) return;
      const msg = (err && err.message) || 'دریافت پلی‌لیست ناموفق بود.';
      if (S.playlist && S.playlist.id === want) {
        if (!silent) toast(msg, 'err', 4600);
        return;
      }
      S.playlistError = msg;
      renderPage(false);
    }
  }

  function onEnterPage() {
    if (S.view !== 'app') return;
    updateTopbar();
    updateSideMini();
    switch (S.page) {
      case 'home':
        fetchStatus();
        break;
      case 'search':
        break;
      case 'radio':
        S.lastRadioKey = '';
        loadRadios(S.radios !== null);
        startRadioPolling();
        break;
      case 'playlists':
        if (S.param) {
          if (S.playlists === null) loadPlaylists(true);
          loadPlaylist(S.param);
        } else {
          loadPlaylists();
        }
        break;
      case 'library':
        loadLibrary();
        break;
      case 'bot':
        fetchStatus();
        loadLogs();
        break;
      case 'settings':
        S.settingsDirty = false;
        loadSettings();
        break;
      default:
        break;
    }
  }

  // -------------------------------------------------------------------------
  //  Volume / seek commits (sliders)
  // -------------------------------------------------------------------------

  let volCommitTimer = null;
  let volReleaseTimer = null;
  let seekReleaseTimer = null;
  let volInFlight = false;
  let volPending = null;

  async function commitVolume(v) {
    const val = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    if (!requireConnected()) { fetchStatusSoon(500); return; }
    if (volInFlight) { volPending = val; return; }
    volInFlight = true;
    try {
      await api('/control/volume', { method: 'POST', body: { value: val } });
    } catch (err) {
      toast((err && err.message) || 'تغییر میزان صدا ناموفق بود.', 'err', 4500);
      fetchStatusSoon(400);
    } finally {
      volInFlight = false;
      if (volPending !== null) {
        const next = volPending;
        volPending = null;
        commitVolume(next);
      }
    }
  }

  // -------------------------------------------------------------------------
  //  Global event handlers
  // -------------------------------------------------------------------------

  async function onClick(ev) {
    const target = ev.target;
    if (target && target.classList && target.classList.contains('modal-overlay')) {
      closeModal();
      return;
    }
    const el = target && target.closest ? target.closest('[data-act]') : null;
    if (!el) return;
    const act = el.dataset.act;
    switch (act) {
      case 'modal-close':
        closeModal();
        break;
      case 'confirm-ok':
        runConfirm(el);
        break;
      case 'logout':
        doLogout();
        break;
      case 'boot-retry':
        boot();
        break;
      case 'toggle-pw':
        togglePassword(el);
        break;
      case 'go':
        closeModal();
        goTo(el.dataset.page || 'home');
        break;
      case 'open-nav':
        document.body.classList.add('nav-open');
        break;
      case 'close-nav':
        closeMobileNav();
        break;
      case 'refresh-page':
        refreshCurrentPage();
        break;
      case 'control':
        controlAction(el);
        break;
      case 'bot-reconnect':
        reconnectBot(el);
        break;
      case 'bot-disconnect':
        confirmDisconnect();
        break;
      case 'search-source':
        setSearchSource(el.dataset.source || '');
        break;
      case 'search-chip': {
        const q = el.dataset.q || '';
        const input = document.getElementById('searchInput');
        if (input) { input.value = q; try { input.focus(); } catch (_) { /* ignore */ } }
        S.search.q = q;
        runSearch();
        break;
      }
      case 'search-retry':
        runSearch();
        break;
      case 'play':
        playItem(findItem(el.dataset.kind, el.dataset.idx), el);
        break;
      case 'queue-add':
        queueAdd(findItem(el.dataset.kind, el.dataset.idx), el);
        break;
      case 'like-toggle':
        toggleLike(findItem(el.dataset.kind, el.dataset.idx), el);
        break;
      case 'pick-playlist':
        openPlaylistPicker(el.dataset.kind, el.dataset.idx, el);
        break;
      case 'fill-sample-spotify':
        fillSampleSpotify();
        break;
      case 'radio-refresh':
        loadRadios();
        break;
      case 'radio-add':
        openRadioModal(null);
        break;
      case 'radio-edit': {
        const st = (S.radios || []).find((x) => x.slug === el.dataset.slug);
        if (st) openRadioModal(st);
        break;
      }
      case 'radio-delete':
        confirmDeleteRadio(el.dataset.slug || '');
        break;
      case 'radio-play':
        playRadioBySlug(el.dataset.slug || '', el);
        break;
      case 'playlist-new':
        openPlaylistFormModal(null);
        break;
      case 'playlist-import':
        openImportPlaylistModal();
        break;
      case 'open-playlist':
        goTo('playlists', el.dataset.id || '');
        break;
      case 'playlist-play':
        playPlaylistById(el.dataset.id || '', el);
        break;
      case 'playlist-queue':
        queuePlaylistById(el.dataset.id || '', el);
        break;
      case 'playlist-edit': {
        const id = el.dataset.id || '';
        const pl = (S.playlist && S.playlist.id === id)
          ? S.playlist
          : ((S.playlists || []).find((p) => p.id === id) || null);
        if (pl) openPlaylistFormModal(pl);
        break;
      }
      case 'playlist-delete':
        confirmDeletePlaylist(el.dataset.id || '');
        break;
      case 'pl-remove-item':
        removePlaylistItem(el.dataset.idx, el);
        break;
      case 'picker-choose':
        choosePlaylistForItem(el.dataset.id || '', el);
        break;
      case 'lib-tab':
        S.library.tab = ['likes', 'history', 'stats'].includes(el.dataset.tab) ? el.dataset.tab : 'likes';
        renderPage(false);
        break;
      case 'library-refresh':
        loadLibrary();
        break;
      case 'history-clear':
        confirmClearHistory();
        break;
      case 'console-clear':
        S.logs = [];
        renderConsoleBody();
        break;
      case 'console-autoscroll':
        S.logsAutoScroll = !S.logsAutoScroll;
        updateConsoleAutoBtn();
        if (S.logsAutoScroll) scrollConsoleBottom();
        break;
      case 'settings-refresh':
        S.settingsDirty = false;
        S.settingsError = '';
        loadSettings(true);
        break;
      case 'wizard-back': {
        if (S.setup.step <= 0) break;
        const form = el.closest('form');
        if (form) { try { collectWizardStep(form); } catch (_) { /* ignore */ } }
        S.setup.step -= 1;
        renderWizard();
        break;
      }
      default:
        break;
    }
  }

  async function onSubmit(ev) {
    const form = ev.target && ev.target.closest ? ev.target.closest('form[data-form]') : null;
    if (!form) return;
    ev.preventDefault();
    const kind = form.dataset.form;
    const btn = form.querySelector('button[type="submit"]');
    clearFormError(form);
    try {
      if (kind === 'login') {
        await withBusy(btn, () => submitLogin(form));
      } else if (kind === 'wizard') {
        await withBusy(btn, () => submitWizard(form));
      } else if (kind === 'search') {
        const v = String(new FormData(form).get('q') || '').trim();
        S.search.q = v;
        if (!v) { toast('عبارت جستجو را وارد کن.', 'warn'); return; }
        await runSearch();
      } else if (kind === 'radio') {
        await withBusy(btn, () => submitRadioForm(form));
      } else if (kind === 'playlist-form') {
        await withBusy(btn, () => submitPlaylistForm(form));
      } else if (kind === 'playlist-import') {
        await withBusy(btn, () => submitPlaylistImport(form));
      } else if (kind === 'picker-new') {
        await withBusy(btn, () => submitPickerNew(form));
      } else if (kind === 'settings') {
        await withBusy(btn, () => submitSettings(form));
      }
    } catch (err) {
      const msg = (err && err.message) || 'خطایی رخ داد؛ دوباره تلاش کن.';
      if (form.isConnected) {
        showFormError(form, msg);
        const errEl = form.querySelector('[data-role="form-error"]');
        if (errEl && errEl.scrollIntoView) {
          try { errEl.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { /* ignore */ }
        }
        if (kind === 'login') {
          const pw = form.querySelector('input[name="password"]');
          if (pw) { try { pw.focus(); pw.select(); } catch (_) { /* ignore */ } }
        }
      } else {
        toast(msg, 'err', 5000);
      }
    }
  }

  function onInput(ev) {
    const t = ev.target;
    if (!t || !t.dataset) return;
    if (t.closest && t.closest('form[data-form="settings"]')) S.settingsDirty = true;

    if (t.dataset.input === 'volume') {
      const v = Math.max(0, Math.min(100, Math.round(Number(t.value) || 0)));
      S.draggingVolume = true;
      t.style.setProperty('--pct', v + '%');
      const lbl = document.getElementById('volVal');
      if (lbl) lbl.textContent = faNum(v) + '٪';
      if (volCommitTimer) clearTimeout(volCommitTimer);
      if (volReleaseTimer) clearTimeout(volReleaseTimer);
      volCommitTimer = setTimeout(() => { volCommitTimer = null; commitVolume(v); }, 170);
      volReleaseTimer = setTimeout(() => { volReleaseTimer = null; S.draggingVolume = false; }, 1200);
      return;
    }

    if (t.dataset.change === 'seek') {
      const val = Number(t.value) || 0;
      const dur = Number(t.max) || 0;
      S.draggingSeek = true;
      const row = t.closest('.progress-row');
      if (row) {
        const fill = row.querySelector('.progress-fill');
        if (fill && dur > 0) fill.style.width = Math.max(0, Math.min(100, (val / dur) * 100)).toFixed(2) + '%';
        const labels = row.querySelectorAll('.t');
        if (labels.length && labels[0]) labels[0].textContent = fmtTime(val);
      }
      if (seekReleaseTimer) clearTimeout(seekReleaseTimer);
      seekReleaseTimer = setTimeout(() => { seekReleaseTimer = null; S.draggingSeek = false; }, 2200);
    }
  }

  function onChange(ev) {
    const t = ev.target;
    if (!t || !t.dataset) return;
    if (t.closest && t.closest('form[data-form="settings"]')) S.settingsDirty = true;

    const change = t.dataset.change || '';
    if (change === 'search-sort') {
      S.search.sort = ['relevance', 'newest', 'popular'].includes(t.value) ? t.value : 'relevance';
      if (S.search.searched && S.search.q && !S.search.loading) runSearch();
      return;
    }

    if (change === 'seek') {
      if (seekReleaseTimer) { clearTimeout(seekReleaseTimer); seekReleaseTimer = null; }
      S.draggingSeek = true;
      const val = Math.max(0, Math.round(Number(t.value) || 0));
      if (!requireConnected()) {
        S.draggingSeek = false;
        fetchStatusSoon(300);
        return;
      }
      api('/control/seek', { method: 'POST', body: { value: val } })
        .then(() => { fetchStatusSoon(550); })
        .catch((err) => {
          toast((err && err.message) || 'جابه‌جایی زمان پخش ناموفق بود.', 'err', 4500);
          fetchStatusSoon(300);
        })
        .finally(() => {
          setTimeout(() => { S.draggingSeek = false; }, 650);
        });
      return;
    }

    if (t.dataset.input === 'volume') {
      if (volCommitTimer) { clearTimeout(volCommitTimer); volCommitTimer = null; }
      if (volReleaseTimer) { clearTimeout(volReleaseTimer); volReleaseTimer = null; }
      const v = Math.max(0, Math.min(100, Math.round(Number(t.value) || 0)));
      commitVolume(v);
      volReleaseTimer = setTimeout(() => { volReleaseTimer = null; S.draggingVolume = false; }, 700);
    }
  }

  function onKeydown(ev) {
    if (ev.key === 'Escape') {
      if (modalRoot.innerHTML) { closeModal(); return; }
      if (document.body.classList.contains('nav-open')) closeMobileNav();
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.matches && ev.target.matches('.pl-card')) {
      ev.preventDefault();
      goTo('playlists', ev.target.dataset.id || '');
    }
  }

  function onImgError(ev) {
    const t = ev.target;
    if (t && t.tagName === 'IMG') t.classList.add('is-broken');
  }

  // -------------------------------------------------------------------------
  //  Boot
  // -------------------------------------------------------------------------

  let booting = false;

  function newWizardDraft() {
    return { tsAddress: '', tsPort: '', serverPassword: '', botName: 'Nova', defaultChannel: '', channelPassword: '', adminUid: '', panelPassword: '' };
  }

  function renderBootError(message) {
    S.view = 'offline';
    app.innerHTML = `
      <div class="center-screen">
        <div class="auth-card" style="text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px">
          <img src="/assets/logo-256.png" alt="NOVA" width="64" height="64">
          <h2 style="font-size:20px">ارتباط با سرور برقرار نشد</h2>
          <p class="muted" style="font-size:12.5px;line-height:2;margin-bottom:6px">${esc(message || 'سرویس در دسترس نیست؛ چند لحظه دیگر دوباره تلاش کن.')}</p>
          <button class="btn btn-primary" type="button" data-act="boot-retry">${icon('refresh')} تلاش دوباره</button>
        </div>
      </div>`;
  }

  async function boot() {
    if (booting) return;
    booting = true;
    try {
      const me = await api('/auth/me');
      S.me = me || {};
      if (me && me.authed && me.setupDone) {
        enterApp();
      } else if (me && me.authed) {
        S.setup = { step: 0, submitting: false, draft: newWizardDraft() };
        renderWizard();
      } else {
        renderLogin();
      }
    } catch (err) {
      renderBootError((err && err.message) || '');
    } finally {
      booting = false;
    }
  }

  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onChange);
  document.addEventListener('keydown', onKeydown);
  document.addEventListener('error', onImgError, true);
  window.addEventListener('hashchange', onHashChange);

  boot();
})();

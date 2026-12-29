<p align="center">
  <img src="docs/banner.jpg" alt="NOVA — TeamSpeak 3 Music Bot" width="100%">
</p>

<h1 align="center">NOVA · موزیک‌بات TeamSpeak 3</h1>

<p align="center">
  موزیک‌بات حرفه‌ای TeamSpeak 3 با پنل مدیریت وب فارسی، مینیمال و دارک — ساخته شده توسط <b>مهیار</b>
</p>

<p align="center">
  <a href="https://railway.com/deploy?template=https://github.com/mahyarjafary61270-beep/novats3muscibot"><img src="https://railway.com/button.svg" alt="Deploy on Railway" height="36"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-22-3c873a?logo=node.js&logoColor=white" alt="Node.js 22">
  <img src="https://img.shields.io/badge/TS3AudioBot-0.12.0-4ADE80" alt="TS3AudioBot 0.12.0">
  <img src="https://img.shields.io/badge/Panel-Persian%20%2F%20RTL-3DFF6E" alt="Persian RTL panel">
  <img src="https://img.shields.io/badge/License-MIT-green.svg" alt="MIT License">
</p>

<p align="center">
  <a href="#فارسی">فارسی</a> · <a href="#english">English</a>
</p>

---

<a id="فارسی"></a>

## ✨ NOVA چیست؟

**NOVA** یک موزیک‌بات کامل برای سرور **TeamSpeak 3** است که روی هسته متن‌باز [TS3AudioBot 0.12.0](https://github.com/Splamy/TS3AudioBot) ساخته شده و یک پنل مدیریت وب کاملاً فارسی، مینیمال و تیره را در کنار آن قرار می‌دهد. کل سیستم در یک کانتینر Docker اجرا می‌شود و برای استقرار روی [Railway](https://railway.com) آماده است.

- پنل وب **فقط فارسی و راست‌به‌چپ** با تم تیره، لهجه سفید و سبز نئونی؛ بدون هیچ کلید زبان انگلیسی.
- راه‌اندازی اولیه در سه قدم: آدرس سرور ← نام ربات و کانال ← UID ادمین و رمز پنل.
- هیچ آدرس سرور، رمز یا UID ادمینی داخل کد یا مخزن ذخیره نشده است؛ همه‌چیز از طریق متغیرهای محیطی، جادوگر راه‌اندازی اولیه یا خود پنل تنظیم می‌شود.

> **اسکرین‌شات‌ها:** به‌زودی در پوشه `docs/screenshots/` اضافه می‌شوند.

<!--
  پس از قرار دادن تصاویر در docs/screenshots این جدول را از حالت کامنت خارج کن:

| داشبورد | جستجوی آهنگ |
| --- | --- |
| ![داشبورد](docs/screenshots/dashboard.png) | ![جستجو](docs/screenshots/search.png) |

| رادیو زنده | پلی‌لیست‌ها | ربات و کنسول |
| --- | --- | --- |
| ![رادیو](docs/screenshots/radio.png) | ![پلی‌لیست‌ها](docs/screenshots/playlists.png) | ![ربات](docs/screenshots/bot.png) |
-->

## 🚀 امکانات

### پنل مدیریت
- **داشبورد زنده:** آهنگ در حال پخش با کاور و نوار پیشرفت، کنترل‌های پخش (پخش/توقف، بعدی، قبلی، توقف کامل، تصادفی، تکرار)، میزان صدا، صف آهنگ‌های بعدی، شنوندگان کانال و آمار کلی.
- **جستجوی وب:** سه تب ساندکلاد، یوتیوب و اسپاتیفای با کاور، عنوان، خواننده، مدت، تعداد پخش و لایک؛ مرتب‌سازی بر اساس مرتبط‌ترین / جدیدترین / محبوب‌ترین؛ پخش فوری، افزودن به صف، افزودن به پلی‌لیست و قلب علاقه‌مندی. هیچ بخش دانلود یا آهنگ‌های مشابه وجود ندارد.
- **رادیو زنده:** ۸ ایستگاه ثابت **رادیوکس** (غیرقابل حذف) به‌همراه امکان افزودن، ویرایش و حذف رادیوهای دلخواه با لینک مستقیم؛ کاور، آهنگ در حال پخش، آهنگ بعدی و تعداد شنوندگان هر ۱۲ ثانیه تازه‌سازی می‌شود.
- **پلی‌لیست‌ها:** ساخت، ویرایش، حذف، پخش و افزودن به صف؛ ورود مستقیم پلی‌لیست/آلبوم از **اسپاتیفای**، **یوتیوب** و **ساندکلاد** با یک لینک.
- **کتابخانه:** علاقه‌مندی‌ها، تاریخچه پخش (۱۲۰ آهنگ آخر) و آمار شنیدن با تفکیک منبع.
- **ربات و کنسول زنده:** وضعیت اتصال، آدرس و پورت، کانال فعلی، نام ربات، پینگ، شنوندگان کانال، لاگ‌های زنده سرویس و دکمه‌های اتصال مجدد / قطع اتصال.
- **تنظیمات:** تغییر آدرس و پورت سرور TeamSpeak، رمزها، UID ادمین، نام ربات، کانال پیش‌فرض، حالت `!come`، صدای پیش‌فرض، کلیدهای اختیاری اسپاتیفای و محدودیت‌ها. با هر ذخیره، فایل‌های کانفیگ ربات از نو ساخته و ربات به‌صورت خودکار ری‌استارت می‌شود.
- **ورود مدیر:** یک مدیر برای پنل؛ نشست با کوکی امضاشده HttpOnly (۳۰ روزه) و محدودیت تلاش ناموفق (۱۰ بار در ۱۰ دقیقه ← ۵ دقیقه قفل).

### پخش موسیقی
- **ساندکلاد:** جستجو و پخش با `!sc` و نمایش ۵ نتیجه برتر با `!scs`.
- **یوتیوب:** پخش لینک‌های ویدیو، پلی‌لیست و استریم با `!play <link>`.
- **اسپاتیفای:** پخش لینک ترک، آلبوم و پلی‌لیست (مثل [پلی‌لیست نمونه](https://open.spotify.com/playlist/4sKoBExxkkudjRour4Xe5v)) **بدون نیاز به هیچ کلید API**؛ هر ترک ابتدا در ساندکلاد جستجو و در صورت پیدا نشدن از یوتیوب پخش می‌شود. کلیدهای Client ID / Secret اختیاری فقط برای تب جستجوی اسپاتیفای و API کامل هستند.
- **رادیو:** ۸ ایستگاه ثابت رادیوکس + استریم‌های دلخواه.
- **لینک مستقیم:** فایل‌های صوتی MP3/AAC/OGG و استریم‌های HLS.
- **رفتار `!play`:** فقط لینک می‌پذیرد؛ اگر متن ساده بنویسی جستجو نمی‌کند و یادآوری می‌کند که از `!sc` استفاده کنی.

### دسترسی‌ها
- همه اعضای سرور: پخش، توقف/ادامه، بعدی، قبلی، جابه‌جایی زمان، میزان صدا، صف، آهنگ فعلی، تصادفی، تکرار، `!sc`، `!scs`، `!radio`، `!play <link>`، `!add`، `!uid`، `!come` (طبق حالت انتخاب‌شده) و راهنما.
- فقط ادمین (UID ادمین در تنظیمات): قطع اتصال ربات، کنترل‌های حساس پنل، تنظیمات، دستورهای مدیریتی و مدیریت پلاگین‌ها.
- ربات همیشه پس از اتصال به **کانال پیش‌فرض** منتقل می‌شود؛ حالت دستور `!come` در پنل قابل انتخاب است: «همه»، «فقط ادمین» یا «غیرفعال».

## ☁️ استقرار روی Railway (گام‌به‌گام)

### روش ۱ — دکمه استقرار
روی دکمه **Deploy on Railway** در بالای همین صفحه بزن، مخزن را به حساب Railway وصل کن و مراحل زیر را کامل کن.

### روش ۲ — از داشبورد Railway
1. در [railway.com](https://railway.com) یک پروژه جدید بساز و گزینه **Deploy from GitHub repo** را انتخاب کن و مخزن `novats3muscibot` را بده.
2. Railway به‌صورت خودکار `Dockerfile` را می‌سازد (فایل `railway.json` هم آماده است).
3. **حجم دائمی (مهم):** در داشبورد Railway روی سرویس کلیک کن و از دکمه/تب **+ Volume** (یا `Ctrl+K → Add Volume`) یک **Railway Volume** بساز و **Mount path** را `/data` بگذار. همه تنظیمات، پلی‌لیست‌ها، تاریخچه و هویت ربات داخل همین مسیر ذخیره می‌شوند. بدون Volume، هر بار استقرار مجدد همه‌چیز از صفر شروع می‌شود. (Volume را از خود Railway اضافه کن؛ دستور `VOLUME` در Dockerfile توسط Railway پشتیبانی نمی‌شود و در همین ایمیج حذف شده است.)
4. در بخش **Variables** متغیرها را تنظیم کن (جدول پایین). حداقل `PANEL_PASSWORD` را تعیین کن.
5. در بخش **Settings → Networking** یک **Generate Domain** بزن. پورت هدف همان مقدار متغیر `PORT` است (پیش‌فرض `3000`)؛ اگر Railway خودش `PORT` را ست کرده باشد، برنامه از همان استفاده می‌کند و پورت هدف را روی همان عدد بگذار.
6. بعد از تمام شدن Deploy، آدرس دامنه را باز کن و با رمز پنل وارد شو.

### اولین ورود
- اگر `PANEL_PASSWORD` را تنظیم کرده باشی، با همان رمز وارد شو.
- اگر تنظیم نکرده باشی، NOVA در اولین اجرا یک رمز تصادفی می‌سازد و در **Deploy Logs** (بخش لاگ‌های Railway) چاپ می‌کند؛ آن را در `/data/panel-password.txt` هم ذخیره می‌کند. با آن وارد شو و بعد از داخل پنل رمز را عوض کن (یا بهتر است از همان ابتدا `PANEL_PASSWORD` را ست کنی).
- اگر روی اولین اجرا `TS_SERVER_ADDRESS` و `TS_ADMIN_UID` را تنظیم کرده باشی، ربات مستقیم وصل می‌شود و وارد داشبورد می‌شوی. در غیر این صورت **جادوگر راه‌اندازی اولیه** در سه قدم از تو می‌خواهد:
  1. آدرس سرور TeamSpeak (به شکل `host:port` یا host و پورت جدا) و رمز سرور (اختیاری)
  2. نام ربات، کانال پیش‌فرض و رمز کانال (اختیاری)
  3. UID ادمین و رمز جدید پنل (اختیاری)

> **پیدا کردن UID ادمین:** در TeamSpeak 3 وارد `Settings → Identities` شو و مقدار **Unique Identifier** را کپی کن. یا بعد از وصل شدن ربات، در چت سرور `!uid` بفرست تا ربات UID تو را برگرداند.

### متغیرهای محیطی (Railway → Variables)

| متغیر | الزامی | پیش‌فرض | توضیح |
| --- | --- | --- | --- |
| `PANEL_PASSWORD` | پیشنهادی | تولید تصادفی و چاپ در لاگ | رمز ورود به پنل. **همیشه** بر رمز ذخیره‌شده در `/data` اولویت دارد و از داخل پنل قابل تغییر نیست؛ برای تغییر، همین متغیر را عوض کن. |
| `SESSION_SECRET` | خیر | تولید و ذخیره در `/data/.session-secret` | کلید امضای کوکی نشست. با Volume لازم نیست; بدون Volume برای جلوگیری از خروج در هر ری‌استارت ست کن. |
| `TS_SERVER_ADDRESS` | خیر | — | آدرس سرور TeamSpeak برای مقداردهی اولیه (`host` یا `host:port`). |
| `TS_SERVER_PORT` | خیر | `9987` | پورت سرور TeamSpeak. |
| `TS_SERVER_PASSWORD` | خیر | — | رمز سرور TeamSpeak (اگر دارد). |
| `TS_ADMIN_UID` | خیر | — | UID ادمین برای مقداردهی اولیه. |
| `TS_BOT_NAME` | خیر | `Nova` | نام ربات. |
| `TS_DEFAULT_CHANNEL` | خیر | کانال پیش‌فرض سرور | نام کانال پیش‌فرض ربات. |
| `TS_CHANNEL_PASSWORD` | خیر | — | رمز کانال پیش‌فرض (اگر دارد). |
| `COME_MODE` | خیر | `admin` | حالت دستور `!come`: `everyone` / `admin` / `off`. |
| `SPOTIFY_CLIENT_ID` | خیر | — | Client ID اسپاتیفای برای جستجو و API کامل. |
| `SPOTIFY_CLIENT_SECRET` | خیر | — | Client Secret اسپاتیفای. |
| `SPOTIFY_PLAYLIST_LIMIT` | خیر | `100` | سقف آهنگ‌های واردشده از هر پلی‌لیست/آلبوم اسپاتیفای (۱ تا ۲۰۰). |
| `PORT` | خیر | `3000` | پورت وب (Railway خودش تعیین می‌کند). |
| `DATA_DIR` | خیر | `/data` در Docker | مسیر داده‌های دائمی. |

**نکته مهم درباره متغیرها:** متغیرهای `TS_*`، `COME_MODE` و `SPOTIFY_*` فقط مقدارهای خالی یا پیش‌فرضِ تنظیمات را **مقداردهی اولیه** می‌کنند؛ به محض اینکه مقداری را در پنل ذخیره کنی، مقدار پنل حاکم می‌شود. تنها استثنا `PANEL_PASSWORD` است که همیشه اولویت دارد.

### اجرای محلی با Docker (اختیاری)
```bash
cp .env.example .env        # مقادیر نمونه را ویرایش کن
docker build -t novats3bot .
docker run -d --name nova -p 3000:3000 -v nova-data:/data --env-file .env novats3bot
```
سپس `http://localhost:3000` را باز کن.

## 💬 دستورات چت

دستورها در چت سرور TeamSpeak با پیشوند `!` نوشته می‌شوند:

| دستور | توضیح | دسترسی |
| --- | --- | --- |
| `!sc <عبارت>` | جستجو در ساندکلاد و پخش اولین نتیجه | همه |
| `!scs <عبارت>` | نمایش ۵ نتیجه برتر ساندکلاد همراه با لینک | همه |
| `!play <لینک>` | پخش لینک ساندکلاد، یوتیوب، اسپاتیفای (ترک/آلبوم/پلی‌لیست)، رادیو یا لینک مستقیم | همه |
| `!play <متن ساده>` | جستجو نمی‌کند؛ فقط یادآوری می‌کند که از `!sc <عبارت>` استفاده کن | همه |
| `!radio` | نمایش لیست رادیوها | همه |
| `!radio <نام>` | پخش رادیو؛ مثل `!radio rapfa` | همه |
| `!add <لینک>` | افزودن آهنگ به انتهای صف | همه |
| `!queue` | نمایش آهنگ‌های بعدی صف | همه |
| `!song` | نمایش آهنگ در حال پخش | همه |
| `!pause` | توقف / ادامه پخش | همه |
| `!play` (بدون آرگومان) | ادامه پخش متوقف‌شده | همه |
| `!stop` | توقف کامل پخش | همه |
| `!next` / `!previous` | آهنگ بعدی / قبلی | همه |
| `!seek <ثانیه>` | جابه‌جایی زمان آهنگ فعلی | همه |
| `!volume <0-100>` | تنظیم میزان صدا | همه |
| `!random on\|off` | روشن/خاموش کردن پخش تصادفی | همه |
| `!repeat off\|one\|all` | حالت تکرار | همه |
| `!uid` | نمایش UID یونیک‌آیدی خودت در TeamSpeak | همه |
| `!come [رمز کانال]` | آوردن ربات به کانال خودت (طبق حالت `COME_MODE`) | همه / فقط ادمین / غیرفعال |
| `!help` | راهنمای کامل دستورات | همه |

دستورهای `!sc`، `!scs`، `!radio`، `!uid`، `!come`، `!add` و راهنمای فارسی مخصوص NOVA هستند. دستورهای مدیریتی TS3AudioBot (مثل قطع اتصال، بارگذاری پلاگین و …) و کنترل‌های حساس پنل فقط برای **UID ادمین** مجاز است. برای اینکه پنل بتواند ربات را کنترل کند، UID ادمین و درخواست‌های محلی (`127.0.0.1`) در فایل `rights.toml` دسترسی کامل دارند.

## 📻 رادیوهای ثابت رادیوکس (غیرقابل حذف)

| # | نام | توضیح | اسلاگ (`!radio`) | استریم |
| --- | --- | --- | --- | --- |
| ۱ | Rap Fa | رپ فارسی | `rapfa` | `https://stream.radiox.pro/listen/rapfa/radio.mp3` |
| ۲ | Phonk | پرانرژی | `phonk` | `https://stream.radiox.pro/listen/phonk/radio.mp3` |
| ۳ | Shooti | شوتی | `shooti` | `https://stream.radiox.pro/listen/shooti/radio.mp3` |
| ۴ | Classic | قدیمی و خاطره‌انگیز | `classic` | `https://stream.radiox.pro/listen/classic/radio.mp3` |
| ۵ | Khaaz | نوستالژی | `khaaz` | `https://stream.radiox.pro/listen/khaaz/radio.mp3` |
| ۶ | Ebi | ابی | `ebi` | `https://stream.radiox.pro/listen/ebi/radio.mp3` |
| ۷ | HipHop | خارجی | `hiphop` | `https://stream.radiox.pro/listen/hiphop/radio.mp3` |
| ۸ | Lo-Fi | آروم | `lofi` | `https://stream.radiox.pro/listen/lofi/radio.mp3` |

این ۸ ایستگاه همیشه در صفحه رادیو هستند و از پنل قابل حذف یا ویرایش نیستند. می‌توانی تا ۶۰ رادیوی دلخواه با لینک مستقیم اضافه کنی؛ رادیوهای دلخواهی که به رادیوکس وصل باشند همان اطلاعات زنده (کاور، خواننده، شنونده) را دریافت می‌کنند.

## 🎧 اسپاتیفای

- **پخش لینک (بدون کلید):** لینک ترک، آلبوم یا پلی‌لیست اسپاتیفای را با `!play <link>` یا از پنل وارد کن. NOVA آهنگ‌های عمومی را از طریق embed عمومی اسپاتیفای می‌خواند، سپس برای هر ترک اول در **ساندکلاد** جستجو می‌کند و اگر پیدا نشد سراغ **یوتیوب** می‌رود.
- **پلی‌لیست نمونه:** `https://open.spotify.com/playlist/4sKoBExxkkudjRour4Xe5v`
- **ورود پلی‌لیست به پنل:** صفحه پلی‌لیست‌ها ← «ورود پلی‌لیست از لینک» ← می‌توانی لینک را بچسبانی یا دکمه «استفاده از پلی‌لیست نمونه اسپاتیفای» را بزنی.
- **سقف آهنگ‌ها:** پیش‌فرض ۱۰۰ آهنگ برای هر پلی‌لیست/آلبوم اسپاتیفای؛ از تنظیمات پنل بین ۱ تا ۳۰۰ قابل تغییر است.
- **جستجو در تب اسپاتیفای و API کامل:** به `SPOTIFY_CLIENT_ID` و `SPOTIFY_CLIENT_SECRET` (از [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)) نیاز دارد. بدون کلیدها، پخش لینک‌ها همچنان کار می‌کند و فقط جستجوی اسپاتیفای پیام راهنما نشان می‌دهد.

## 🗂️ داده‌ها و پشتیبان‌گیری

همه داده‌های دائمی در مسیر `DATA_DIR` (به‌صورت پیش‌فرض `/data` در Docker) نگهداری می‌شوند:

```
/data/
├─ nova-store.json        # تنظیمات، پلی‌لیست‌ها، علاقه‌مندی‌ها، تاریخچه، آمار، رادیوهای دلخواه
├─ panel-password.txt     # رمز پنل (فقط وقتی PANEL_PASSWORD تنظیم نشده باشد)
├─ .session-secret        # کلید امضای نشست‌ها (اگر SESSION_SECRET تنظیم نشده باشد)
└─ ts3bot/                # کانفیگ تولیدشده و هویت ربات
   ├─ ts3audiobot.toml
   ├─ rights.toml
   ├─ bots/nova/bot.toml  # شامل identity ربات؛ بعد از ری‌استارت حفظ می‌شود
   ├─ plugins/            # NovaResolver.dll و NovaCommands.dll
   └─ ts3audiobot.db      # پایگاه داده داخلی TS3AudioBot
```

- **پشتیبان‌گیری:** کافی است از کل `/data` (یا Volume) نسخه پشتیبان بگیری.
- **شروع از صفر:** سرویس را متوقف کن، فایل `/data/nova-store.json` را حذف کن (برای پاک کردن کامل هویت و کانفیگ ربات، پوشه `/data/ts3bot` را هم حذف کن) و دوباره Deploy کن. جادوگر راه‌اندازی اولیه دوباره ظاهر می‌شود.
- **تغییر رمز پنل:** اگر `PANEL_PASSWORD` ست نشده باشد، از بخش «تنظیمات ← امنیت پنل مدیریت» رمز را عوض کن؛ نشست فعلی حفظ می‌شود. اگر `PANEL_PASSWORD` ست شده باشد، آن را از Railway Variables تغییر بده.

## 🧱 معماری

```
┌────────────────────────────── مرورگر ──────────────────────────────┐
│           پنل فارسی NOVA (HTML/CSS/JS خالص، بدون مرحله build)       │
└───────────────┬───────────────────────────────────┬────────────────┘
                │ HTTPS / REST (/api/*)             │ WebSocket (/ws)
┌───────────────▼───────────────────────────────────▼────────────────┐
│                Node.js 22 — Express + ws (server/)                 │
│  احراز هویت · تنظیمات · پلی‌لیست‌ها/کتابخانه · جستجو · پروکسی کاور  │
│  resolver (اسپاتیفای/ساندکلاد/یوتیوب/رادیوکس) · پل داخلی /internal  │
│  supervisor ربات (ساخت کانفیگ، اجرا، مانیتور سلامت، ری‌استارت خودکار)│
└───────────────┬───────────────────────────────────▲────────────────┘
                │ Web API محلی (127.0.0.1:58913)     │ HTTP + x-nova-token
┌───────────────▼───────────────────────────────────┴────────────────┐
│              TS3AudioBot 0.12.0 (دودویی رسمی لینوکس x64)            │
│      NovaResolver.dll  +  NovaCommands.dll  (پلاگین‌های C# سفارشی)   │
│                      ffmpeg · yt-dlp (صدا و استریم)                  │
└───────────────┬────────────────────────────────────────────────────┘
                │ پروتکل صوتی TeamSpeak 3
        ┌───────▼────────┐
        │  سرور TeamSpeak │
        └────────────────┘
```

- **یک ربات، یک سرور، یک مدیر:** هر پنل فقط یک ربات را مدیریت می‌کند.
- **پلاگین‌ها:** `NovaResolver.dll` همه لینک‌ها را به پل داخلی NOVA می‌سپارد و `NovaCommands.dll` دستورهای فارسی (`!sc`، `!scs`، `!radio`، `!uid`، `!come`، `!queue`، نسخه‌های بازنویسی‌شده `!play` و `!help`) را اضافه می‌کند. این دو DLL از قبل کامپایل شده و در `bot-assets/plugins/` قرار دارند.
- **امنیت:** Web API داخلی TS3AudioBot فقط روی `127.0.0.1` گوش می‌دهد و به اینترنت باز نیست؛ پل داخلی با توکن تصادفی محافظت می‌شود؛ پروکسی تصویر فقط آدرس‌های عمومی HTTP/HTTPS را با محدودیت حجم می‌پذیرد.

## 🛠️ ساختار پروژه

```
├─ server/                  # بک‌اند Node.js
│  ├─ index.js              # نقطه ورود: Express، WebSocket، راه‌اندازی supervisor
│  ├─ routes.js             # API پنل + پل داخلی پلاگین‌ها
│  ├─ auth.js               # ورود مدیر، کوکی امضاشده، محدودیت تلاش
│  ├─ store.js              # ذخیره‌سازی JSON در /data + مقداردهی از محیط
│  ├─ resolver.js           # تبدیل لینک‌ها و پلی‌لیست‌ها به آهنگ قابل پخش
│  ├─ providers/            # soundcloud · youtube · spotify · radiox · ytdlp · http
│  └─ bot/                  # ts3api · manager (supervisor) · status
├─ public/                  # پنل فارسی (بدون مرحله build)
│  ├─ index.html · css/app.css · js/app.js · fonts/ · assets/
├─ plugins/src/             # سورس پلاگین‌های C# (NovaResolver، NovaCommands، Shared)
├─ bot-assets/plugins/      # DLLهای کامپایل‌شده که همراه ربات کپی می‌شوند
├─ docs/banner.jpg          # بنر README
├─ Dockerfile · railway.json · .env.example · LICENSE · README.md
```

## 🔐 امنیت و حریم خصوصی

- در این مخزن **هیچ** آدرس سرور واقعی، UID ادمین، رمز یا توکنی وجود ندارد. برای اتصال به سرور خودت از جادوگر راه‌اندازی اولیه، پنل یا متغیرهای محیطی Railway استفاده کن.
- رمز پنل هرگز در `nova-store.json` ذخیره نمی‌شود؛ فقط هش SHA-256 آن برای مقایسه استفاده می‌شود.
- ورود به پنل با محدودیت نرخ محافظت می‌شود و کوکی نشست `HttpOnly` و `SameSite=Lax` است.
- پورت پنل را عمومی در Railway منتشر کن (همان دامنه HTTPS)؛ پورت داخلی ربات (`58913`) هرگز به بیرون باز نمی‌شود.
- هرگز مقادیر واقعی `.env` را کامیت نکن؛ `.gitignore` فایل‌های `.env` را نادیده می‌گیرد.

## 🩺 عیب‌یابی

| مشکل | راه‌حل |
| --- | --- |
| ربات وصل نمی‌شود | در «ربات و وضعیت زنده» و کنسول لاگ‌ها را ببین. آدرس/پورت، رمز سرور و UID ادمین را در تنظیمات بررسی کن. مطمئن شو سرور TeamSpeak از بیرون روی پورت صوتی (پیش‌فرض 9987) در دسترس است. |
| `!come` کار نمی‌کند | حالت `!come` در تنظیمات را بررسی کن (`everyone` برای همه، `admin` فقط برای UID ادمین). |
| جستجوی اسپاتیفای کار نمی‌کند | به Client ID و Client Secret نیاز دارد؛ پخش لینک اسپاتیفای بدون کلید کار می‌کند. |
| پخش یوتیوب خطا می‌دهد | ایمیج Docker همیشه آخرین نسخه `yt-dlp` را هنگام build دانلود می‌کند؛ کافی است در Railway دوباره Deploy کنی تا نسخه جدید گرفته شود. |
| رادیو کاور/اطلاعات زنده ندارد | دسترسی سرور به `https://radiox.pro/api/stations` را بررسی کن؛ پخش استریم مستقل از آن کار می‌کند. |
| ربات به‌صورت دستی قطع شده | در داشبورد/صفحه ربات روی «اتصال مجدد» بزن. |
| بعد از ری‌استارت همه‌چیز پاک می‌شود | Volume را به `/data` وصل نکرده‌ای. |
| Build در مرحله `apt-get` با خطای 404 / `Unable to fetch some archives` شکست می‌خورد | نسخه فعلی `Dockerfile` این مشکل را حل کرده است (منابع apt به آرشیو رسمی Debian، `archive.debian.org`، اشاره می‌کنند چون بسته‌های bullseye از `deb.debian.org` برداشته شده‌اند). کافی است آخرین کامیت را دوباره Deploy کنی. |
| پیام «پروسه ربات متوقف شد (code 2)» یا خطای `Couldn't find libopus` | TS3AudioBot کتابخانه `libopus.so` را صدا می‌زند، ولی بسته `libopus0` فقط `libopus.so.0` را دارد. `libopus-dev` (که فقط یک سیم‌لینک و هدر اضافه می‌کند) به ایمیج اضافه شده است؛ آخرین کامیت را دوباره Deploy کن. |
| خطای `Could not load file or assembly 'System.Threading.Tasks, Version=4.1.2.0'` هنگام پخش رادیو یا آهنگ | پلاگین‌ها به اسمبلی‌های فریم‌ورک ارجاع می‌دادند که در بسته trimmed ربات وجود ندارند. پلاگین‌های `bot-assets/plugins` حالا مستقیم علیه اسمبلی‌های اجرایی .NET Core 3.1 کامپایل شده‌اند؛ آخرین کامیت را دوباره Deploy کن. |
| رمز پنل را فراموش کرده‌ام | اگر `PANEL_PASSWORD` ست شده، همان است. در غیر این صورت فایل `/data/panel-password.txt` را از Volume بخوان یا آن را حذف کن تا رمز جدید ساخته و در لاگ چاپ شود. |

## 🤝 اعتبارها

- ساخته شده توسط **مهیار** ([mahyarjafary61270-beep](https://github.com/mahyarjafary61270-beep)) — ایده، طراحی پنل و توسعه NOVA.
- موتور پخش: [TS3AudioBot](https://github.com/Splamy/TS3AudioBot) از Splamy و همکاران (MIT).
- استخراج استریم: [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) و `ffmpeg`.
- فونت: [Vazirmatn](https://github.com/rastikerdar/vazirmatn) از صابر راستی‌کردار (SIL OFL 1.1).
- ایستگاه‌های رادیویی و متادیتای زنده: [radiox.pro](https://radiox.pro).

این پروژه مستقل است و به TeamSpeak Systems GmbH، اسپاتیفای، ساندکلاد، یوتیوب یا radiox وابستگی یا وابستگی تجاری ندارد. TeamSpeak علامت تجاری TeamSpeak Systems GmbH است.

## 📄 مجوز

این پروژه تحت مجوز [MIT](LICENSE) منتشر می‌شود. © ۲۰۲۶ مهیار (Mahyar).

---
---

<a id="english"></a>

## 🇬🇧 English

**NOVA** is a self-hosted **TeamSpeak 3 music bot** built on top of the open-source [TS3AudioBot 0.12.0](https://github.com/Splamy/TS3AudioBot), bundled with a minimal dark **Persian (RTL) web panel**. Everything ships as a single Docker image ready for [Railway](https://railway.com).

> The web panel UI is Persian-only by design. This English section documents deployment, configuration and commands.

### Features

- **Panel:** live dashboard (now playing, cover, progress, transport controls, volume, shuffle, repeat, queue, listeners, stats), three-source web search (SoundCloud / YouTube / Spotify) with relevance/newest/popular sorting, likes, queue, add-to-playlist and play-now, live radio page, playlists with one-link Spotify/YouTube/SoundCloud import, library (likes, history, listening stats) and a live bot console with logs.
- **Playback sources:** SoundCloud search (`!sc`, `!scs`), YouTube links/playlists, Spotify tracks/albums/playlists (keyless public embed by default; optional Client ID/Secret for the Spotify search tab and full Web API; playback resolves via SoundCloud first, then YouTube), the 8 built-in radiox stations, custom radio streams and direct audio URLs.
- **`!play` never searches:** plain text is rejected with a hint to use `!sc <query>` instead.
- **Permissions:** every server member can use playback controls and the public NOVA commands over chat; the bot admin UID (configured in the panel) and local panel requests get full admin rights. Disconnect, settings, plugin/admin commands and destructive panel actions are admin-only. The bot always joins the configured default channel on connect.
- **`!come` modes:** `everyone`, `admin` (default) or `off`, selectable in the panel.
- **Single admin, single bot:** one panel manages one bot connected to one TeamSpeak server. Panel login uses `PANEL_PASSWORD` (env, always wins) or the password stored in `/data`, or an auto-generated password printed to the deploy logs on first launch. Sessions are HMAC-signed `HttpOnly` cookies (30 days); logins are throttled (10 failures / 10 min → 5 min lockout).
- **Privacy:** no real server address, admin UID, password or token is stored in this repository. Everything is configured through environment variables, the first-run wizard or the panel.

### Deploy on Railway

1. [Create a Railway project](https://railway.com) and choose **Deploy from GitHub repo** → `novats3muscibot` (or use the **Deploy on Railway** button at the top). Railway builds the `Dockerfile` automatically (`railway.json` is included).
2. **Add a Railway Volume mounted at `/data`** — open the service in the Railway dashboard, click **+ Volume** (or `Ctrl+K → Add Volume`) and set **Mount path** to `/data`. Settings, playlists, history, generated bot configs and the bot identity live there; without a volume everything resets on each redeploy. (Use Railway Volumes — the Dockerfile `VOLUME` instruction is not supported by Railway and has been removed.)
3. Set variables (at minimum `PANEL_PASSWORD`) — see the table below.
4. Under **Settings → Networking**, generate a domain. The target port is the value of `PORT` (default `3000`); if Railway injects its own `PORT`, the app listens on that value — set the target port to match.
5. Open the domain and log in. If you did not set `PANEL_PASSWORD`, copy the generated password printed in the **Deploy Logs** (also saved to `/data/panel-password.txt`).
6. If `TS_SERVER_ADDRESS` and `TS_ADMIN_UID` were set before the first start, the bot connects right away. Otherwise complete the 3-step Persian setup wizard: server address/port (+ optional server password) → bot name, default channel (+ optional channel password) → admin UID (+ optional new panel password).

> **Finding your admin UID:** TeamSpeak 3 → `Settings → Identities` → copy **Unique Identifier**. Or, once the bot is connected, send `!uid` in server chat and it replies with your UID.

### Environment variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PANEL_PASSWORD` | Recommended | random, printed to logs | Panel login password. **Always takes precedence** over the password stored in `/data` and cannot be changed from the panel; change this variable instead. |
| `SESSION_SECRET` | No | generated, stored in `/data/.session-secret` | Cookie signing secret. Not needed with a persistent volume. |
| `TS_SERVER_ADDRESS` | No | — | TeamSpeak server address used to seed the initial settings (`host` or `host:port`). |
| `TS_SERVER_PORT` | No | `9987` | TeamSpeak server port. |
| `TS_SERVER_PASSWORD` | No | — | TeamSpeak server password, if any. |
| `TS_ADMIN_UID` | No | — | Admin UID to seed the initial settings. |
| `TS_BOT_NAME` | No | `Nova` | Bot display name. |
| `TS_DEFAULT_CHANNEL` | No | server default channel | Default channel the bot moves to after connecting. |
| `TS_CHANNEL_PASSWORD` | No | — | Password of the default channel, if any. |
| `COME_MODE` | No | `admin` | `!come` behaviour: `everyone`, `admin` or `off`. |
| `SPOTIFY_CLIENT_ID` | No | — | Spotify Client ID (enables the Spotify search tab / full API). |
| `SPOTIFY_CLIENT_SECRET` | No | — | Spotify Client Secret. |
| `SPOTIFY_PLAYLIST_LIMIT` | No | `100` | Max tracks imported from one Spotify playlist/album (1–200). |
| `PORT` | No | `3000` | Web port (Railway sets this automatically). |
| `DATA_DIR` | No | `/data` in Docker | Persistent data directory. |

**How env seeding works:** `TS_*`, `COME_MODE` and `SPOTIFY_*` variables only seed settings that are still empty or at their factory default. Once you save a value in the panel, the panel value persists. `PANEL_PASSWORD` is the only variable that always wins. Everything else (panel password when not set via env, default channel, limits such as `playlistLimit`/`searchLimit`, volume, etc.) is configured in the panel.

### Chat commands

| Command | Description | Who |
| --- | --- | --- |
| `!sc <query>` | Search SoundCloud and play the top result | Everyone |
| `!scs <query>` | Show the top 5 SoundCloud results with links | Everyone |
| `!play <link>` | Play a SoundCloud, YouTube, Spotify (track/album/playlist), radio or direct audio link | Everyone |
| `!play <plain text>` | Does **not** search; replies with a hint to use `!sc <query>` | Everyone |
| `!radio` / `!radio <name>` | List radios / play a radio (e.g. `!radio rapfa`) | Everyone |
| `!add <link>` | Add a track to the end of the queue | Everyone |
| `!queue`, `!song` | Show upcoming tracks / the current track | Everyone |
| `!pause`, `!stop`, `!next`, `!previous` | Playback transport (`!play` without arguments resumes) | Everyone |
| `!seek <seconds>`, `!volume <0-100>` | Seek within the current track / set volume | Everyone |
| `!random on\|off`, `!repeat off\|one\|all` | Shuffle / repeat mode | Everyone |
| `!uid` | Reply with your TeamSpeak Unique Identifier | Everyone |
| `!come [channel password]` | Move the bot to your channel (subject to `COME_MODE`) | Everyone / admin only / disabled |
| `!help` | Persian command reference | Everyone |

Admin-only TS3AudioBot management commands (disconnect, plugin loading, etc.) are restricted to the configured admin UID. Playback control and the commands above are allowed for everyone on the server.

### Built-in radio stations (radiox, fixed / non-deletable)

| # | Name | Label | Slug (`!radio`) | Stream |
| --- | --- | --- | --- | --- |
| 1 | Rap Fa | رپ فارسی | `rapfa` | `https://stream.radiox.pro/listen/rapfa/radio.mp3` |
| 2 | Phonk | پرانرژی | `phonk` | `https://stream.radiox.pro/listen/phonk/radio.mp3` |
| 3 | Shooti | شوتی | `shooti` | `https://stream.radiox.pro/listen/shooti/radio.mp3` |
| 4 | Classic | قدیمی و خاطره‌انگیز | `classic` | `https://stream.radiox.pro/listen/classic/radio.mp3` |
| 5 | Khaaz | نوستالژی | `khaaz` | `https://stream.radiox.pro/listen/khaaz/radio.mp3` |
| 6 | Ebi | ابی | `ebi` | `https://stream.radiox.pro/listen/ebi/radio.mp3` |
| 7 | HipHop | خارجی | `hiphop` | `https://stream.radiox.pro/listen/hiphop/radio.mp3` |
| 8 | Lo-Fi | آروم | `lofi` | `https://stream.radiox.pro/listen/lofi/radio.mp3` |

Live metadata (now playing, next track, cover, listeners) is fetched from `https://radiox.pro/api/stations` every 12 seconds. Up to 60 custom radio streams can be added from the panel; the 8 built-ins cannot be edited or deleted.

### Spotify notes

- Playing Spotify links works **without any credentials**: public playlist/album/track data is read through Spotify's public embed, then each track is resolved on SoundCloud first and YouTube as fallback.
- Sample playlist: `https://open.spotify.com/playlist/4sKoBExxkkudjRour4Xe5v` (the import dialog has a button to fill it in).
- The Spotify **search tab** and full Web API need `SPOTIFY_CLIENT_ID` + `SPOTIFY_CLIENT_SECRET` (panel settings or env).
- Playlist import cap defaults to 100 tracks (`spotifyPlaylistLimit`, 1–300 in the panel; `SPOTIFY_PLAYLIST_LIMIT` env seeds 1–200).

### Architecture & image details

- **Runtime image:** `node:22-bullseye-slim` (bullseye is required because the official TS3AudioBot 0.12.0 linux-x64 build is a self-contained .NET Core 3.1 app needing `libssl1.1` and `libicu67`), plus `ffmpeg`, `libopus0` + `libopus-dev` (the bot loads the unversioned `libopus.so` symlink, which only `libopus-dev` provides; without it the bot exits with code 2), `libcurl4` and the standalone `yt-dlp_linux` binary → `/usr/local/bin/yt-dlp`. Bullseye is end-of-life, so the Dockerfile points apt at the official Debian archive (`archive.debian.org`) with `Check-Valid-Until=false`; the packages are no longer downloadable from `deb.debian.org` (its security pool returns 404).
- **TS3AudioBot 0.12.0** (official GitHub release `TS3AudioBot_linux_x64.tar.gz`) is downloaded at build time into `/opt/ts3audiobot` (binary + `WebInterface/`).
- **Node.js backend (`server/`)** serves the panel, the authenticated JSON API (`/api/*`), WebSocket updates (`/ws`) and the token-protected internal bridge (`/internal/ts3/*`) used by the plugins. It also supervises the bot process: generates `ts3audiobot.toml`, `bots/nova/bot.toml` and `rights.toml` from the panel settings, copies the compiled plugins, spawns the bot in `--non-interactive` mode, loads `NovaResolver.dll` then `NovaCommands.dll`, monitors health and restarts on failure with backoff.
- **Custom C# plugins (`plugins/src/` → `bot-assets/plugins/*.dll`):**
  - `NovaResolver.dll` — a resource resolver for TS3AudioBot that sends every link to the NOVA bridge (SoundCloud/YouTube via yt-dlp, Spotify via embed/API, radiox stations, direct streams), handles playlists/albums, and rejects plain-text `!play` queries with a Persian hint.
  - `NovaCommands.dll` — adds `!sc`, `!scs`, `!radio`, `!uid`, `!come`, `!queue`, hidden panel commands and replaces `!play` / `!help` with NOVA-aware versions.
  - The plugins are compiled against the .NET Core 3.1 runtime implementation assemblies (`System.Private.CoreLib` + runtime pack) rather than the facade reference assemblies: the official TS3AudioBot binary is published trimmed, so facades such as `System.Threading.Tasks.dll` and `System.Diagnostics.Debug.dll` are absent from its single-file bundle and cannot be resolved by dynamically loaded plugins. See `plugins/src/Directory.Build.props`.
- **Data directory (`/data`):** `nova-store.json` (settings, playlists, likes, history, stats, custom radios, cached metadata), `panel-password.txt` and `.session-secret` when the corresponding env variables are not set, and `ts3bot/` (generated configs, bot identity in `bots/nova/bot.toml`, copied plugins, `ts3audiobot.db`).
- **Security:** the TS3AudioBot Web API is bound to `localhost` only (port `58913`, overridable via `TS3BOT_API_PORT`) and never exposed publicly; the internal bridge requires the per-process `NOVA_INTERNAL_TOKEN`; external images are proxied through `/api/img` with SSRF guards and a 5 MB limit. Panel cookies are `HttpOnly`, `SameSite=Lax`, 30 days, signed with HMAC-SHA256 and bound to the current panel password.

### Local Docker run (optional)

```bash
cp .env.example .env        # edit the sample values
docker build -t novats3bot .
docker run -d --name nova -p 3000:3000 -v nova-data:/data --env-file .env novats3bot
# open http://localhost:3000
```

### Project layout

```
├─ server/                  Node.js backend (Express + ws, no build step)
│  ├─ index.js · routes.js · auth.js · store.js · resolver.js · ws.js · logbus.js · util.js · config.js
│  ├─ providers/            soundcloud · youtube · spotify · radiox · ytdlp · http
│  └─ bot/                  ts3api.js · manager.js (supervisor) · status.js
├─ public/                  Persian RTL panel (index.html, css/app.css, js/app.js, fonts/, assets/)
├─ plugins/src/             C# sources of the two NOVA plugins (+ Shared/Bridge.cs)
├─ bot-assets/plugins/      compiled NovaResolver.dll & NovaCommands.dll
├─ docs/banner.jpg          README banner
├─ Dockerfile · railway.json · .env.example · LICENSE · README.md
```

### Troubleshooting

| Symptom | Fix |
| --- | --- |
| Bot does not connect | Check the live console on the bot page; verify address/port, server password and admin UID in settings; make sure the TeamSpeak voice port (default 9987) is reachable from Railway. |
| `!come` is rejected | Check the `!come` mode in settings (`everyone` / `admin` / `off`); in `admin` mode only the admin UID may use it. |
| Spotify search says credentials are missing | Set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`. Playing Spotify links works without them. |
| YouTube playback fails | The Docker image downloads the latest `yt-dlp` at build time — redeploy to refresh it. |
| Docker build fails in `apt-get` with 404 / `Unable to fetch some archives` | The current `Dockerfile` already fixes this: bullseye is EOL, so apt points at the official Debian archive (`archive.debian.org`) instead of `deb.debian.org`. Redeploy the latest commit. |
| "Bot process stopped (code 2)" / `Couldn't find libopus` | TS3AudioBot P/Invokes `libopus.so`, while `libopus0` only ships `libopus.so.0`. The Dockerfile now also installs `libopus-dev` (which just adds the unversioned `libopus.so` symlink and headers). Redeploy the latest commit. |
| `Could not load file or assembly 'System.Threading.Tasks, Version=4.1.2.0'` when playing radio or a song | The plugins referenced framework facades that are not present in the trimmed single-file TS3AudioBot bundle. The DLLs in `bot-assets/plugins` are now compiled against the .NET Core 3.1 runtime implementation assemblies; redeploy the latest commit. |
| Radio metadata/cover is empty | Check outbound access to `https://radiox.pro/api/stations`; playback of the stream itself does not depend on it. |
| Bot shows as manually disconnected | Press **Reconnect** on the dashboard / bot page. |
| Everything resets after a redeploy | No volume is mounted at `/data`. |
| Forgot the panel password | If `PANEL_PASSWORD` is set, use it. Otherwise read `/data/panel-password.txt` from the volume, or delete it to generate a new password (printed to the logs). |

### Credits & license

Built by **Mahyar** ([mahyarjafary61270-beep](https://github.com/mahyarjafary61270-beep)). Playback engine: [TS3AudioBot](https://github.com/Splamy/TS3AudioBot) by Splamy and contributors (MIT). Stream extraction: [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) + `ffmpeg`. Font: [Vazirmatn](https://github.com/rastikerdar/vazirmatn) by Saber Rastikerdar (SIL OFL 1.1). Radio stations & live metadata: [radiox.pro](https://radiox.pro).

This is an independent project, not affiliated with or endorsed by TeamSpeak Systems GmbH, Spotify, SoundCloud, YouTube or radiox. TeamSpeak is a trademark of TeamSpeak Systems GmbH.

Licensed under the [MIT License](LICENSE). © 2026 Mahyar (مهیار).

# syntax=docker/dockerfile:1
#
# NOVA — TeamSpeak 3 Music Bot (panel + TS3AudioBot 0.12.0 + yt-dlp)
#
# Runtime base is Debian bullseye on purpose: the upstream TS3AudioBot 0.12.0
# linux-x64 release is a self-contained .NET Core 3.1 application and needs
# OpenSSL 1.1 (libssl1.1) and ICU 67 (libicu67), which are only shipped by
# bullseye (bookworm moved to libssl3 / libicu72).

FROM node:22-bullseye-slim

ARG TS3AUDIOBOT_VERSION=0.12.0
ARG YTDLP_URL=https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux

ENV DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=production \
    DATA_DIR=/data \
    TS3BOT_BIN=/opt/ts3audiobot/TS3AudioBot \
    YTDLP_PATH=/usr/local/bin/yt-dlp \
    PORT=3000

# Debian 11 (bullseye) is end-of-life: its packages moved from deb.debian.org
# to archive.debian.org (deb.debian.org still lists the old indexes but returns
# 404 for the packages, which breaks apt-get install). Point apt at the archive.
# Plain http is used because ca-certificates is not part of the slim base image
# yet; Release files are still verified against the Debian archive keyring.
RUN rm -f /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources \
 && printf '%s\n' \
      'deb http://archive.debian.org/debian bullseye main' \
      'deb http://archive.debian.org/debian bullseye-updates main' \
      'deb http://archive.debian.org/debian-security bullseye-security main' \
      > /etc/apt/sources.list \
 && printf '%s\n' \
      'Acquire::Check-Valid-Until "false";' \
      'Acquire::Retries "3";' \
      > /etc/apt/apt.conf.d/99-archive

# ffmpeg + opus for audio, OpenSSL 1.1 / ICU 67 / curl for the bundled bot.
# libopus-dev is required on purpose: TS3AudioBot P/Invokes "libopus", which
# resolves to the unversioned libopus.so symlink. The runtime package libopus0
# only ships libopus.so.0, so without libopus-dev the bot exits with code 2
# ("Couldn't find libopus"). libopus-dev only adds the symlink + headers.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      ffmpeg \
      libopus0 \
      libopus-dev \
      libssl1.1 \
      libicu67 \
      libcurl4 \
      libgssapi-krb5-2 \
      zlib1g \
      libstdc++6 \
 && rm -rf /var/lib/apt/lists/*

# yt-dlp standalone build (uses the Node.js runtime on PATH for YouTube JS challenges).
RUN curl -fsSL --retry 3 --retry-delay 2 -o /usr/local/bin/yt-dlp "${YTDLP_URL}" \
 && chmod 0755 /usr/local/bin/yt-dlp \
 && /usr/local/bin/yt-dlp --version

# Upstream TS3AudioBot 0.12.0 (linux x64, self-contained): binary + WebInterface/.
RUN mkdir -p /opt/ts3audiobot \
 && curl -fsSL --retry 3 --retry-delay 2 \
      "https://github.com/Splamy/TS3AudioBot/releases/download/${TS3AUDIOBOT_VERSION}/TS3AudioBot_linux_x64.tar.gz" \
    | tar -xz -C /opt/ts3audiobot \
 && chmod 0755 /opt/ts3audiobot/TS3AudioBot \
 && ls -la /opt/ts3audiobot

WORKDIR /app

# Install production dependencies first so Docker layer caching survives code edits.
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund \
 && npm cache clean --force

# Panel server, Persian web panel, compiled NOVA plugins (DLLs).
COPY server ./server
COPY public ./public
COPY bot-assets ./bot-assets

# All persistent state (settings, playlists, history, generated bot config and
# the bot identity) lives under /data. The directory is created here; on Railway
# attach a Railway Volume mounted at /data (Dockerfile VOLUME is not supported).
RUN mkdir -p /data

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]

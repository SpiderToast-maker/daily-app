#!/usr/bin/env bash
# Builds the iOS app with xtool. Run in WSL:
#   ios/build.sh          build only  → ~/daily-ios/xtool/Daily.app
#   ios/build.sh install  build, sign and install on the connected iPhone (keeps the app's data)
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
stage="$HOME/daily-ios" # outside /mnt/c: faster, and no build files in the repo
web="$stage/Sources/Daily/Web"
mkdir -p "$web"
cp "$root"/ios/{Package.swift,xtool.yml} "$stage/"
cp "$root/icons/icon-512.png" "$stage/icon.png"
rsync -a --delete --exclude Web "$root/ios/Sources/" "$stage/Sources/"
rsync -a --delete --delete-excluded --include='/index.html' --include='/styles.css' --include='/manifest.webmanifest' \
  --include='/js/***' --include='/data/***' --include='/icons/***' --exclude='*' "$root/" "$web/"
cd "$stage"
if [ "${1:-}" = install ]; then xtool dev run -c release; else xtool dev build -c release; fi

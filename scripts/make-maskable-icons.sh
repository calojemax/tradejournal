#!/usr/bin/env bash
# Kart 10 (A2-32): maskable ikonlar icons/icon-512.png'den üretilir. Mevcut ikon dosyaları DEĞİŞMEZ
# (build-apk.yml canlıdan icon-512.png indiriyor). Simge tuvalin ortadaki %80'lik alanına küçültülür,
# kenar boşluğu kaynağın köşe rengiyle (siyah, #000000) doldurulur; böylece başlatıcının maskesi
# (daire, damla, yuvarlak kare) simgeyi kesmez. Çıktı: icons/icon-maskable-192.png, icons/icon-maskable-512.png.
# Gereken: ImageMagick (convert). Kullanım: bash scripts/make-maskable-icons.sh
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=icons/icon-512.png
for SIZE in 192 512; do
  INNER=$(( SIZE * 80 / 100 ))
  convert "$SRC" -filter Lanczos -resize "${INNER}x${INNER}" \
    -background '#000000' -gravity center -extent "${SIZE}x${SIZE}" \
    -alpha off -strip -define png:exclude-chunks=date,time \
    "icons/icon-maskable-${SIZE}.png"
done
identify icons/icon-maskable-*.png

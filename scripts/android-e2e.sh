#!/usr/bin/env bash
# Kart 3.8 — Android emülatöründe debug APK duman testi (CI: android.yml → emulator-smoke işi).
#
# android-emulator-runner eyleminin `script:` girdisi her satırı ayrı kabukta koşar; bu yüzden bütün
# adımlar bu betikte. Emülatör açık ve adb bağlı olmalı.
#   Kullanım: bash scripts/android-e2e.sh [apk-yolu]
#   Çıktı:    test-results/android/ (ekran görüntüleri, ag-ozeti.json, logcat.txt, cihaz.txt)
#
# Gerçek Firebase'e istek gitmemesi için emülatör UÇAK MODUNA alınır (girişsiz yerel mod internet
# gerektirmez); testler ayrıca WebView'ın her dış isteğini kaydeder (A-05) ve iş özetine yazar.
set -euo pipefail

APK=${1:-android/app/build/outputs/apk/debug/app-debug.apk}
PAKET=${ANDROID_PAKET:-com.calojemax.tradelog}
OUT=test-results/android
mkdir -p "$OUT"

if [ -z "${ADB:-}" ]; then
  if [ -n "${ANDROID_HOME:-}" ] && [ -x "$ANDROID_HOME/platform-tools/adb" ]; then
    ADB="$ANDROID_HOME/platform-tools/adb"
  else
    ADB=adb
  fi
fi
export ADB ANDROID_PAKET="$PAKET"

test -f "$APK" || { echo "::error::APK yok: $APK"; exit 1; }

# ── Cihaz hazırlığı (Kart 3.8, 2. CI koşusu: kurulumda "adb: failed to run abb_exec. Error: device offline") ──
# Emülatör eylemi "booted" dedikten sonra adb bağlantısı kısa süre "offline"a düşebiliyor (ilk koşuda geçti,
# ikincide düştü: yarış). Her adb adımından önce cihazın gerçekten hazır olduğu yoklanır; offline'da
# `adb reconnect offline` ile bağlantı yenilenir; kurulum sınırlı sayıda yeniden denenir.
# Zaman aşımları (gerekçe): açılış zaten eylemde tamamlandı (~40-50 s); burada yalnızca bağlantı kopmasının
# toparlanması beklenir. wait-for-device 60 s (yeniden bağlanma normalde birkaç saniye), boot_completed ve
# paket yöneticisi 120 s (sistem sunucusu yeniden başlarsa), kararlılık 3 ardışık başarılı yoklama,
# kurulum denemesi başına 180 s (APK ~birkaç MB; ilk koşuda 3 s sürdü, dex2oat yavaşlığına pay), en fazla 3 deneme.
adb_cevap() { timeout 15 "$ADB" shell "$@" 2>/dev/null | tr -d '\r'; }

cihaz_hazir_bekle() {
  local bitis=$(( $(date +%s) + 120 )) ardisik=0
  if ! timeout 60 "$ADB" wait-for-device; then
    echo "wait-for-device zaman aşımı; adb reconnect offline"
    "$ADB" reconnect offline || true
    timeout 60 "$ADB" wait-for-device || return 1
  fi
  while [ "$(date +%s)" -lt "$bitis" ]; do
    if [ "$(adb_cevap getprop sys.boot_completed)" = "1" ] && [[ "$(adb_cevap pm path android)" == package:* ]]; then
      ardisik=$(( ardisik + 1 ))
      [ "$ardisik" -ge 3 ] && return 0
    else
      ardisik=0
      if [[ "$("$ADB" get-state 2>&1 || true)" == *offline* ]]; then
        echo "cihaz offline; adb reconnect offline"
        "$ADB" reconnect offline || true
        timeout 60 "$ADB" wait-for-device || true
      fi
    fi
    sleep 1
  done
  return 1
}

apk_kur() {
  local deneme
  for deneme in 1 2 3; do
    cihaz_hazir_bekle || { echo "::warning::cihaz hazır değil (deneme $deneme)"; continue; }
    if timeout 180 "$ADB" install -r -t "$APK"; then return 0; fi
    echo "::warning::APK kurulumu başarısız (deneme $deneme/3); bağlantı yenileniyor"
    "$ADB" reconnect offline || true
    sleep 5
  done
  return 1
}

cihaz_hazir_bekle || { echo "::error::emülatör hazır değil (boot_completed / paket yöneticisi / adb bağlantısı)"; "$ADB" devices -l || true; exit 1; }

# İnternet kapalı (uçak modu). Komut yoksa uyarı: testler istekleri yine de kaydeder ve A-05 denetler.
"$ADB" shell cmd connectivity airplane-mode enable || echo "::warning::uçak modu açılamadı; ağ yalnızca gözlemleniyor"

{
  echo "Android: $("$ADB" shell getprop ro.build.version.release | tr -d '\r') (API $("$ADB" shell getprop ro.build.version.sdk | tr -d '\r'))"
  echo "Görüntü: $("$ADB" shell getprop ro.build.fingerprint | tr -d '\r')"
  echo "WebView: $("$ADB" shell dumpsys webviewupdate | grep -i 'Current WebView package' | head -n 1 | tr -d '\r' || true)"
  echo "Uçak modu: $("$ADB" shell settings get global airplane_mode_on | tr -d '\r')"
} | tee "$OUT/cihaz.txt"

# Uçak modu geçişi adb bağlantısını kısa süre etkileyebilir: kurulum apk_kur içinde hazır olma yoklamasından sonra.
t0=$(date +%s)
apk_kur || { echo "::error::APK 3 denemede kurulamadı"; "$ADB" devices -l || true; exit 1; }
echo "Kurulum: $(( $(date +%s) - t0 )) s" | tee -a "$OUT/cihaz.txt"

# logcat kurulumdan sonra başlar (bağlantı koparsa yarım kalan logcat süreci kurulumu etkilemesin)
cihaz_hazir_bekle || { echo "::error::kurulumdan sonra cihaz hazır değil"; exit 1; }
"$ADB" logcat -c || true
"$ADB" logcat -v time > "$OUT/logcat.txt" 2>&1 &
LOGCAT_PID=$!
trap 'kill "$LOGCAT_PID" 2>/dev/null || true' EXIT

t1=$(date +%s)
set +e
npx playwright test -c playwright.android.config.mjs
rc=$?
set -e
echo "Duman testi: $(( $(date +%s) - t1 )) s, çıkış kodu $rc" | tee -a "$OUT/cihaz.txt"

# Uygulamanın kendi süreç kayıtları (çökme/ANR araması için ayrı dosya)
grep -E "AndroidRuntime|FATAL|ANR in|Capacitor|chromium" "$OUT/logcat.txt" > "$OUT/logcat-uygulama.txt" || true

# Tanı iş log'unda da görünsün (artefakt indirilemeyen ortamlar için): ağ/hata özeti ve WebView konsolu.
echo "::group::Ağ ve hata özeti (ag-ozeti.json)"
cat "$OUT/ag-ozeti.json" 2>/dev/null || echo "ag-ozeti.json yok"
echo "::endgroup::"
echo "::group::logcat: Capacitor/WebView konsolu (son 200 satır)"
grep -E "Capacitor|chromium|CONSOLE" "$OUT/logcat.txt" | tail -n 200 || true
echo "::endgroup::"

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo '### TradeLog Android emülatör duman testi'
    echo '```'
    cat "$OUT/cihaz.txt"
    echo '```'
    if [ -f "$OUT/ag-ozeti.json" ]; then
      # shellcheck disable=SC2016  # JavaScript kodu: kabuk genişletmesi istenmiyor
      node -e '
        const o = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
        console.log("Süreler (ms): " + JSON.stringify(o.sureler));
        console.log("");
        console.log("Dış istek: " + o.disIstekSayisi + " (Firebase/Google: " + o.firebaseIstekleri.length + ")");
        for (const r of o.disIstekler.slice(0, 20)) console.log("- `" + r.yontem + " " + r.url + "` " + r.sonuc);
        console.log("");
        console.log("Konsol/sayfa hatası: " + o.hatalar.length);
        for (const h of o.hatalar.slice(0, 20)) console.log("- " + h.slice(0, 300).replace(/\n/g, " "));
        console.log("");
        console.log("Bilinen (kabuk kaynaklı, denetimden düşülen): " + (o.bilinenGurultu || []).length);
        for (const h of (o.bilinenGurultu || []).slice(0, 10)) console.log("- " + h.slice(0, 300));
        console.log("");
        console.log("4xx/5xx yanıt: " + (o.hataliYanitlar || []).length);
        for (const h of (o.hataliYanitlar || []).slice(0, 20)) console.log("- `" + h + "`");
      ' "$OUT/ag-ozeti.json"
    fi
  } >> "$GITHUB_STEP_SUMMARY"
fi

exit "$rc"

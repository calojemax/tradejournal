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

"$ADB" wait-for-device
for _ in $(seq 1 90); do
  [ "$("$ADB" shell getprop sys.boot_completed | tr -d '\r')" = "1" ] && break
  sleep 2
done
[ "$("$ADB" shell getprop sys.boot_completed | tr -d '\r')" = "1" ] || { echo "::error::emülatör açılmadı"; exit 1; }

# İnternet kapalı (uçak modu). Komut yoksa uyarı: testler istekleri yine de kaydeder ve A-05 denetler.
"$ADB" shell cmd connectivity airplane-mode enable || echo "::warning::uçak modu açılamadı; ağ yalnızca gözlemleniyor"

{
  echo "Android: $("$ADB" shell getprop ro.build.version.release | tr -d '\r') (API $("$ADB" shell getprop ro.build.version.sdk | tr -d '\r'))"
  echo "Görüntü: $("$ADB" shell getprop ro.build.fingerprint | tr -d '\r')"
  echo "WebView: $("$ADB" shell dumpsys webviewupdate | grep -i 'Current WebView package' | head -n 1 | tr -d '\r' || true)"
  echo "Uçak modu: $("$ADB" shell settings get global airplane_mode_on | tr -d '\r')"
} | tee "$OUT/cihaz.txt"

"$ADB" logcat -c || true
"$ADB" logcat -v time > "$OUT/logcat.txt" 2>&1 &
LOGCAT_PID=$!
trap 'kill "$LOGCAT_PID" 2>/dev/null || true' EXIT

t0=$(date +%s)
"$ADB" install -r -t "$APK"
echo "Kurulum: $(( $(date +%s) - t0 )) s" | tee -a "$OUT/cihaz.txt"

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

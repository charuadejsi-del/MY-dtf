#!/usr/bin/env bash
# Installe l'essai sur l'émulateur, l'ouvre, puis passe chaque écran avec des données d'exemple.
set -uo pipefail
mkdir -p shots
{ adb shell dumpsys media.camera | head -40; adb shell pm list features | grep camera; } > shots/camera.txt 2>&1
adb shell settings put system screen_off_timeout 1800000
adb install -r out/debieb-Essai.apk || exit 1
adb logcat -c
adb shell monkey -p com.mydtf.essai.client -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 9; adb exec-out screencap -p > shots/00_langue.png
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml shots/ui.xml >/dev/null 2>&1
b=$(python3 - <<'P'
import re
s=open('shots/ui.xml',encoding='utf8').read()
m=re.search(r'text="العربية"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',s)
print((int(m[1])+int(m[3]))//2,(int(m[2])+int(m[4]))//2) if m else print('')
P
)
[ -n "$b" ] && adb shell input tap $b; sleep 6; adb exec-out screencap -p > shots/00_connexion.png
adb logcat -d -b crash > shots/crash.txt; adb shell pidof com.mydtf.essai.client || { echo "::error::l'application s'est fermée"; cat shots/crash.txt; exit 1; }
adb uninstall com.mydtf.essai.client >/dev/null
adb install -r out/debug.apk && adb install -r out/test.apk || exit 1
adb shell rm -rf /sdcard/shots; adb shell mkdir -p /sdcard/shots
# Premier démarrage du clavier de l'émulateur : il recrée l'écran en cours, donc une saisie à blanc d'abord.
adb shell am instrument -w -e class com.mydtf.client.liquid.LiquidScreensTest#typeNumber com.mydtf.essai.client.test/androidx.test.runner.AndroidJUnitRunner > /dev/null 2>&1 || true
adb shell am instrument -w -e class com.mydtf.client.liquid.LiquidScreensTest com.mydtf.essai.client.test/androidx.test.runner.AndroidJUnitRunner | tee shots/tests.txt
adb pull /sdcard/shots/. shots/ >/dev/null
adb logcat -d -b crash > shots/crash.txt
adb logcat -d | grep -E "QrCamera|QrReader|CameraX|CameraValidator|Camera2CameraFactory|RuntimeShader|SkSL|RenderEffect|FilmLoop|Choreographer: Skipped" | head -160 > shots/gpu.txt || true
grep -q "^OK (" shots/tests.txt

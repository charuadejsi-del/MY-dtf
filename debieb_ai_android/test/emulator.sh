#!/bin/sh
# Ouvre l'application dans un vrai Android et vérifie qu'elle affiche le site sans barre d'adresse.
mkdir -p shots; : > shots/info.txt
say() { echo "$*" | tee -a shots/info.txt; }
top() { adb shell dumpsys activity activities | grep -m1 topResumedActivity | sed 's/.*u0 //'; }
adb install -r debieb-AI.apk
adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent com.android.chrome
say "$(adb shell dumpsys package com.android.chrome | grep -m1 versionName)"
for run in 1 2; do
  adb logcat -c
  adb shell am start -W -n com.mydtf.ai/com.google.androidbrowserhelper.trusted.LauncherActivity >/dev/null
  for t in 03 08 15 25 40; do
    case $t in 03) s=3;; 08) s=5;; 15) s=7;; 25) s=10;; 40) s=15;; esac
    sleep $s; say "essai $run, $t s : $(top)"; adb exec-out screencap -p > shots/$run-$t.png
  done
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml shots/ui-$run.xml >/dev/null 2>&1
  if grep -q 'com.android.chrome' shots/ui-$run.xml; then
    grep -q 'id/url_bar' shots/ui-$run.xml && say "essai $run : barre d'adresse visible" || say "essai $run : plein écran"
    grep -q 'مساعد المدير' shots/ui-$run.xml && say "essai $run : page de connexion debieb AI affichée"
  else say "essai $run : l'application n'est plus à l'écran"; fi
  adb logcat -d -v brief | grep -iE "AndroidRuntime|FATAL|chromium|TWA|TrustedWeb|OriginVerif|DigitalAsset|am_crash|has died|Killing|Force finishing|lowmemory" | grep -viE "gms|vending" | tail -120 > shots/log-$run.txt
  adb shell input keyevent KEYCODE_HOME; sleep 2
done

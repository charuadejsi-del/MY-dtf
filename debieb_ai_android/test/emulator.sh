#!/bin/sh
# Ouvre l'application dans un vrai Android et vérifie qu'elle affiche le site sans barre d'adresse.
set -e
mkdir -p shots
adb install -r debieb-AI.apk
adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent com.android.chrome
adb shell dumpsys package com.android.chrome | grep -m1 versionName | tee shots/info.txt
adb shell am start -W -n com.mydtf.ai/com.google.androidbrowserhelper.trusted.LauncherActivity
sleep 4; adb exec-out screencap -p > shots/1-ouverture.png
sleep 26; adb exec-out screencap -p > shots/2-connexion.png
adb shell uiautomator dump /sdcard/ui.xml >/dev/null; adb pull /sdcard/ui.xml shots/ui.xml >/dev/null
adb shell dumpsys activity activities | grep -m3 -E "topResumedActivity|ResumedActivity" | tee -a shots/info.txt
if grep -q 'id/url_bar' shots/ui.xml; then echo "BARRE D'ADRESSE VISIBLE" | tee -a shots/info.txt; else echo "plein écran" | tee -a shots/info.txt; fi
grep -q 'debieb AI' shots/ui.xml && echo "page debieb AI affichée" | tee -a shots/info.txt || echo "page non reconnue" | tee -a shots/info.txt
adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell input swipe 500 1700 500 500 300; sleep 3; adb exec-out screencap -p > shots/3-icone.png

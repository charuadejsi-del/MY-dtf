#!/bin/sh
# Essaie l'application dans un vrai Android : version signée d'abord, puis version d'essai pilotée par test/check.py.
mkdir -p shots; : > shots/info.txt
python3 test/check.py 2>&1 | tee -a shots/info.txt
adb logcat -d -v time | grep -E "com.mydtf.ai|chromium|AndroidRuntime|FATAL|SpeechRecogn|WebView" | cut -c1-300 | tail -300 > shots/log.txt
grep -q "ESSAI TERMINÉ" shots/info.txt

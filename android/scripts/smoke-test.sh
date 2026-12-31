#!/usr/bin/env bash
set -euo pipefail
PKG=pe.clubdeportivosallac.pchirhua
ACT="$PKG/.MainActivity"
adb wait-for-device
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am force-stop "$PKG"
adb logcat -c
adb shell am start -W -n "$ACT"
sleep 8
adb shell dumpsys package "$PKG" | grep -F 'versionName=1.0.1'
adb shell dumpsys activity activities > android-artifact/android-activities.txt
adb logcat -d -v brief > android-artifact/android-launch-log.txt
if grep -Fq "FATAL EXCEPTION" android-artifact/android-launch-log.txt && grep -Fq "Process: $PKG" android-artifact/android-launch-log.txt; then
  echo "ERROR: la aplicación sufrió un cierre inesperado"; exit 1
fi
grep -E 'SallacLauncher.*Portal opened with (Custom Tabs|standard browser)' android-artifact/android-launch-log.txt
adb shell am force-stop "$PKG"
adb shell am start -W -n "$ACT"
sleep 4
adb logcat -d -v brief > android-artifact/android-launch-log.txt
if grep -Fq "FATAL EXCEPTION" android-artifact/android-launch-log.txt && grep -Fq "Process: $PKG" android-artifact/android-launch-log.txt; then
  echo "ERROR: cierre inesperado al abrir de nuevo"; exit 1
fi
echo "PASS: instalación, apertura del portal en navegador y reapertura sin fallo de la aplicación"

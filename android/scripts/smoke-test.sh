#!/usr/bin/env bash
set -euo pipefail
PKG=pe.clubdeportivosallac.pchirhua
ACT="$PKG/.MainActivity"
adb wait-for-device
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am force-stop "$PKG"
adb logcat -c
adb shell am start -W -n "$ACT"
# Android can relaunch the activity for configuration changes on first boot.
# Poll for an actual browser handoff rather than a fixed eight-second timeout.
for i in $(seq 1 20); do
  adb logcat -d -s SallacLauncher:I > android-artifact/launcher-progress.txt
  if grep -Eq 'Portal opened with (Custom Tabs|standard browser)' android-artifact/launcher-progress.txt; then break; fi
  sleep 2
done
adb shell dumpsys package "$PKG" | grep -F 'versionName=1.0.2'
adb shell dumpsys activity activities > android-artifact/android-activities.txt
adb logcat -d -v brief > android-artifact/android-launch-log.txt
if grep -Fq "FATAL EXCEPTION" android-artifact/android-launch-log.txt && grep -Fq "Process: $PKG" android-artifact/android-launch-log.txt; then
  echo "ERROR: la aplicación sufrió un cierre inesperado"; exit 1
fi
grep -E 'SallacLauncher.*Portal opened with (Custom Tabs|standard browser)' android-artifact/android-launch-log.txt
adb shell am force-stop "$PKG"
adb shell am start -W -n "$ACT"
for i in $(seq 1 10); do
  if [ "$(adb logcat -d -s SallacLauncher:I | grep -Ec 'Portal opened with (Custom Tabs|standard browser)' || true)" -ge 2 ]; then break; fi
  sleep 2
done
adb logcat -d -v brief > android-artifact/android-launch-log.txt
if grep -Fq "FATAL EXCEPTION" android-artifact/android-launch-log.txt && grep -Fq "Process: $PKG" android-artifact/android-launch-log.txt; then
  echo "ERROR: cierre inesperado al abrir de nuevo"; exit 1
fi
test "$(grep -Ec 'SallacLauncher.*Portal opened with (Custom Tabs|standard browser)' android-artifact/android-launch-log.txt)" -ge 2
echo "PASS: instalación, apertura del portal en navegador y reapertura sin fallo de la aplicación"

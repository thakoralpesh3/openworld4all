#!/usr/bin/env bash
set -uo pipefail

mkdir -p test-reports/phone test-reports/tv
export ECR_REAL_ADB="$(command -v adb)"
export PATH="$PWD/mobile-agent-testers/scripts/android/shim:$PATH"

tap_18_plus_gate() {
  local out_dir="$1"
  local pkg="$2"
  local screen_file="$out_dir/screen_00_age_gate.txt"
  local i
  for i in 1 2 3 4 5 6; do
    sleep 4
    python3 mobile-agent-testers/scripts/android/screen.py "$out_dir" 00_age_gate > "$screen_file" || true
    if grep -q "Confirm 18+" "$screen_file"; then
      break
    fi
  done
  cat "$screen_file"
  local coords
  coords=$(python3 -c '
import re, sys
txt = open(sys.argv[1]).read()
cb = re.search(r"18 years or older.*?centre=\((\d+),(\d+)\)", txt) or re.search(r"check.*?centre=\((\d+),(\d+)\)", txt, re.I)
btn = re.search(r"Confirm 18\+.*?centre=\((\d+),(\d+)\)", txt)
if not cb or not btn:
    sys.stderr.write("Missing 18+ gate controls for " + sys.argv[2] + "\n" + txt + "\n")
    sys.exit(1)
print(cb.group(1), cb.group(2), btn.group(1), btn.group(2))
' "$screen_file" "$pkg")
  read -r CB_X CB_Y ENTER_X ENTER_Y <<< "$coords"
  adb shell input tap "$CB_X" "$CB_Y"
  sleep 1
  adb shell input tap "$ENTER_X" "$ENTER_Y"
  sleep 12
}

echo "=== Testing Smartphone APK (com.openworld4all.app) ==="
adb wait-for-device
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 0
adb install -r -g "apks/Openworld4All-smartphone.apk"
adb logcat -c
adb shell monkey -p "com.openworld4all.app" -c android.intent.category.LAUNCHER 1
tap_18_plus_gate "test-reports/phone" "com.openworld4all.app"

python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01 | tee test-reports/phone/screen_01.txt
# Test Home vertical touch scroll (starting on hero/body) and card-shelf touch scroll
adb shell input swipe 540 1650 540 450 350
sleep 2
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01b | tee test-reports/phone/screen_01b.txt
adb shell input swipe 540 1650 540 450 350
sleep 2
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01c | tee test-reports/phone/screen_01c.txt
# Test horizontal touch scroll on a shelf, then scroll cleanly back to top via Scroll-to-Top button
adb shell input swipe 900 1200 180 1200 300
sleep 1
adb shell input tap 970 2061
sleep 3

# Open Hero Details Page ("Watch Now") -> verify VidZee HD default, 17 server clusters, metadata, trailers, cast & related
adb shell input tap 208 1613
sleep 5
adb get-state
timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 02 | tee test-reports/phone/screen_02.txt || true
adb shell input swipe 540 1900 540 500 400
sleep 2
timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 03 | tee test-reports/phone/screen_03.txt || true
adb shell input swipe 540 1900 540 500 400
sleep 2
timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 04 | tee test-reports/phone/screen_04.txt || true
adb shell input swipe 540 1900 540 500 400
sleep 2
timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 04b | tee test-reports/phone/screen_04b.txt || true
adb shell input keyevent KEYCODE_BACK
sleep 2

# Verify in-place APK reinstall/upgrade WITHOUT uninstalling AND localStorage persistence
timeout 20 adb wait-for-device
adb shell am force-stop "com.openworld4all.app"
adb install -r "apks/Openworld4All-smartphone.apk"
adb shell monkey -p "com.openworld4all.app" -c android.intent.category.LAUNCHER 1
sleep 8
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01d_upgrade | tee test-reports/phone/screen_01d_upgrade.txt
grep -q "Continue Watching" test-reports/phone/screen_01d_upgrade.txt

# Open TV Shows tab via bottom nav -> Watch Now -> verify seasons, episodes & TV details scroll
adb shell input tap 452 2256
sleep 5
adb shell input tap 208 1613
sleep 6
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 05 | tee test-reports/phone/screen_05.txt
adb shell input swipe 540 1900 540 500 400
sleep 2
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 05b | tee test-reports/phone/screen_05b.txt
adb shell input keyevent KEYCODE_BACK
sleep 2

# Open Settings modal via bottom nav -> verify themes, VidZee HD default, Check for Updates & scroll
adb shell input tap 985 2256
sleep 2
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 06 | tee test-reports/phone/screen_06.txt
adb shell input tap 291 1633
sleep 3
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 06c | tee test-reports/phone/screen_06c.txt
adb shell input swipe 540 1600 540 900 350
sleep 1
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 06b | tee test-reports/phone/screen_06b.txt
adb shell input keyevent KEYCODE_BACK
sleep 2
python3 mobile-agent-testers/scripts/android/crawl.py "$PWD/test-reports/phone/crawl" --app-id "com.openworld4all.app" --persona anna --taps 24 --minutes 4 || true
adb logcat -d -s AndroidRuntime:E capacitor:E > test-reports/phone/logcat_errors.txt || true

echo "=== Testing Android TV APK (com.openworld4all.tv) ==="
timeout 30 adb wait-for-device
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1
adb install -r -g "apks/Openworld4All-android-tv.apk"
adb logcat -c
adb shell monkey -p "com.openworld4all.tv" -c android.intent.category.LAUNCHER 1
tap_18_plus_gate "test-reports/tv" "com.openworld4all.tv"

python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 01 | tee test-reports/tv/screen_01.txt
adb shell input tap 210 1190
sleep 5
python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 02 | tee test-reports/tv/screen_02.txt
adb shell input keyevent KEYCODE_BACK
sleep 1
python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 03 | tee test-reports/tv/screen_03.txt
# Open Settings on Android TV APK and run live Check for Updates
adb shell input tap 985 2256
sleep 2
adb shell input tap 291 1633
sleep 3
python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 04 | tee test-reports/tv/screen_04.txt
adb shell input keyevent KEYCODE_BACK
adb logcat -d -s AndroidRuntime:E capacitor:E > test-reports/tv/logcat_errors.txt || true

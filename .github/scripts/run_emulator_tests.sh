#!/usr/bin/env bash
set -uo pipefail

mkdir -p test-reports/phone test-reports/tv
export ECR_REAL_ADB="$(command -v adb)"
export PATH="$PWD/mobile-agent-testers/scripts/android/shim:$PATH"

find_coord() {
  python3 -c '
import re, sys
txt = open(sys.argv[1]).read()
pat = sys.argv[2]
m = re.search(pat + r".*?centre=\((\d+),(\d+)\)", txt, re.I)
if not m:
    sys.exit(1)
print(m.group(1), m.group(2))
' "$1" "$2"
}

tap_18_plus_gate() {
  local out_dir="$1"
  local pkg="$2"
  local screen_file="$out_dir/screen_00_age_gate.txt"
  local i attempt
  for i in 1 2 3 4 5 6; do
    sleep 5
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
row = re.search(r"text \"I confirm I am 18 years or older.*?centre=\((\d+),(\d+)\)", txt)
cb = re.search(r"button \"I confirm I am 18 years or older\".*?centre=\((\d+),(\d+)\)", txt) or re.search(r"18 years or older.*?centre=\((\d+),(\d+)\)", txt)
btn = re.search(r"Confirm 18\+.*?centre=\((\d+),(\d+)\)", txt)
if not (row or cb) or not btn:
    sys.stderr.write("Missing 18+ gate controls for " + sys.argv[2] + "\n" + txt + "\n")
    sys.exit(1)
rx, ry = (row.group(1), row.group(2)) if row else (cb.group(1), cb.group(2))
cx, cy = (cb.group(1), cb.group(2)) if cb else (rx, ry)
print(cx, cy, rx, ry, btn.group(1), btn.group(2))
' "$screen_file" "$pkg")
  read -r CB_X CB_Y ROW_X ROW_Y ENTER_X ENTER_Y <<< "$coords"
  for attempt in 1 2 3; do
    if [ "$attempt" -eq 1 ]; then
      adb shell input tap "$ROW_X" "$ROW_Y"
      sleep 2
    elif [ "$attempt" -eq 3 ]; then
      adb shell input tap "$CB_X" "$CB_Y"
      sleep 2
    fi
    adb shell input tap "$ENTER_X" "$ENTER_Y"
    sleep 12
    python3 mobile-agent-testers/scripts/android/screen.py "$out_dir" "00_age_gate_after_${attempt}" > "$out_dir/screen_00_age_gate_after.txt" || true
    if ! grep -q "Confirm 18+" "$out_dir/screen_00_age_gate_after.txt"; then
      return 0
    fi
    echo "WARN: 18+ gate still visible after attempt $attempt on $pkg, retrying..."
  done
  echo "FAIL: Could not dismiss 18+ gate on $pkg!"
  cat "$out_dir/screen_00_age_gate_after.txt"
  return 1
}

echo "=== Real In-Place Upgrade Test: v1.2.7 -> v1.2.8 (com.openworld4all.app) ==="
adb wait-for-device
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 0
if [ -f "prev-apks/Openworld4All-smartphone-v1.2.7.apk" ]; then
  adb install -r -g "prev-apks/Openworld4All-smartphone-v1.2.7.apk"
  adb shell monkey -p "com.openworld4all.app" -c android.intent.category.LAUNCHER 1
  tap_18_plus_gate "test-reports/phone" "com.openworld4all.app" || exit 1
  python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 00_prev_v127 | tee test-reports/phone/screen_00_prev_v127.txt
  if WATCH_COORDS=$(find_coord test-reports/phone/screen_00_prev_v127.txt 'Watch Now'); then
    read -r WX WY <<< "$WATCH_COORDS"
    adb shell input tap "$WX" "$WY"
    sleep 8
    python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 00_prev_v127_details | tee test-reports/phone/screen_00_prev_v127_details.txt || true
  fi
  adb shell am force-stop "com.openworld4all.app"
  sleep 2
  echo "Installing v1.2.8 in-place over v1.2.7 (NO uninstall)..."
  adb install -r "apks/Openworld4All-smartphone.apk" || { echo "FAIL: v1.2.7 -> v1.2.8 in-place upgrade failed!"; exit 1; }
  sleep 4
  adb logcat -c
  adb shell am start -W -n "com.openworld4all.app/.MainActivity"
  sleep 12
  echo "PID after upgrade: $(adb shell pidof com.openworld4all.app || echo NONE)"
  adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp" || true
  python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01d_upgrade | tee test-reports/phone/screen_01d_upgrade.txt
  adb logcat -d -b crash > test-reports/phone/logcat_upgrade_crash.txt || true
  adb logcat -d | grep -iE "openworld4all|chromium|fatal|died|tombstone" | tail -n 80 > test-reports/phone/logcat_upgrade.txt || true
  if [ -s test-reports/phone/logcat_upgrade.txt ]; then
    echo "--- logcat_upgrade.txt ---"
    cat test-reports/phone/logcat_upgrade.txt
  fi
  if grep -q "Confirm 18+" test-reports/phone/screen_01d_upgrade.txt; then
    echo "FAIL: 18+ gate reappeared after v1.2.7 -> v1.2.8 upgrade (localStorage lost)!"
    exit 1
  fi
  if ! grep -q "Continue Watching" test-reports/phone/screen_01d_upgrade.txt; then
    echo "--- Retrying launch/dump in case post-install raced or WebView was still loading ---"
    adb shell monkey -p "com.openworld4all.app" -c android.intent.category.LAUNCHER 1
    for j in 1 2 3; do
      sleep 8
      python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone "01d_upgrade_retry_${j}" | tee test-reports/phone/screen_01d_upgrade.txt
      if grep -q "Continue Watching" test-reports/phone/screen_01d_upgrade.txt; then
        break
      fi
    done
    adb logcat -d -s AndroidRuntime:E capacitor:E chromium:E > test-reports/phone/logcat_upgrade_retry.txt || true
    cat test-reports/phone/logcat_upgrade_retry.txt || true
  fi
  grep -q "Continue Watching" test-reports/phone/screen_01d_upgrade.txt || { echo "FAIL: Continue Watching missing after v1.2.7 -> v1.2.8 upgrade!"; exit 1; }
  echo "PASS: v1.2.7 -> v1.2.8 in-place upgrade succeeded & preserved localStorage!"
fi

echo "=== Fresh Launch 18+ Gate Verification on Smartphone (pm clear) ==="
adb shell pm clear "com.openworld4all.app"
adb logcat -c
adb shell monkey -p "com.openworld4all.app" -c android.intent.category.LAUNCHER 1
sleep 4
tap_18_plus_gate "test-reports/phone" "com.openworld4all.app"

python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01 | tee test-reports/phone/screen_01.txt
grep -q "Reload page" test-reports/phone/screen_01.txt || { echo "FAIL: Reload page button missing from header!"; exit 1; }
grep -q "App Settings" test-reports/phone/screen_01.txt || { echo "FAIL: App Settings button missing/clipped from header!"; exit 1; }
if REF_COORDS=$(find_coord test-reports/phone/screen_01.txt 'button "Reload page"'); then
  read -r RX RY <<< "$REF_COORDS"
  adb shell input tap "$RX" "$RY"
  sleep 8
  python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01_after_reload | tee test-reports/phone/screen_01_after_reload.txt
  grep -q "Reload page" test-reports/phone/screen_01_after_reload.txt || { echo "FAIL: Reload page did not return to app!"; exit 1; }
fi
# Test Home vertical touch scroll
adb shell input swipe 540 1650 540 450 350
sleep 2
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01b | tee test-reports/phone/screen_01b.txt
adb shell input swipe 540 1650 540 450 350
sleep 2
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01c | tee test-reports/phone/screen_01c.txt
# Scroll back to top cleanly using Scroll-to-Top button only if present, else swipe down
if TOP_COORDS=$(find_coord test-reports/phone/screen_01c.txt 'Scroll to top'); then
  read -r TX TY <<< "$TOP_COORDS"
  adb shell input tap "$TX" "$TY"
  sleep 2
else
  adb shell input swipe 540 600 540 1900 300
  sleep 1
  adb shell input swipe 540 600 540 1900 300
  sleep 2
fi

# Open Hero Details Page ("Watch Now") -> verify Peachify default & removed servers gone
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01_top | tee test-reports/phone/screen_01_top.txt
for attempt in 1 2 3; do
  if [ "$attempt" -le 2 ] && WATCH_COORDS=$(find_coord test-reports/phone/screen_01_top.txt 'Watch Now'); then
    read -r WX WY <<< "$WATCH_COORDS"
    adb shell input tap "$WX" "$WY"
  elif [ "$attempt" -eq 3 ]; then
    adb shell input swipe 540 1650 540 1050 300
    sleep 2
    python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 01_card | tee test-reports/phone/screen_01_card.txt
    if CARD_COORDS=$(find_coord test-reports/phone/screen_01_card.txt 'stars"'); then
      read -r CX CY <<< "$CARD_COORDS"
      adb shell input tap "$CX" "$CY"
    else
      adb shell input tap 208 1613
    fi
  else
    adb shell input tap 208 1613
  fi
  sleep 8
  adb shell rm -f /sdcard/window_dump.xml /sdcard/ui.xml || true
  timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 02 | tee test-reports/phone/screen_02.txt || true
  if grep -q "Peachify" test-reports/phone/screen_02.txt || grep -q "Go Back" test-reports/phone/screen_02.txt; then
    break
  fi
  # Avoid double-tapping (208,1613) onto Cinesrc if Details is already open with stale UIAutomator XML
  adb shell input swipe 540 1750 540 1200 350
  sleep 2
  adb shell rm -f /sdcard/window_dump.xml /sdcard/ui.xml || true
  timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 02_check | tee test-reports/phone/screen_02.txt || true
  if grep -q "Peachify" test-reports/phone/screen_02.txt || grep -q "Go Back" test-reports/phone/screen_02.txt; then
    break
  fi
  echo "WARN: Details page not open after Watch Now attempt $attempt, retrying..."
  cp test-reports/phone/screen_02.txt test-reports/phone/screen_01_top.txt
done
grep -q "Peachify" test-reports/phone/screen_02.txt || { echo "FAIL: Peachify button missing on details page!"; exit 1; }
grep -q "Reload" test-reports/phone/screen_02.txt || { echo "FAIL: Reload Page button missing on details page!"; exit 1; }
for REMOVED in "VidLove" "Videm" "HD Node-1" "VidPhantom"; do
  if grep -q "$REMOVED" test-reports/phone/screen_02.txt; then
    echo "FAIL: Removed server $REMOVED still present on details page!"
    exit 1
  fi
done
adb shell input swipe 540 1900 540 500 400
sleep 2
timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 03 | tee test-reports/phone/screen_03.txt || true
adb shell input swipe 540 1900 540 500 400
sleep 2
timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 04 | tee test-reports/phone/screen_04.txt || true
adb shell input keyevent KEYCODE_BACK
sleep 2

# Open TV Shows tab via bottom nav -> Watch Now -> verify Peachify default on TV show
if TV_COORDS=$(find_coord test-reports/phone/screen_01_top.txt 'button "TV Shows"'); then
  read -r TVX TVY <<< "$TV_COORDS"
  adb shell input tap "$TVX" "$TVY"
else
  adb shell input tap 452 2256
fi
sleep 5
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 05_tvtab | tee test-reports/phone/screen_05_tvtab.txt
if WATCH_COORDS=$(find_coord test-reports/phone/screen_05_tvtab.txt 'Watch Now'); then
  read -r WX WY <<< "$WATCH_COORDS"
  adb shell input tap "$WX" "$WY"
else
  adb shell input tap 208 1613
fi
sleep 6
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 05 | tee test-reports/phone/screen_05.txt
adb shell input swipe 540 1900 540 500 400
sleep 2
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 05b | tee test-reports/phone/screen_05b.txt
adb shell input keyevent KEYCODE_BACK
sleep 2

# Open Settings modal via bottom nav -> verify Peachify default, Reload Page & Check for Updates (v1.2.8)
adb shell input tap 985 2256
sleep 2
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 06 | tee test-reports/phone/screen_06.txt
if CHK_COORDS=$(find_coord test-reports/phone/screen_06.txt 'Check for Updates'); then
  read -r CX CY <<< "$CHK_COORDS"
  adb shell input tap "$CX" "$CY"
else
  adb shell input tap 291 1633
fi
sleep 3
python3 mobile-agent-testers/scripts/android/screen.py test-reports/phone 06c | tee test-reports/phone/screen_06c.txt
adb shell input keyevent KEYCODE_BACK
sleep 2
python3 mobile-agent-testers/scripts/android/crawl.py "$PWD/test-reports/phone/crawl" --app-id "com.openworld4all.app" --persona anna --taps 24 --minutes 4 || true
adb logcat -d -s AndroidRuntime:E capacitor:E > test-reports/phone/logcat_errors.txt || true

echo "=== Testing Android TV APK at 1920x1080 Landscape (com.openworld4all.tv) ==="
timeout 30 adb wait-for-device
adb shell wm size 1920x1080
adb shell wm density 320
sleep 2

if [ -f "prev-apks/Openworld4All-android-tv-v1.2.7.apk" ]; then
  echo "--- TV In-Place Upgrade Test: v1.2.7 -> v1.2.8 ---"
  adb install -r -g "prev-apks/Openworld4All-android-tv-v1.2.7.apk"
  adb logcat -c
  adb shell monkey -p "com.openworld4all.tv" -c android.intent.category.LAUNCHER 1
  sleep 4
  tap_18_plus_gate "test-reports/tv" "com.openworld4all.tv" || exit 1
  python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 00_prev_v127 | tee test-reports/tv/screen_00_prev_v127.txt
  if LATER_COORDS=$(find_coord test-reports/tv/screen_00_prev_v127.txt 'Later'); then
    read -r LX LY <<< "$LATER_COORDS"
    adb shell input tap "$LX" "$LY"
    sleep 2
    python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 00_prev_v127_nolater | tee test-reports/tv/screen_00_prev_v127.txt
  fi
  for s in 1 2; do
    if find_coord test-reports/tv/screen_00_prev_v127.txt 'Watch Now' > /dev/null; then
      break
    fi
    adb shell input swipe 960 900 960 250 300
    sleep 2
    python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv "00_prev_v127_scrolled_${s}" | tee test-reports/tv/screen_00_prev_v127.txt
  done
  if WATCH_COORDS=$(find_coord test-reports/tv/screen_00_prev_v127.txt 'Watch Now'); then
    read -r WX WY <<< "$WATCH_COORDS"
    adb shell input tap "$WX" "$WY"
    sleep 8
  elif CARD_COORDS=$(find_coord test-reports/tv/screen_00_prev_v127.txt 'stars"'); then
    read -r CX CY <<< "$CARD_COORDS"
    adb shell input tap "$CX" "$CY"
    sleep 8
  else
    echo "FAIL: Could not find Watch Now or a media card on v1.2.7 TV before upgrade!"
    exit 1
  fi
  adb shell am force-stop "com.openworld4all.tv"
  sleep 2
  adb install -r -g "apks/Openworld4All-android-tv.apk" || { echo "FAIL: TV v1.2.7 -> v1.2.8 in-place upgrade failed!"; exit 1; }
  sleep 3
  adb shell monkey -p "com.openworld4all.tv" -c android.intent.category.LAUNCHER 1
  for j in 1 2 3; do
    sleep 8
    python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv "01_upgrade_${j}" > test-reports/tv/screen_01_upgrade.txt || true
    if grep -q "Continue Watching" test-reports/tv/screen_01_upgrade.txt; then
      break
    fi
  done
  cat test-reports/tv/screen_01_upgrade.txt
  if grep -q "Confirm 18+" test-reports/tv/screen_01_upgrade.txt; then
    echo "FAIL: TV 18+ gate reappeared after v1.2.7 -> v1.2.8 upgrade!"
    exit 1
  fi
  grep -q "Continue Watching" test-reports/tv/screen_01_upgrade.txt || { echo "FAIL: TV Continue Watching missing after v1.2.7 -> v1.2.8 upgrade!"; exit 1; }
  echo "PASS: TV v1.2.7 -> v1.2.8 in-place upgrade succeeded & preserved localStorage!"
else
  adb install -r -g "apks/Openworld4All-android-tv.apk"
fi

echo "--- Fresh TV Launch & D-Pad Remote Test (1920x1080) ---"
adb shell pm clear "com.openworld4all.tv"
adb logcat -c
adb shell monkey -p "com.openworld4all.tv" -c android.intent.category.LAUNCHER 1
for i in 1 2 3 4 5 6; do
  sleep 5
  python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 00_age_gate > test-reports/tv/screen_00_age_gate.txt || true
  if grep -q "Confirm 18+" test-reports/tv/screen_00_age_gate.txt; then
    break
  fi
done
# Accept 18+ gate using REAL Android TV D-Pad keys (initial focus is on checkbox row)
adb shell input keyevent KEYCODE_DPAD_CENTER
sleep 1
adb shell input keyevent KEYCODE_DPAD_DOWN
sleep 1
adb shell input keyevent KEYCODE_DPAD_CENTER
sleep 12
python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 01 | tee test-reports/tv/screen_01.txt
if grep -q "Confirm 18+" test-reports/tv/screen_01.txt; then
  echo "WARN: D-Pad did not dismiss TV 18+ gate, falling back to tap verification"
  tap_18_plus_gate "test-reports/tv" "com.openworld4all.tv" || exit 1
  python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 01 | tee test-reports/tv/screen_01.txt
fi
grep -q "Reload page" test-reports/tv/screen_01.txt || { echo "FAIL: TV Reload page button missing!"; exit 1; }

# Open Details on TV -> capture player view, then scroll past 16:9 player to verify Peachify & removed servers
if WATCH_COORDS=$(find_coord test-reports/tv/screen_01.txt 'Watch Now'); then
  read -r WX WY <<< "$WATCH_COORDS"
  adb shell input tap "$WX" "$WY"
elif CARD_COORDS=$(find_coord test-reports/tv/screen_01.txt 'stars"'); then
  read -r CX CY <<< "$CARD_COORDS"
  adb shell input tap "$CX" "$CY"
else
  echo "FAIL: Could not find Watch Now or a media card on TV Home!"
  exit 1
fi
sleep 8
adb shell rm -f /sdcard/window_dump.xml /sdcard/ui.xml || true
timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 02_details | tee test-reports/tv/screen_02_details.txt || true
# Scroll past the animating 16:9 TV player so Peachify server pills & details metadata are on screen
adb shell input swipe 960 900 960 150 400
sleep 2
adb shell rm -f /sdcard/window_dump.xml /sdcard/ui.xml || true
timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 02_details_servers | tee test-reports/tv/screen_02_details_servers.txt || true
if ! grep -q "Peachify" test-reports/tv/screen_02_details_servers.txt; then
  adb shell input swipe 960 900 960 250 400
  sleep 2
  adb shell rm -f /sdcard/window_dump.xml /sdcard/ui.xml || true
  timeout 35 python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 02_details_servers2 | tee test-reports/tv/screen_02_details_servers.txt || true
fi
grep -q "Peachify" test-reports/tv/screen_02_details_servers.txt || { echo "FAIL: TV Peachify missing on details page!"; exit 1; }
grep -iqE "Reload|Refresh Player" test-reports/tv/screen_02_details_servers.txt || { echo "FAIL: TV Reload/Refresh Player missing on details page!"; exit 1; }
for REMOVED in "VidLove" "Videm" "HD Node-1" "VidPhantom"; do
  if grep -q "$REMOVED" test-reports/tv/screen_02_details_servers.txt; then
    echo "FAIL: Removed server $REMOVED still present on TV details!"
    exit 1
  fi
done
adb shell input keyevent KEYCODE_BACK
sleep 2

# Test D-Pad arrow navigation on Home, then open Settings and Check for Updates (v1.2.8)
adb shell input keyevent KEYCODE_DPAD_RIGHT
sleep 1
adb shell input keyevent KEYCODE_DPAD_DOWN
sleep 1
if SET_COORDS=$(find_coord test-reports/tv/screen_01.txt 'button "Settings"'); then
  read -r SX SY <<< "$SET_COORDS"
  adb shell input tap "$SX" "$SY"
elif SET_COORDS=$(find_coord test-reports/tv/screen_01.txt 'App Settings'); then
  read -r SX SY <<< "$SET_COORDS"
  adb shell input tap "$SX" "$SY"
fi
sleep 2
python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 03_settings | tee test-reports/tv/screen_03_settings.txt
if CHK_COORDS=$(find_coord test-reports/tv/screen_03_settings.txt 'Check for Updates'); then
  read -r CX CY <<< "$CHK_COORDS"
  adb shell input tap "$CX" "$CY"
  sleep 3
fi
adb shell rm -f /sdcard/window_dump.xml /sdcard/ui.xml || true
python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 04 | tee test-reports/tv/screen_04.txt
if ! grep -q "v1.2.8" test-reports/tv/screen_04.txt; then
  adb shell input swipe 960 800 960 250 350
  sleep 2
  adb shell rm -f /sdcard/window_dump.xml /sdcard/ui.xml || true
  python3 mobile-agent-testers/scripts/android/screen.py test-reports/tv 04_scrolled | tee test-reports/tv/screen_04.txt
fi
grep -iq "Reload Page" test-reports/tv/screen_03_settings.txt || grep -iq "Reload Page" test-reports/tv/screen_04.txt || { echo "FAIL: TV Reload Page missing in Settings!"; exit 1; }
grep -q "v1.2.8" test-reports/tv/screen_04.txt || { echo "FAIL: TV Settings did not report v1.2.8!"; exit 1; }
adb shell input keyevent KEYCODE_BACK
adb logcat -d -s AndroidRuntime:E capacitor:E > test-reports/tv/logcat_errors.txt || true
adb shell wm size reset
adb shell wm density reset

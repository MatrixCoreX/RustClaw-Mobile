#!/usr/bin/env bash
# Confine the smoke to a disposable Android emulator on a hosted CI worker.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "$(git rev-parse HEAD)" = "$(cat out/source-commit)"
case "$1" in 29|35) api=$1;; *) exit 2;; esac
image="system-images;android-$api;google_apis;x86_64"
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd" ANDROID_SERIAL=emulator-5556
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
mkdir -p "$ANDROID_AVD_HOME"
trap 'echo "Smoke failed at line $LINENO"; tail -c 1400 "$RUNNER_TEMP/sdk.log" 2>/dev/null || true;tail -15 "$RUNNER_TEMP/avd.log" 2>/dev/null || true' ERR
if ! test -w /dev/kvm;then sudo setfacl -m "u:$(id -un):rw" /dev/kvm;fi
components=("$image")
if ! test -x "$ANDROID_HOME/emulator/emulator";then components+=(emulator);fi
sdkmanager --install "${components[@]}" >"$RUNNER_TEMP/sdk.log"
avdmanager create avd -n startup -k "$image" -d pixel_4 <<<no
adb start-server
"$ANDROID_HOME/emulator/emulator" -avd startup -port 5556 -no-window -no-snapshot -no-boot-anim -no-audio -gpu swiftshader_indirect -camera-back none -camera-front none >"$RUNNER_TEMP/avd.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for n in {1..120};do
  kill -0 "$pid" || { tail -35 "$RUNNER_TEMP/avd.log";exit 1; }
  if [[ $(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true) = 1 ]];then break;fi
  sleep 2
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1
test "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" = "$api"
adb shell getprop ro.product.model
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell dumpsys webviewupdate | grep 'Current WebView' || true
adb install -r out/mobile.apk
pkg=$(sed -n 's/.* package="\([^"]*\)".*/\1/p' AndroidManifest.xml)
test -n "$pkg"
launch(){
  adb shell am start -W -n "$pkg/.Main"
  for n in {1..8};do
    sleep 2
    adb shell uiautomator dump /sdcard/startup.xml >/dev/null || continue
    adb exec-out cat /sdcard/startup.xml > "$RUNNER_TEMP/visible.xml"
    if grep -Fq "package=\"$pkg\"" "$RUNNER_TEMP/visible.xml" && grep -Eq 'Allow admin invitations|Leave off|暂不开启|Bancor|允许管理员媒体任务' "$RUNNER_TEMP/visible.xml";then
      adb shell pidof "$pkg" >/dev/null
      echo "Android $api rendered application content"
      return
    fi
  done
  grep -o 'text="[^"]\+"' "$RUNNER_TEMP/visible.xml" | head -20 || true
  adb logcat -b crash -d | tail -45
  return 1
}
launch
adb shell am force-stop "$pkg"
launch

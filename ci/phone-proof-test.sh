#!/usr/bin/env bash
set -euo pipefail
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
tools="$ANDROID_HOME/build-tools/35.0.0"
android="$ANDROID_HOME/platforms/android-35/android.jar"
if ! test -f "$android" || ! test -f "$tools/d8"; then sdkmanager 'platforms;android-35' 'build-tools;35.0.0'; fi
mkdir -p out/{classes,dex}
javac --release 11 -cp "$android" -d out/classes src/PhoneProof.java tests/deviceproof/Probe.java
"$tools/d8" --lib "$android" --min-api 28 --output out/dex out/classes/one/matrixai/mobile/*.class
"$tools/aapt2" link -I "$android" --manifest tests/deviceproof/AndroidManifest.xml -o out/raw.apk
(cd out/dex;zip -q ../raw.apk classes.dex)
"$tools/zipalign" -f 4 out/raw.apk out/aligned
password=$(openssl rand -hex 24)
keytool -genkeypair -keyalg RSA -keysize 3072 -keystore out/test.jks -alias android -storepass "$password" -validity 30 -dname "CN=Proof Test"
"$tools/apksigner" sign --ks out/test.jks --ks-pass "pass:$password" --out out/probe.apk out/aligned
"$tools/apksigner" verify out/probe.apk
(cd out; rm raw.apk; echo "$GITHUB_SHA" > source-commit;sha256sum probe.apk source-commit > SHA256SUMS)

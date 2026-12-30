#!/usr/bin/env bash
set -euo pipefail
: "${GITHUB_SHA:?Run the pinned workflow}"
test "$GITHUB_SHA" = "$(git rev-parse HEAD)"
sdk="${ANDROID_HOME:?}"
tools="$sdk/build-tools/35.0.0"
android="$sdk/platforms/android-35/android.jar"
if ! test -f "$android" || ! test -f "$tools/d8"; then
  sdkmanager 'platforms;android-35' 'build-tools;35.0.0'
fi
mkdir -p out/assets out/classes out/dex out/compiled
echo "$GITHUB_SHA" >out/source-commit
cp web/{app.css,index.html,check.html} out/assets/
cp configs/work_assignment.pub out/assets/
python3 ci/models.py
python3 ci/places.py
node ci/regions.mjs
node_modules/.bin/esbuild web/main.mjs --target=chrome67 --bundle --minify --outfile=out/assets/main.js
python3 - <<'PY'
import tomllib, pathlib, re, xml.etree.ElementTree as xml
data=tomllib.loads(pathlib.Path('configs/product_identity.toml').read_text())
if data['schema_version']!=1 or not data['display_name'].strip():
    raise ValueError('Invalid product identity')
if not re.fullmatch(r'[a-z0-9][a-z0-9-]*',data['release_product']):
    raise ValueError('Expected a stable lower-case filename stem for release_product')
if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9-]*/[a-zA-Z0-9][a-zA-Z0-9_.-]*',data['release_repository']):
    raise ValueError('Expected owner/repository for release_repository')
if not re.fullmatch(r'https://[a-z0-9.-]+/[a-z0-9-]+/',data['release_site']):
    raise ValueError('Expected an HTTPS release site directory')
root=xml.Element('resources')
xml.SubElement(root, 'string',name='release_site',translatable='false').text=data['release_site']
xml.SubElement(root, 'string',name='app_name',translatable='false').text=data['display_name']
xml.SubElement(root, 'string',name='release_product',translatable='false').text=data['release_product']
xml.SubElement(root, 'string',name='release_repository',translatable='false').text=data['release_repository']
xml.indent(root)
xml.ElementTree(root).write("res/values/identity.xml",encoding="utf-8")
PY
curl --fail --silent --show-error --retry 3 https://repo.maven.apache.org/maven2/org/bouncycastle/bcprov-jdk15to18/1.87/bcprov-jdk15to18-1.87.jar -o out/bc.jar
echo "0f1ae1e90adbdf1804f53c5bd3b5e43085ae367c0bd82f1035911a810d9e796d  out/bc.jar" | sha256sum --check
curl --fail --silent --show-error --retry 3 https://repo.maven.apache.org/maven2/org/jsoup/jsoup/1.22.1/jsoup-1.22.1.jar -o out/jsoup.jar
echo "cfd3298d8720cddfb0545109ccc6ea0ef39eff7e9c40a10ad95c93a65f01c916  out/jsoup.jar" | sha256sum --check
unzip -p out/jsoup.jar META-INF/jsoup/LICENSE >out/assets/jsoup-license.txt
curl --fail --silent --show-error --retry 3 https://repo.maven.apache.org/maven2/org/json/json/20250517/json-20250517.jar -o out/test-json.jar
echo "3ea61b2a06e31edf1c91134fe9106b0ebb16628be169f3db75bc7a2b06b45796  out/test-json.jar" | sha256sum --check
javac --release 11 -cp "$android:out/bc.jar:out/jsoup.jar:out/ai/*" -d out/classes src/*.java
javac --release 11 -cp "$android:out/classes:out/test-json.jar" -d out/tests tests/UpdateTest.java
java -cp "out/classes:out/tests:out/test-json.jar:$android" one.matrixai.mobile.UpdateTest
javac --release 11 -cp "$android:out/classes:out/test-json.jar" -d out/tests tests/ReaderTest.java
java -cp "out/classes:out/tests:out/test-json.jar:$android" one.matrixai.mobile.ReaderTest
javac --release 11 -cp "$android:out/classes" -d out/tests tests/LanguageTest.java tests/ProofRotationTest.java
java -cp "out/classes:out/tests" one.matrixai.mobile.ProofRotationTest
javac --release 11 -cp "out/classes:out/test-json.jar" -d out/tests tests/HardwarePlanTest.java tests/ProviderEvidenceTest.java tests/RewardAssessmentTest.java
java -cp "out/classes:out/tests" one.matrixai.mobile.RewardAssessmentTest
java -cp "out/classes:out/tests" one.matrixai.mobile.HardwarePlanTest
java -cp "out/classes:out/tests:out/test-json.jar" one.matrixai.mobile.ProviderEvidenceTest
jar --create --file out/compatibility.jar -C out/classes one/matrixai/mobile/HardwarePlan.class -C out/classes one/matrixai/mobile/HardwarePlan\$Missing.class -C out/classes one/matrixai/mobile/HardwarePlan\$Generate.class -C out/tests one/matrixai/mobile/HardwarePlanTest.class
java -cp "$android:out/classes:out/tests" one.matrixai.mobile.LanguageTest
javac --release 11 -cp "out/classes:out/jsoup.jar:out/test-json.jar" -d out/tests tests/MediaTest.java
java -cp "out/classes:out/tests:out/jsoup.jar:out/test-json.jar" one.matrixai.mobile.MediaTest
javac --release 11 -cp "out/classes:out/bc.jar:out/test-json.jar" -d out/tests tests/WorkTest.java
java -cp "out/classes:out/tests:out/bc.jar:out/test-json.jar" one.matrixai.mobile.WorkTest
javac --release 11 -cp "out/classes:out/bc.jar:out/test-json.jar:$android" -d out/tests tests/WalletTest.java
node tests/wallet-vectors.mjs | java -cp "out/classes:out/tests:out/bc.jar:out/test-json.jar:$android" one.matrixai.mobile.WalletTest
mapfile -d '' -t app_classes < <(find out/classes -type f -name '*.class' -print0 | sort -z)
test "${#app_classes[@]}" -gt 0
"$tools/d8" --lib "$android" --min-api 28 --output out/dex out/bc.jar out/jsoup.jar out/ai/*.jar "${app_classes[@]}"
password=$(openssl rand -hex 24)
keytool -genkeypair -keyalg RSA -keysize 3072 -keystore out/test.jks -alias android -storepass "$password" -keypass "$password" -validity 365 -dname "CN=Android Test"
for kind in mobile lab; do
  cp AndroidManifest.xml out/AndroidManifest.xml
  if test "$kind" = lab; then
    sed -i '/<provider /,+1d; /REQUEST_INSTALL_PACKAGES/d' out/AndroidManifest.xml
    sed -i 's/package="one.matrixai.mobile"/package="one.matrixai.mobile.lab"/' out/AndroidManifest.xml
    sed -i 's@</network-security-config>@<domain-config cleartextTrafficPermitted="true"><domain>127.0.0.1</domain></domain-config></network-security-config>@' res/xml/network.xml
    sed -i '/name="app_name"/s@</string>@ USB</string>@' res/values/identity.xml
  fi
  package=$(sed -n 's/.* package="\([^"]*\)".*/\1/p' out/AndroidManifest.xml)
  test -n "$package"
  sed -i "s/APP_UPDATE_AUTHORITY/$package.updates/" out/AndroidManifest.xml
  "$tools/aapt2" compile --dir res -o out/compiled/
  "$tools/aapt2" link -I "$android" -A out/assets --manifest out/AndroidManifest.xml -o out/raw.apk out/compiled/*.flat
  (cd out/dex && zip -q ../raw.apk classes*.dex)
  (cd out && zip -q -r raw.apk lib)
  "$tools/zipalign" -f 4 out/raw.apk out/aligned.apk
  "$tools/apksigner" sign --ks out/test.jks --ks-pass "pass:$password" --out "out/$kind.apk" out/aligned.apk
  "$tools/apksigner" verify --verbose "out/$kind.apk"
  "$tools/aapt" dump badging "out/$kind.apk" | grep -E '^(package|application-label|launchable-activity|uses-permission):'
  if test "$kind" = mobile; then
    expected=$(python3 -c 'import tomllib; print(tomllib.load(open("configs/product_identity.toml", "rb"))["display_name"])')
    "$tools/aapt" dump badging out/mobile.apk | grep -Fx "application-label:'$expected'"
  fi
  rm out/raw.apk out/aligned.apk
done
rm out/test.jks
(cd out && sha256sum mobile.apk lab.apk compatibility.jar >SHA256SUMS)

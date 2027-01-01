#!/usr/bin/env bash
# Builds the Quorvane APK without Gradle, using Ubuntu's Android tools:
#   sudo apt-get install aapt dalvik-exchange zipalign apksigner openjdk-17-jdk
# ANDROID_JAR      an Android framework jar with resources (platforms/android-34/android.jar from the SDK, or
#                  Robolectric's android-all-14 jar from Maven Central)
# SITE_URL         optional: the address the app opens. Empty means the app asks on first launch.
# ANDROID_KEYSTORE, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS   your signing key (see README.md)
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?Set ANDROID_JAR to an Android framework jar}"
: "${ANDROID_KEYSTORE:?Set ANDROID_KEYSTORE to your keystore file}"
: "${ANDROID_KEYSTORE_PASSWORD:?Set ANDROID_KEYSTORE_PASSWORD}"
ALIAS="${ANDROID_KEY_ALIAS:-quorvane}"
VERSION_CODE="${VERSION_CODE:-3}"; VERSION_NAME="${VERSION_NAME:-1.2.0}"
SITE="$(printf '%s' "${SITE_URL:-}" | sed 's#/*$##')"
OUT=build/manual; SRC=app/src/main
rm -rf "$OUT"; mkdir -p "$OUT/gen/com/quorvane/app" "$OUT/classes"

cat > "$OUT/gen/com/quorvane/app/BuildConfig.java" <<JAVA
package com.quorvane.app;
public final class BuildConfig { public static final String SITE_URL = "$SITE"; }
JAVA
sed 's#<manifest xmlns:android="http://schemas.android.com/apk/res/android">#<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.quorvane.app">#' "$SRC/AndroidManifest.xml" > "$OUT/AndroidManifest.xml"

aapt package -f -m -J "$OUT/gen" -M "$OUT/AndroidManifest.xml" -S "$SRC/res" -I "$ANDROID_JAR" \
  --min-sdk-version 21 --target-sdk-version 34 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  -F "$OUT/unsigned.apk"
javac -nowarn -Xlint:-options --release 8 -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$OUT/classes" \
  $(find "$SRC/java" "$OUT/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=21 --output="$OUT/classes.dex" "$OUT/classes"
(cd "$OUT" && aapt add -f unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
apksigner sign --ks "$ANDROID_KEYSTORE" --ks-pass env:ANDROID_KEYSTORE_PASSWORD --ks-key-alias "$ALIAS" --key-pass env:ANDROID_KEYSTORE_PASSWORD \
  --min-sdk-version 21 --out "$OUT/quorvane.apk" "$OUT/aligned.apk"
apksigner verify --print-certs "$OUT/quorvane.apk" | grep -i "SHA-256" || true
echo "Built $OUT/quorvane.apk"

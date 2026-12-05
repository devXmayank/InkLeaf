#!/usr/bin/env bash
# Build from a developer shell with Android SDK 35, JDK 17+, and zip installed.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Point ANDROID_HOME at the Android SDK}"
: "${INKLEAF_KEYSTORE:?Point INKLEAF_KEYSTORE at your private keystore}"
bt="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p build
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/classes" "$stage/dex"
"$bt/aapt2" compile --dir app/src/main/res -o "$stage/res.zip"
"$bt/aapt2" link --manifest app/src/main/AndroidManifest.xml -I "$platform" "$stage/res.zip" -A app/src/main/assets -o "$stage/unsigned.apk"
javac -source 8 -target 8 -bootclasspath "$platform:$bt/core-lambda-stubs.jar" -d "$stage/classes" app/src/main/java/dev/inkleaf/notebooks/NotebookActivity.java
jar cf "$stage/classes.jar" -C "$stage/classes" .
"$bt/d8" --release --min-api 28 --lib "$platform" --output "$stage/dex" "$stage/classes.jar"
(cd "$stage/dex" && zip -q "$stage/unsigned.apk" classes.dex)
"$bt/zipalign" -p -f 4 "$stage/unsigned.apk" "$stage/aligned.apk"
"$bt/apksigner" sign --ks "$INKLEAF_KEYSTORE" --ks-key-alias inkleaf --v4-signing-enabled false --out build/Inkleaf.apk "$stage/aligned.apk"
"$bt/apksigner" verify --verbose build/Inkleaf.apk

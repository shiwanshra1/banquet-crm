#!/usr/bin/env bash
# Builds the AtithiFlow release APK from a short path (Windows path-length limits).
# Usage: build-apk.sh <project-root-with-google-services.json>
#        DEMO_API=https://the-demo-server build-apk.sh <project-root> demo   (the separate "AtithiFlow Demo" app; uses the code committed on this laptop)
set -e
SRC="$1"
FROM=origin
if [ "$2" = demo ]; then
  [ -n "$DEMO_API" ] || { echo "Set DEMO_API to the demo server address first"; exit 1; }
  export APP_VARIANT=demo EXPO_PUBLIC_DEMO=1 EXPO_PUBLIC_API_BASE_URL="$DEMO_API"
  FROM="$SRC"
fi
export JAVA_HOME="${JAVA_HOME:-/c/Program Files/Microsoft/jdk-17.0.21.103-hotspot}"
export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"
# A space in the Windows user name makes the build call the C++ compiler by its short name (CLANG_~1), and then
# linking fails with "undefined symbol: std::...". Reach the same SDK through a folder link without a space.
case "$ANDROID_HOME" in *" "*)
  [ -e /c/sdk ] || powershell -NoProfile -Command 'New-Item -ItemType Junction -Path C:\sdk -Target "$env:LOCALAPPDATA\Android\Sdk" | Out-Null'
  [ -d /c/sdk/platform-tools ] || { echo "C:\\sdk does not point to the Android SDK"; exit 1; }
  export ANDROID_HOME=C:/sdk ;;
esac
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$(cygpath -u "$ANDROID_HOME")/platform-tools:$PATH"
export NODE_OPTIONS=--max-old-space-size=4096
# Java talks to itself through a small socket file in the temp folder. On some laptops that fails there
# ("Unable to establish loopback connection"), so keep the file in a short folder.
mkdir -p /c/x/tmp
export JAVA_TOOL_OPTIONS="-Djdk.net.unixdomain.tmpdir=C:/x/tmp"
if [ ! -d /c/af/.git ]; then git -c core.longpaths=true clone -q https://github.com/shiwanshra1/banquet-crm.git /c/af; fi
cd /c/af && git config core.longpaths true && git pull -q --ff-only "$FROM" main
for f in google-services.json .env; do [ -f "$SRC/apps/mobile/$f" ] || { echo "Missing apps/mobile/$f (see docs/HANDOVER.md)"; exit 1; }; cp "$SRC/apps/mobile/$f" /c/af/apps/mobile/; done
echo "== install $(date +%T)"
for i in 1 2 3 4; do pnpm install --frozen-lockfile --network-concurrency=4 --fetch-timeout=600000 --fetch-retries=8 && break; echo "install retry $i"; sleep 10; done
cd /c/af/apps/mobile
echo "== prebuild $(date +%T)"
CI=1 npx expo prebuild --platform android --clean --no-install
echo "== gradle $(date +%T)"
cd android
printf "sdk.dir=%s\ncmake.dir=%s\n" "$(cygpath -m "$ANDROID_HOME")" "$(cygpath -m "$ANDROID_HOME/cmake/3.31.6")" > local.properties
cat local.properties

# Windows 260-char limit: let CMake hash long object-file folders, and build native code in a short folder.
cat >> app/build.gradle <<'GRADLE'

android {
    defaultConfig { externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=128" } } }
    externalNativeBuild { cmake { buildStagingDirectory = file("C:/x") } }
}
GRADLE

./gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --console=plain --max-workers=4 "-Dorg.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=1024m" -Dorg.gradle.internal.http.socketTimeout=300000 -Dorg.gradle.internal.http.connectionTimeout=300000
echo "== done $(date +%T)"
ls -la app/build/outputs/apk/release/

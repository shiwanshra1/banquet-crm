#!/usr/bin/env bash
# Builds the AtithiFlow release APK from a short path (Windows path-length limits).
# Usage: build-apk.sh <project-root-with-google-services.json>
set -e
SRC="$1"
export JAVA_HOME="${JAVA_HOME:-/c/Program Files/Microsoft/jdk-17.0.21.103-hotspot}"
export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
export NODE_OPTIONS=--max-old-space-size=4096
if [ ! -d /c/af/.git ]; then git -c core.longpaths=true clone -q https://github.com/shiwanshra1/banquet-crm.git /c/af; fi
cd /c/af && git config core.longpaths true && git pull -q --ff-only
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

./gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --console=plain -Dorg.gradle.internal.http.socketTimeout=300000 -Dorg.gradle.internal.http.connectionTimeout=300000
echo "== done $(date +%T)"
ls -la app/build/outputs/apk/release/

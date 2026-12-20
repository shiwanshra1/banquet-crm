# Installs the Android SDK command-line tools from Google, then the platform, build tools and platform-tools.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'  # the PS 5.1 progress bar slows downloads badly
$sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"

$sdkmanager = Join-Path $sdk 'cmdline-tools\latest\bin\sdkmanager.bat'
if (-not (Test-Path $sdkmanager)) {
  $zip = Join-Path $env:TEMP 'android-cmdline-tools.zip'
  $tmp = Join-Path $env:TEMP 'android-cmdline-tools'
  Write-Host 'Downloading Android command-line tools from dl.google.com ...'
  # curl.exe resumes (-C -) and retries on a flaky connection.
  & curl.exe -L --fail --retry 20 --retry-all-errors --retry-delay 3 --ssl-no-revoke -C - -o $zip 'https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip'
  if ($LASTEXITCODE -ne 0) { throw "Download failed (curl exit $LASTEXITCODE). Run the script again to resume." }
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  Expand-Archive $zip -DestinationPath $tmp -Force
  New-Item -ItemType Directory -Force (Join-Path $sdk 'cmdline-tools') | Out-Null
  Move-Item (Join-Path $tmp 'cmdline-tools') (Join-Path $sdk 'cmdline-tools\latest')
}

Write-Host ''
Write-Host '=== Google asks you to accept the Android SDK licences. Type y and press Enter for each. ==='
& $sdkmanager --sdk_root=$sdk --licenses

Write-Host 'Installing platform-tools, Android 36 platform and build tools ...'
& $sdkmanager --sdk_root=$sdk 'platform-tools' 'platforms;android-36' 'build-tools;36.0.0'

Write-Host ''
Write-Host '=== Installed ==='
& $sdkmanager --sdk_root=$sdk --list_installed

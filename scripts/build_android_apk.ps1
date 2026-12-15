param(
    [string]$LiveUrl = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

Write-Host "[1/3] Syncing Vite production bundle into Android assets/www..."
python scripts/sync_android_assets.py

if (-not $env:JAVA_HOME -and (Test-Path "C:\Program Files\Android\Android Studio\jbr")) {
    $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
}
if (-not $env:ANDROID_HOME -and (Test-Path "$env:LOCALAPPDATA\Android\Sdk")) {
    $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
}

Write-Host "[2/3] Compiling Android APK..."
$gradleArgs = @("-p", "android", ":app:assembleDebug", "--no-daemon")
if ($LiveUrl) {
    $gradleArgs += "-PFARESYNC_LIVE_URL=$LiveUrl"
}
& .\android\gradlew.bat @gradleArgs

Write-Host "[3/3] Publishing releases\FareSync-APIx-v3.apk..."
New-Item -ItemType Directory -Force -Path "releases" | Out-Null
Copy-Item "android\app\build\outputs\apk\debug\app-debug.apk" "releases\FareSync-APIx-v3.apk" -Force
$info = Get-Item "releases\FareSync-APIx-v3.apk"
Write-Host ("Done: {0} ({1:N2} MB)" -f $info.FullName, ($info.Length / 1MB))

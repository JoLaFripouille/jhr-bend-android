param([ValidateSet("release","debug")][string]$Variant="release")
$ErrorActionPreference="Stop"
$buildDir=Join-Path $env:LOCALAPPDATA 'JHR\BendMobile'
$env:EXPO_NO_TELEMETRY='1'
$env:CI='1'
$env:NODE_ENV=if($Variant -eq "release"){"production"}else{"development"}
New-Item -ItemType Directory -Force -Path $buildDir | Out-Null
if ((Resolve-Path $PSScriptRoot).Path -ne (Resolve-Path $buildDir).Path) {
    foreach ($name in @("package.json","package-lock.json","app.json","index.js","App.js","model.js","worker.js","viewer.html","viewer.js","geometry.js","editor.js","editor.css","exports.js","touch2d.js","tools.js","press.js","press-cut.js","studio.js","plan.js","plan.css","projet.js","projet.css","make-viewer.cjs","offline.xml","test.cjs","test-worker.cjs","test-geometry.cjs","test-exports.cjs","test-press.cjs")) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $buildDir
    }
}
Push-Location $buildDir
try {
    npm.cmd install --include=dev --no-fund --no-audit --prefer-offline
    if ($LASTEXITCODE) {throw "Installation npm interrompue"}
    & .\node_modules\.bin\expo.cmd prebuild --platform android --no-install
    if ($LASTEXITCODE) {throw "Préparation Expo interrompue"}
    New-Item -ItemType Directory -Force -Path android/app/src/release | Out-Null
    Copy-Item -LiteralPath offline.xml -Destination android/app/src/release/AndroidManifest.xml
    node make-viewer.cjs
    if ($LASTEXITCODE) {throw "Création des ressources 3D interrompue"}
    Push-Location android
    try {
        $task=if ($Variant -eq "release"){":app:assembleRelease"}else{":app:assembleDebug"}
        & .\gradlew.bat $task "-PreactNativeArchitectures=arm64-v8a" --max-workers=3 --console=plain
        if ($LASTEXITCODE) {throw "Compilation Android interrompue"}
    } finally {Pop-Location}
    $suffix=if($env:JHR_PLAN_FONT){"-local"}else{""}
    Copy-Item -LiteralPath "android/app/build/outputs/apk/$Variant/app-$Variant.apk" -Destination (Join-Path $PSScriptRoot "JHR-Bend-$Variant-arm64$suffix.apk")
} finally {Pop-Location}


param([switch]$Offline)
$ErrorActionPreference = 'Stop'
if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = $env:ANDROID_SDK_ROOT }
if (!$env:ANDROID_HOME) { throw 'Set ANDROID_HOME to your Android SDK folder.' }
$tools = Join-Path $env:ANDROID_HOME 'build-tools/35.0.0'
$root = Split-Path -Parent $PSScriptRoot
$store = Join-Path $root '.local/android-signing'
$key = Join-Path $store 'orbit-test.p12'
$secret = Join-Path $store 'password.xml'
$target = Join-Path $PSScriptRoot 'Orbit-Royale.apk'
Push-Location $root
try {
    # Build the packaged client separately from the developer's local sandbox.
    $savedMode = $env:ORBIT_TESTNET
    $savedOut = $env:ORBIT_OUTPUT
    try {
        $env:ORBIT_TESTNET = '1'
        $env:ORBIT_OUTPUT = 'android'
        & npm.cmd run build
    } finally {
        $env:ORBIT_TESTNET = $savedMode
        $env:ORBIT_OUTPUT = $savedOut
    }
    if ($LASTEXITCODE) { throw 'Web build failed.' }
    New-Item -ItemType Directory -Force -Path $store | Out-Null
    if (!(Test-Path $secret)) {
        if (Test-Path $key) { throw 'Restore the original signing password before updating this app.' }
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        $rng.GetBytes($bytes)
        $rng.Dispose()
        ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force |
            Export-Clixml -LiteralPath $secret
    }
    $password = Import-Clixml -LiteralPath $secret
    $env:ORBIT_TEST_KEY_PASSWORD = [System.Net.NetworkCredential]::new('', $password).Password
    if (!(Test-Path $key)) {
        & keytool.exe -genkeypair -alias orbit-test -keystore $key -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 10000 -storepass:env ORBIT_TEST_KEY_PASSWORD -dname 'CN=Orbit Royale Local Testing'
        if ($LASTEXITCODE) { throw 'Could not create local signing key.' }
    }
    $options = @('--no-daemon', '--console=plain')
    if ($Offline) { $options += '--offline' }
    & "$PSScriptRoot/gradlew.bat" -p $PSScriptRoot @options assembleRelease
    if ($LASTEXITCODE) { throw 'Android build failed.' }
    $apk = Join-Path $PSScriptRoot 'build/outputs/apk/release/OrbitRoyale-release.apk'
    & "$tools/apksigner.bat" verify --verbose $apk
    if ($LASTEXITCODE) { throw 'Signature verification failed.' }
    & "$tools/zipalign.exe" -c 4 $apk
    if ($LASTEXITCODE) { throw 'Alignment verification failed.' }
    Copy-Item -LiteralPath $apk -Destination $target
    Get-FileHash -LiteralPath $target
} finally {
    Remove-Item -Path Env:ORBIT_TEST_KEY_PASSWORD -ErrorAction SilentlyContinue
    Pop-Location
}

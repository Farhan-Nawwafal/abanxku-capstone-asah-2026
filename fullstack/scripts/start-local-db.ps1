param([int]$Port = 55432)
$ErrorActionPreference = 'Stop'
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$StatePath = Join-Path $ProjectRoot '.work'
$DataPath = Join-Path $StatePath 'postgres'
$PgCandidates = @('C:\laragon\bin\postgresql', 'C:\Program Files\PostgreSQL')
$PgExecutable = $null
foreach ($Candidate in $PgCandidates) {
  if (Test-Path -LiteralPath $Candidate) {
    $PgExecutable = Get-ChildItem -LiteralPath $Candidate -Filter initdb.exe -File -Recurse | Select-Object -First 1
    if ($PgExecutable) { break }
  }
}
if (-not $PgExecutable) { throw 'PostgreSQL tidak ditemukan. Pasang PostgreSQL atau gunakan docker compose up -d db.' }
$PgBin = $PgExecutable.DirectoryName
New-Item -ItemType Directory -Force -Path $StatePath | Out-Null
$EnvironmentPath = Join-Path $ProjectRoot '.env'
if (-not (Test-Path -LiteralPath $EnvironmentPath)) {
  throw 'Buat .env dari .env.example dan isi DATABASE_URL lebih dahulu.'
}
$EnvText = Get-Content -Raw -LiteralPath $EnvironmentPath
$ConnectionMatch = [regex]::Match($EnvText, 'DATABASE_URL="?([^"\r\n]+)')
$ConnectionUri = [uri]$ConnectionMatch.Groups[1].Value
$Credentials = $ConnectionUri.UserInfo.Split(':', 2)
$DbUser = [uri]::UnescapeDataString($Credentials[0])
$DbPassword = [uri]::UnescapeDataString($Credentials[1])
$DbName = $ConnectionUri.AbsolutePath.Trim('/')
if ($ConnectionUri.Host -notin @('127.0.0.1','localhost') -or $ConnectionUri.Port -ne $Port) { throw 'DATABASE_URL harus menunjuk localhost dengan port yang dipilih.' }
if (-not (Test-Path -LiteralPath (Join-Path $DataPath 'PG_VERSION'))) {
  $PasswordPath = Join-Path $StatePath 'init-password.tmp'
  try {
    [IO.File]::WriteAllText($PasswordPath, $DbPassword, (New-Object Text.UTF8Encoding($false)))
    & (Join-Path $PgBin 'initdb.exe') -D $DataPath -U $DbUser --auth=scram-sha-256 --pwfile=$PasswordPath --encoding=UTF8 --locale=C
    if ($LASTEXITCODE -ne 0) { throw 'Inisialisasi PostgreSQL gagal.' }
    Add-Content -LiteralPath (Join-Path $DataPath 'postgresql.conf') -Value "`nport = $Port`nlisten_addresses = '127.0.0.1'`ntimezone = 'Asia/Jakarta'"
  } finally { if (Test-Path -LiteralPath $PasswordPath) { Remove-Item -LiteralPath $PasswordPath } }
}
& (Join-Path $PgBin 'pg_ctl.exe') -D $DataPath status | Out-Null
if ($LASTEXITCODE -ne 0) {
  $PgLog = Join-Path $StatePath 'postgres.log'
  $Process = Start-Process -FilePath (Join-Path $PgBin 'pg_ctl.exe') -ArgumentList @('-D', ('"' + $DataPath + '"'), '-l', ('"' + $PgLog + '"'), '-w', 'start') -WindowStyle Hidden -PassThru
  if (-not $Process.WaitForExit(30000)) { throw 'PostgreSQL belum siap setelah 30 detik. Periksa log.' }
  if ($Process.ExitCode -ne 0) { throw "PostgreSQL gagal berjalan. Periksa $PgLog" }
}
try {
  $env:PGPASSWORD = $DbPassword
  $DbExists = & (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U $DbUser -d postgres -tAc "SELECT datname FROM pg_database"
  if ($DbExists -notcontains $DbName) {
    & (Join-Path $PgBin 'createdb.exe') -h 127.0.0.1 -p $Port -U $DbUser $DbName
    if ($LASTEXITCODE -ne 0) { throw 'Pembuatan database gagal.' }
  }
} finally { Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue }
Write-Output "PostgreSQL proyek siap di 127.0.0.1:$Port. Database lain tidak diubah."

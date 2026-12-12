# ComClub Music setup for Windows (PowerShell 5.1 or 7).
# Easiest: double-click setup.cmd in the project folder.
# Checks Node.js, installs packages, creates .env with your admin password, builds.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Join-Path $PSScriptRoot '..')
$Log = Join-Path (Get-Location) 'setup.log'
Set-Content -Path $Log -Value '' -Encoding ascii

# stepper look:  ┌ title / ◇ step / │ detail / └ done
function Bar         { Write-Host '│' -ForegroundColor DarkGray -NoNewline }
function Say($t)     { Write-Host '│' -ForegroundColor DarkGray; Write-Host '◇  ' -ForegroundColor Cyan -NoNewline; Write-Host $t -ForegroundColor White }
function Ok($t)      { Bar; Write-Host '  ✓ ' -ForegroundColor Green -NoNewline; Write-Host $t }
function Info($t, $c = 'Gray') { Bar; Write-Host "  $t" -ForegroundColor $c }
function Ask($t)     { Bar; Write-Host "  $t" -NoNewline; return (Read-Host) }
function AskSecret($t) {
  Bar; Write-Host "  $t" -NoNewline
  $s = Read-Host -AsSecureString
  return [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}
function Fail($t)    { Write-Host '│' -ForegroundColor DarkGray; Write-Host "└  ✗ $t" -ForegroundColor Red; exit 1 }
# run a noisy command through cmd, keep its output in setup.log, show it only if it fails
function Quiet($cmdline) {
  cmd /c "$cmdline >> `"$Log`" 2>&1"
  if ($LASTEXITCODE -ne 0) {
    Get-Content $Log -Tail 25 | Write-Host
    Fail "$cmdline ไม่สำเร็จ (ดูรายละเอียดใน setup.log)"
  }
}
function NodeOk {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }
  & node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>20||(a===20&&b>=12)?0:1)"
  return ($LASTEXITCODE -eq 0)
}

Write-Host ''
Write-Host '┌  ' -ForegroundColor DarkGray -NoNewline; Write-Host 'ComClub Music setup' -ForegroundColor White

# ---------------------------------------------------------------- 1. Node.js
Say '1/4  ตรวจ Node.js'
if (-not (NodeOk)) {
  if (Get-Command node -ErrorAction SilentlyContinue) { Info "พบ Node.js $(node -v) ซึ่งเก่าเกินไป (ต้องการ 20.12 ขึ้นไป)" }
  else { Info 'ยังไม่ได้ติดตั้ง Node.js' }
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    $a = Ask 'ติดตั้ง Node.js LTS ด้วย winget ให้เลยไหม [y/N]: '
    if ($a -match '^[Yy]$') {
      Quiet 'winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements'
      Ok 'ติดตั้ง Node.js แล้ว'
      Write-Host '│' -ForegroundColor DarkGray
      Write-Host '└  ปิดหน้าต่างนี้ แล้วดับเบิลคลิก setup.cmd อีกครั้ง (PATH ใหม่มีผลในหน้าต่างใหม่)' -ForegroundColor Yellow
      exit 0
    }
  }
  Fail 'ติดตั้ง Node.js 22 LTS จาก https://nodejs.org (Windows Installer) แล้วรัน setup.cmd ใหม่'
}
Ok "Node.js $(node -v), npm $(cmd /c npm -v)"

# ---------------------------------------------------------------- 2. packages
Say '2/4  ติดตั้งแพ็กเกจ'
Info 'ครั้งแรกใช้เวลา 1-3 นาที…' 'DarkGray'
Quiet 'npm ci --no-audit --no-fund'
$count = @(Get-ChildItem node_modules -Directory | Where-Object { $_.Name -notlike '.*' }).Count
Ok "ติดตั้ง $count แพ็กเกจแล้ว"

# ---------------------------------------------------------------- 3. .env
Say '3/4  ตั้งค่า (.env)'
$makeEnv = $true
if (Test-Path .env) {
  $a = Ask 'มีไฟล์ .env อยู่แล้ว ตั้งรหัสใหม่ไหม [y/N]: '
  if ($a -notmatch '^[Yy]$') { $makeEnv = $false }
}
if ($makeEnv) {
  while ($true) {
    $pw  = AskSecret 'รหัสแอดมิน (ใช้เข้า /admin และ /player): '
    $pw2 = AskSecret 'พิมพ์รหัสอีกครั้ง: '
    if ($pw.Length -lt 4) { Info 'รหัสสั้นเกินไป อย่างน้อย 4 ตัว' 'Red'; continue }
    if ($pw -ne $pw2) { Info 'รหัสไม่ตรงกัน ลองใหม่' 'Red'; continue }
    if ($pw.Contains('"')) { Info 'ห้ามมีเครื่องหมาย " ในรหัส' 'Red'; continue }
    break
  }
  $port = Ask 'พอร์ต [3000]: '
  if (-not $port) { $port = '3000' }
  $env:SET_ADMIN_PASSWORD = $pw
  $env:SET_PORT = $port
  try {
    & node scripts/set-env.mjs
    if ($LASTEXITCODE -ne 0) { Fail 'เขียนไฟล์ .env ไม่สำเร็จ' }
  } finally { Remove-Item Env:SET_ADMIN_PASSWORD, Env:SET_PORT -ErrorAction SilentlyContinue; $pw = $null; $pw2 = $null }
  Ok 'สร้าง .env แล้ว (แก้ค่าอื่นได้ในไฟล์นี้ ด้วย Notepad)'
} else {
  & node scripts/set-env.mjs
  Ok 'ใช้ .env เดิม'
}

# ---------------------------------------------------------------- 4. build
Say '4/4  build หน้าเว็บและเซิร์ฟเวอร์'
Quiet 'npm run build'
Ok 'build เสร็จ'

$port = (& node -e "process.loadEnvFile('.env');console.log(process.env.PORT||3000)").Trim()
Write-Host '│' -ForegroundColor DarkGray
Write-Host '└  ' -ForegroundColor Green -NoNewline; Write-Host 'พร้อมใช้งานแล้ว' -ForegroundColor White
Write-Host ''
Write-Host '   npm run share' -ForegroundColor Cyan -NoNewline; Write-Host '   เปิดพร้อมลิงก์สาธารณะ แขกใช้เน็ตมือถือได้ (ใช้อันนี้วันงาน)'
Write-Host '   npm start    ' -ForegroundColor Cyan -NoNewline; Write-Host '   เปิดเฉพาะใน Wi-Fi เดียวกัน'
Write-Host ''
Write-Host "   จอเล่นเพลง   http://localhost:$port/player"
Write-Host "   แอดมิน       http://localhost:$port/admin"
Write-Host ''

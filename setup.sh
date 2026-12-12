#!/usr/bin/env bash
# ComClub Music setup for Linux and macOS.
# Run from the project folder:  bash setup.sh
# Checks Node.js, installs packages, creates .env with your admin password, builds.
set -euo pipefail
cd "$(dirname "$0")"

# stepper look:  ┌ title / ◇ step / │ detail / └ done
B=$'\033[1m'; D=$'\033[2m'; G=$'\033[32m'; R=$'\033[31m'; C=$'\033[36m'; X=$'\033[0m'
LOG="$PWD/setup.log"; : > "$LOG"
say()  { printf '%s│%s\n%s◇%s  %s%s%s\n' "$D" "$X" "$C" "$X" "$B" "$*" "$X"; }
ok()   { printf '%s│%s  %s✓%s %s\n' "$D" "$X" "$G" "$X" "$*"; }
info() { printf '%s│%s  %s\n' "$D" "$X" "$*"; }
ask()  { printf '%s│%s  %s' "$D" "$X" "$1"; }
fail() { printf '%s│%s\n%s└  ✗ %s%s\n' "$D" "$X" "$R" "$*" "$X" >&2; exit 1; }
quiet() { # run a noisy command, keep its output in setup.log, show it only if it fails
  if ! "$@" >>"$LOG" 2>&1; then tail -n 25 "$LOG" >&2; fail "$* ไม่สำเร็จ (ดูรายละเอียดใน setup.log)"; fi
}

printf '\n%s┌%s  %sComClub Music setup%s\n' "$D" "$X" "$B" "$X"

node_ok() {
  command -v node >/dev/null 2>&1 &&
    node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>20||(a===20&&b>=12)?0:1)"
}

# ---------------------------------------------------------------- 1. Node.js
say "1/4  ตรวจ Node.js"
if ! node_ok; then
  if command -v node >/dev/null 2>&1; then
    info "พบ Node.js $(node -v) ซึ่งเก่าเกินไป (ต้องการ 20.12 ขึ้นไป)"
  else
    info "ยังไม่ได้ติดตั้ง Node.js"
  fi
  ask "ติดตั้ง Node.js 22 ด้วย nvm ให้เลยไหม (ไม่ต้องใช้ sudo) [y/N]: "; read -r answer
  if [[ "${answer:-n}" =~ ^[Yy]$ ]]; then
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    if [ ! -s "$NVM_DIR/nvm.sh" ]; then
      curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
    fi
    # shellcheck disable=SC1091
    . "$NVM_DIR/nvm.sh"
    nvm install 22
    nvm use 22
  else
    cat <<'EOF'

  ติดตั้ง Node.js 22 LTS เองแล้วรันสคริปต์นี้ใหม่:
    Ubuntu/Debian : curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs
    Fedora        : sudo dnf install nodejs
    Arch          : sudo pacman -S nodejs npm
    macOS         : brew install node@22
    หรือดาวน์โหลด : https://nodejs.org
EOF
    exit 1
  fi
  node_ok || fail "Node.js ยังใช้ไม่ได้ เปิด terminal ใหม่แล้วรัน bash setup.sh อีกครั้ง"
fi
ok "Node.js $(node -v), npm $(npm -v)"

# ---------------------------------------------------------------- 2. packages
say "2/4  ติดตั้งแพ็กเกจ"
info "${D}ครั้งแรกใช้เวลา 1-3 นาที…${X}"
quiet npm ci --no-audit --no-fund
ok "ติดตั้ง $(find node_modules -mindepth 1 -maxdepth 1 -not -name '.*' | wc -l | tr -d ' ') แพ็กเกจแล้ว"

# ---------------------------------------------------------------- 3. .env
say "3/4  ตั้งค่า (.env)"
make_env=1
if [ -f .env ]; then
  ask "มีไฟล์ .env อยู่แล้ว ตั้งรหัสใหม่ไหม [y/N]: "; read -r answer
  [[ "${answer:-n}" =~ ^[Yy]$ ]] || make_env=0
fi
if [ "$make_env" = 1 ]; then
  while :; do
    ask "รหัสแอดมิน (ใช้เข้า /admin และ /player): "; read -r -s pw; echo "••••••"
    ask "พิมพ์รหัสอีกครั้ง: "; read -r -s pw2; echo "••••••"
    if [ "${#pw}" -lt 4 ]; then info "${R}รหัสสั้นเกินไป อย่างน้อย 4 ตัว${X}"; continue; fi
    if [ "$pw" != "$pw2" ]; then info "${R}รหัสไม่ตรงกัน ลองใหม่${X}"; continue; fi
    if [[ "$pw" == *'"'* ]]; then info "${R}ห้ามมีเครื่องหมาย \" ในรหัส${X}"; continue; fi
    break
  done
  ask "พอร์ต [3000]: "; read -r port
  SET_ADMIN_PASSWORD="$pw" SET_PORT="${port:-3000}" node scripts/set-env.mjs
  unset pw pw2
  ok "สร้าง .env แล้ว (แก้ค่าอื่นได้ในไฟล์นี้)"
else
  node scripts/set-env.mjs
  ok "ใช้ .env เดิม"
fi

# ---------------------------------------------------------------- 4. build
say "4/4  build หน้าเว็บและเซิร์ฟเวอร์"
quiet npm run build
ok "build เสร็จ"

port=$(node -e "process.loadEnvFile('.env');console.log(process.env.PORT||3000)")
cat <<EOF
${D}│${X}
${G}└${X}  ${B}พร้อมใช้งานแล้ว${X}

   ${C}npm run share${X}   เปิดพร้อมลิงก์สาธารณะ แขกใช้เน็ตมือถือได้ (ใช้อันนี้วันงาน)
   ${C}npm start${X}       เปิดเฉพาะใน Wi-Fi เดียวกัน

   จอเล่นเพลง   http://localhost:${port}/player
   แอดมิน       http://localhost:${port}/admin

EOF

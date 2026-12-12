# 🎵 ComClub Music

เว็บเปิดเพลงในงานปาร์ตี้: แขกสแกน QR แล้ววางลิงก์ YouTube เพลงจะเข้าคิวเดียวกันแบบเรียลไทม์ จอเล่นเพลงเล่นต่อกันเองตามคิว เล่นจบแล้วเอาออก แอดมินเรียงคิวใหม่ ลบ ข้าม หยุด ปรับเสียงได้จากมือถือ

*A shared party playlist: guests paste YouTube links from their phones, one screen plays them in order and removes each song when it ends, and an admin page lets you reorder, delete and skip. English summary at the bottom.*

---

## สารบัญ

1. [สิ่งที่ต้องมี](#1-สิ่งที่ต้องมี-prerequisites)
2. [ดาวน์โหลดโปรเจกต์](#2-ดาวน์โหลดโปรเจกต์)
3. [ติดตั้งด้วยสคริปต์ (แนะนำ)](#3-ติดตั้งด้วยสคริปต์-แนะนำ)
4. [ติดตั้งเองทีละขั้น](#4-ติดตั้งเองทีละขั้น-ถ้าไม่ใช้สคริปต์)
5. [เปิดใช้งานวันงาน](#5-เปิดใช้งานวันงาน)
6. [อัปเดตเป็นเวอร์ชันใหม่](#6-อัปเดตเป็นเวอร์ชันใหม่)

แขกไม่ต้องอยู่ Wi‑Fi เดียวกัน ใช้เน็ตมือถือเข้าได้เลย เพราะโปรแกรมเปิดลิงก์สาธารณะฟรีผ่าน Cloudflare ให้เอง ไม่ต้องสมัครอะไร

## 1. สิ่งที่ต้องมี (prerequisites)

| อะไร | ทำไม | หมายเหตุ |
|---|---|---|
| คอมหรือโน้ตบุ๊ก ต่อลำโพง/จอใหญ่ | เป็นทั้งเซิร์ฟเวอร์และจอเล่นเพลง | Windows 10/11, macOS หรือ Linux |
| อินเทอร์เน็ต | เล่น YouTube และเปิดลิงก์ให้แขก | ถ้าเน็ตองค์กรบล็อก ใช้ฮอตสปอตมือถือ |
| **Node.js 22 LTS** (หรือ 20.12 ขึ้นไป) | ตัวรันโปรแกรม | สคริปต์ setup เช็กและช่วยติดตั้งให้ได้ |
| Chrome หรือ Edge | เปิดหน้า `/player` | เบราว์เซอร์อื่นใช้ได้ แต่สองตัวนี้ทดสอบแล้ว |
| Git (ไม่บังคับ) | ดาวน์โหลดและอัปเดตโปรเจกต์ง่ายขึ้น | ไม่มีก็ดาวน์โหลดเป็น ZIP ได้ |

### ติดตั้ง Node.js

เช็กก่อนว่ามีอยู่แล้วไหม เปิด terminal (Windows: PowerShell) แล้วพิมพ์ `node -v` ถ้าขึ้น `v22.x.x` หรือ `v20.12` ขึ้นไปก็ข้ามได้

- **Windows:** ดาวน์โหลด "Windows Installer (.msi)" รุ่น LTS จาก [nodejs.org](https://nodejs.org) แล้วกด Next จนจบ หรือพิมพ์ใน PowerShell:
  ```powershell
  winget install -e --id OpenJS.NodeJS.LTS
  ```
  ติดตั้งเสร็จแล้ว **ปิดและเปิดหน้าต่าง terminal ใหม่** ก่อนใช้งาน
- **macOS:** ตัวติดตั้งจาก [nodejs.org](https://nodejs.org) หรือ `brew install node@22`
- **Linux:** แนะนำ [nvm](https://github.com/nvm-sh/nvm) (ไม่ต้องใช้ sudo, สคริปต์ setup ติดตั้งให้ได้)
  ```bash
  curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
  # เปิด terminal ใหม่ แล้ว
  nvm install 22
  ```
  หรือใช้ตัวจัดการแพ็กเกจ: Fedora `sudo dnf install nodejs`, Ubuntu/Debian ผ่าน [NodeSource](https://github.com/nodesource/distributions), Arch `sudo pacman -S nodejs npm`

### ติดตั้ง Git (ไม่บังคับ)

- **Windows:** `winget install -e --id Git.Git` หรือ [git-scm.com](https://git-scm.com)
- **macOS:** `xcode-select --install`
- **Linux:** `sudo apt install git` / `sudo dnf install git`

## 2. ดาวน์โหลดโปรเจกต์

**ด้วย Git:**

```bash
git clone https://github.com/qwrtsdev/comclub-music.git
cd comclub-music
```

**ไม่มี Git:** เปิดหน้า repo บน GitHub กดปุ่มเขียว **Code → Download ZIP** แล้วแตกไฟล์ (Windows: คลิกขวา → Extract All) จะได้โฟลเดอร์ `comclub-music-main`

> repo นี้เป็น private ต้องได้รับสิทธิ์เข้าถึงจากเจ้าของก่อนถึงจะ clone หรือดาวน์โหลดได้

## 3. ติดตั้งด้วยสคริปต์ (แนะนำ)

สคริปต์ทำ 4 อย่างให้: เช็ก Node.js (ถ้าไม่มีจะถามว่าจะติดตั้งให้ไหม) → ติดตั้งแพ็กเกจ → สร้างไฟล์ `.env` พร้อมถามรหัสแอดมิน → build

**Windows:** เปิดโฟลเดอร์โปรเจกต์ แล้ว **ดับเบิลคลิก `setup.cmd`**
(หรือใน PowerShell: `.\setup.cmd`)

**Linux / macOS:** ในโฟลเดอร์โปรเจกต์

```bash
bash setup.sh
```

หน้าจอจะเดินทีละขั้นแบบนี้ (ตัวอย่างบน Windows หน้าตาบน Linux/macOS เหมือนกัน):

![ตัวอย่างหน้าจอสคริปต์ setup ทีละขั้น 1/4 ถึง 4/4](docs/setup-preview.png)

ข้อความยาวๆ ของ npm และ build จะไม่ขึ้นบนจอ แต่เก็บไว้ในไฟล์ `setup.log` ถ้าขั้นไหนพัง สคริปต์จะแสดง 25 บรรทัดสุดท้ายให้ดูเอง

ระหว่างทางจะถาม:

1. **รหัสแอดมิน** ใช้เข้า `/admin` และ `/player` (อย่างน้อย 4 ตัว ห้ามมี `"`) พิมพ์แล้วจะไม่ขึ้นบนจอ เป็นเรื่องปกติ
2. **พอร์ต** กด Enter เพื่อใช้ 3000

เสร็จแล้วจะขึ้น "พร้อมใช้งานแล้ว" ไปที่ [ข้อ 5](#5-เปิดใช้งานวันงาน) ได้เลย รันสคริปต์ซ้ำได้ทุกเมื่อ (เช่นอยากเปลี่ยนรหัส) ถ้ามี `.env` อยู่แล้วจะถามก่อนเขียนทับ

## 4. ติดตั้งเองทีละขั้น (ถ้าไม่ใช้สคริปต์)

ในโฟลเดอร์โปรเจกต์:

```bash
npm ci                      # 1. ติดตั้งแพ็กเกจ (ใช้ npm install ก็ได้)
cp .env.example .env        # 2. สร้างไฟล์ตั้งค่า   Windows: copy .env.example .env
```

3. เปิดไฟล์ `.env` ด้วยโปรแกรมแก้ข้อความ (Windows: `notepad .env`) แล้วแก้บรรทัดนี้เป็นรหัสของคุณ ค่าอื่นดูได้ที่ [ตั้งค่า](#ตั้งค่า-env)

   ```
   ADMIN_PASSWORD=รหัสที่คุณจะใช้
   ```

4. build หน้าเว็บและเซิร์ฟเวอร์:

   ```bash
   npm run build
   ```

## 5. เปิดใช้งานวันงาน

```bash
npm run share
```

รอ 5–15 วินาที จะขึ้นแบบนี้:

```
🌍 Public link for guests: https://xxxx-xxxx.trycloudflare.com
```

1. เปิด `http://localhost:3000/player` บนเครื่องที่ต่อลำโพง ใส่รหัสแอดมิน แล้วกด **เริ่มเล่นเพลง** (เบราว์เซอร์ต้องการให้กดหนึ่งครั้งก่อนเล่นเสียง)
2. ขึ้นจอใหญ่/โปรเจกเตอร์ได้เลย หน้านี้มี QR ของลิงก์สาธารณะให้แขกสแกน (กด **F** เพื่อเต็มจอ)
3. แอดมินเปิด `ลิงก์สาธารณะ/admin` จากมือถือตัวเอง ใส่รหัสเดียวกัน
4. เลิกงาน: กด `Ctrl + C` ในหน้าต่าง terminal ลิงก์สาธารณะจะหายไปทันที คิวยังเก็บไว้ในโฟลเดอร์ `data/`

ครั้งแรกที่รัน `share` โปรแกรมจะดาวน์โหลด `cloudflared` (โปรแกรมทางการของ Cloudflare) มาเก็บไว้เอง ไม่ต้องติดตั้งเพิ่ม
ถ้าแขกอยู่ Wi‑Fi เดียวกันหมด ใช้ `npm start` แทนได้ (ไม่มีลิงก์สาธารณะ)

**ครั้งต่อไป** ไม่ต้อง setup ใหม่ เปิด terminal ในโฟลเดอร์โปรเจกต์แล้ว `npm run share` อย่างเดียว

## 6. อัปเดตเป็นเวอร์ชันใหม่

```bash
git pull                    # ถ้าดาวน์โหลดเป็น ZIP: ดาวน์โหลดใหม่ แล้วย้ายไฟล์ .env และโฟลเดอร์ data/ ไปด้วย
bash setup.sh               # Windows: ดับเบิลคลิก setup.cmd (ตอบ N เพื่อใช้ .env เดิม)
```

## หน้าในระบบ

| หน้า | ใครใช้ | ทำอะไรได้ |
|---|---|---|
| `/` | แขกทุกคน | วางลิงก์ หรือ**พิมพ์ชื่อเพลงเพื่อค้นหาจาก YouTube** แล้วแตะ + เพื่อใส่คิว, วางลิงก์ playlist เพื่อเลือกเพลงจากในนั้น (มีปุ่มวางจากคลิปบอร์ด), ใส่ชื่อ, เห็นเพลงที่กำลังเล่นพร้อมแถบเวลา, เห็นคิว, รู้ว่าเพลงตัวเองอยู่คิวที่เท่าไหร่, ยกเลิกเพลงของตัวเองที่ยังไม่เล่น |
| `/player` | เครื่องที่ต่อลำโพง (ต้องใช้รหัส) | เล่นวิดีโอตามคิว, เล่นจบแล้วไปเพลงต่อไปเอง, QR สำหรับแขก, ปุ่มหยุด/ข้าม/เต็มจอ, คีย์ลัด Space = หยุด/เล่น, N = ข้าม, F = เต็มจอ |
| `/admin` | เจ้าของงาน (ต้องใช้รหัส) | ค้นหา/เพิ่มเพลง, วางลิงก์ playlist แล้วกด **ใส่ทั้งหมด** (สูงสุด 200 เพลง ข้ามเพลงที่มีในคิวแล้ว), ลากเรียงคิว (มือถือ: แตะค้างแล้วลาก), ลบ, ดันขึ้นเป็นเพลงถัดไป, ล้างคิว, หยุด/เล่นต่อ, ข้าม, ปรับเสียง, เปิด/ปิดรับเพลง, จำกัดความยาวเพลง, ดูเพลงที่เล่นไปแล้วและใส่กลับเข้าคิว, ดูจำนวนคนออนไลน์ |

## ระบบที่คิดเผื่อไว้แล้ว

- **ไม่มีข้อมูลชนกัน:** คิวมีที่เดียวบนเซิร์ฟเวอร์ ทุกคำสั่งทำทีละอัน แล้วส่งคิวล่าสุดให้ทุกเครื่องทันที (เทสแล้ว 50 คนกดพร้อมกัน เข้าครบไม่ซ้ำ)
- **ไม่ข้ามเพลงเกิน:** ถ้าจอส่งสัญญาณ "เล่นจบ" ซ้ำ (เช่นเปิด 2 แท็บ) จะข้ามแค่ครั้งเดียว และหน้าแอดมินเตือนถ้ามีจอเล่นเพลงเปิดอยู่มากกว่า 1 จอ หรือไม่มีเลย
- **คลิปที่เล่นไม่ได้** (เจ้าของปิดการฝัง, ถูกลบ, จำกัดประเทศ) ข้ามให้เองและบันทึกว่า "เล่นไม่ได้" ถ้าวิดีโอค้างโหลดเกิน 45 วินาทีก็ข้ามเหมือนกัน
- **ค้นหาและ playlist** ใช้ `youtubei.js` (ไม่ต้องมี API key) ค้นหาได้ 60 ครั้ง/นาทีต่อเครื่อง (ค้นหาอัตโนมัติขณะพิมพ์), playlist แบบส่วนตัวหรือ Mix อัตโนมัติ (`list=RD…`) เปิดไม่ได้ ถ้าวันหนึ่งค้นหาพัง ให้รัน `npm update youtubei.js`
- **ลิงก์ที่ไม่ใช่ YouTube** บอกแขกเป็นภาษาไทยว่าต้องทำยังไง รองรับลิงก์ youtu.be, m.youtube.com, music.youtube.com, shorts
- **เพลงซ้ำในคิว** ไม่รับ (เปิดได้ด้วย `ALLOW_DUPLICATES=true`)
- **กันแขกยึดคิว:** `MAX_PER_GUEST` จำกัดเพลงที่รอต่อคน, `ADD_COOLDOWN_SECONDS` เว้นระยะการเพิ่ม, `MAX_SONG_MINUTES` ข้ามคลิปยาว (เช่น mix 1 ชั่วโมง)
- **ปิดเครื่อง/เซิร์ฟเวอร์ล่มแล้วเปิดใหม่:** คิว ประวัติ การตั้งค่า และการล็อกอินแอดมินยังอยู่ (เก็บในโฟลเดอร์ `data/`)
- **เน็ตแขกหลุด:** เชื่อมต่อกลับเองและได้คิวล่าสุด
- **ลิงก์ Cloudflare หลุด:** เปิดลิงก์ใหม่ให้เอง และ QR บนจออัปเดตเอง (แขกต้องสแกนใหม่)
- **ความปลอดภัย:** ข้ามเพลง/ลบ/เรียงคิวได้เฉพาะคนที่มีรหัส, ใส่รหัสผิด 5 ครั้งล็อก 1 นาที, กดออกจากระบบแล้วการล็อกอินนั้นใช้ไม่ได้อีก, การล็อกอินหมดอายุใน 3 วัน
- **จอไม่ดับเอง** ระหว่างหน้า `/player` เปิดอยู่ (ใช้ Wake Lock ของเบราว์เซอร์)

## เช็กลิสต์วันงาน

- [ ] เสียบสายชาร์จโน้ตบุ๊ก และตั้งไม่ให้เครื่อง sleep เมื่อพับจอ/ไม่ได้ใช้
- [ ] ปิดโหมดประหยัดแบต / ปิดการอัปเดตอัตโนมัติระหว่างงาน
- [ ] ใช้ Chrome หรือ Edge บนเครื่องเล่นเพลง และเปิด `/player` ไว้แท็บเดียว
- [ ] ลองวางเพลงจากมือถือที่ใช้เน็ตมือถือ (ปิด Wi‑Fi) ก่อนแขกมา 1 รอบ
- [ ] ถ้าจะปิดรับเพลงช่วงพิธี/กล่าวเปิดงาน ใช้สวิตช์ "เปิดรับเพลงจากแขก" ในหน้าแอดมิน
- [ ] เลิกงาน: กด `Ctrl + C` ในหน้าต่างที่รันอยู่ ลิงก์สาธารณะจะหายไปทันที

## แก้ปัญหา

| อาการ | ทางแก้ |
|---|---|
| ไม่มีเสียง / ไม่เล่น | ที่หน้า `/player` กดปุ่ม **เริ่มเล่น** หนึ่งครั้ง และดูว่าไม่ได้กดหยุดไว้ในหน้าแอดมิน |
| ลิงก์ `trycloudflare.com` ไม่ขึ้น | เช็กเน็ตเครื่องที่รัน ลองรันใหม่ ถ้าเน็ตบริษัท/มหาลัยบล็อก ให้ใช้ฮอตสปอตมือถือแทน |
| แขกเข้าลิงก์เดิมไม่ได้ | ลิงก์ฟรีเปลี่ยนทุกครั้งที่รันใหม่หรือหลุด ให้สแกน QR บนจอใหม่ |
| `Port 3000 is already in use` | มีโปรแกรมอื่นใช้พอร์ตอยู่ ปิดตัวเก่า หรือตั้ง `PORT=3001` ใน `.env` |
| ลืมตั้งรหัส | โปรแกรมสุ่มรหัสให้และพิมพ์ไว้ในหน้าต่างที่รัน ตั้ง `ADMIN_PASSWORD` ใน `.env` เพื่อใช้รหัสถาวร |
| `node` / `npm` is not recognized | ติดตั้ง Node.js แล้วยังไม่ได้เปิดหน้าต่าง terminal ใหม่ ปิดแล้วเปิดใหม่ |
| `running scripts is disabled on this system` (Windows) | ใช้ `setup.cmd` แทนการรัน `setup.ps1` ตรงๆ หรือรันคำสั่งด้วย `npm.cmd` แทน `npm` |
| `npm ci` ไม่ผ่าน | ลบโฟลเดอร์ `node_modules` แล้วรัน setup ใหม่ ถ้ายังไม่ได้ ใช้ `npm install` |
| อยากล้างทุกอย่างเริ่มงานใหม่ | ปิดโปรแกรม ลบโฟลเดอร์ `data/` แล้วรันใหม่ |
| คนเยอะมาก (เกิน ~150 คนเปิดหน้าเว็บพร้อมกัน) | ลิงก์ฟรีของ Cloudflare รับการเชื่อมต่อพร้อมกันได้ราว 200 ใช้วิธี deploy ด้านล่างแทน |

## คำสั่งทั้งหมด

| คำสั่ง | ทำอะไร |
|---|---|
| `bash setup.sh` / `setup.cmd` | ติดตั้งและตั้งค่าครั้งแรก (หรือเปลี่ยนรหัส) |
| `npm run go` | build แล้วเปิดพร้อมลิงก์สาธารณะ |
| `npm run build` | build หน้าเว็บและเซิร์ฟเวอร์ |
| `npm run share` | เปิดเซิร์ฟเวอร์ + ลิงก์สาธารณะ (ต้อง build ก่อน) ใช้อันนี้วันงาน |
| `npm start` | เปิดเซิร์ฟเวอร์อย่างเดียว ใช้ได้ใน Wi‑Fi เดียวกัน หรือบนเซิร์ฟเวอร์จริง |
| `npm run dev` | โหมดพัฒนา แก้โค้ดแล้วหน้าเว็บรีโหลดเอง เปิด `http://localhost:5173` |
| `npm test` | รันเทสอัตโนมัติ (42 เทส) |
| `npm run typecheck` | เช็ก TypeScript |

## ตั้งค่า (`.env`)

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `ADMIN_PASSWORD` | (สุ่มให้ถ้าไม่ตั้ง) | รหัสเข้า `/admin` และ `/player` |
| `PORT` | `3000` | พอร์ต |
| `MAX_QUEUE` | `200` | เพลงในคิวสูงสุด |
| `MAX_PER_GUEST` | `0` (ไม่จำกัด) | แขกหนึ่งคนมีเพลงรอได้กี่เพลง |
| `ADD_COOLDOWN_SECONDS` | `0` | ต้องรอกี่วินาทีก่อนเพิ่มเพลงถัดไป |
| `MAX_SONG_MINUTES` | `0` (ไม่จำกัด) | ข้ามเพลงที่ยาวเกิน (แก้สดในหน้าแอดมินได้) |
| `ALLOW_DUPLICATES` | `false` | ให้ใส่เพลงซ้ำในคิวได้ |
| `PUBLIC_URL` | – | ลิงก์ถาวรสำหรับ QR ถ้ามีโดเมนของตัวเอง |
| `DATA_DIR` | `./data` | ที่เก็บคิวและการล็อกอิน |
| `TRUST_PROXY` | อัตโนมัติ | ตั้ง `true` ถ้าวางหลัง reverse proxy |
| `TUNNEL` | `false` | ตั้ง `true` = เปิดลิงก์ Cloudflare ทุกครั้ง (เหมือน `npm run share`) |

---

## ทางเลือก: deploy ขึ้นเซิร์ฟเวอร์ (ไม่ต้องเปิดโน้ตบุ๊กเป็นเซิร์ฟเวอร์)

วิธีหลักข้างบนพอสำหรับงาน 1–2 วันแล้ว ส่วนนี้สำหรับกรณีอยากได้ลิงก์ถาวร หรือคนเยอะมาก แม้เซิร์ฟเวอร์จะอยู่บนคลาวด์ ก็ยังต้องมีเครื่องหนึ่งเปิดหน้า `/player` เพื่อเล่นเสียงออกลำโพงอยู่ดี

> ⚠️ Vercel / Netlify / Cloudflare Pages แบบ serverless **ใช้ไม่ได้** เพราะแอปนี้ต้องเปิดการเชื่อมต่อค้างไว้ (WebSocket) และเก็บคิวไว้ในหน่วยความจำของเซิร์ฟเวอร์ตัวเดียว

### Render (มีแพ็กเกจฟรี)

1. เอาโค้ดขึ้น GitHub repo ของคุณ (อย่าใส่ไฟล์ `.env` ขึ้นไป มี `.gitignore` กันไว้แล้ว)
2. ที่ render.com → New → **Web Service** → เลือก repo
3. ตั้งค่า
   - Runtime: Node
   - Build command: `npm ci && npm run build`
   - Start command: `npm start`
   - Instance type: Free
   - Environment: `ADMIN_PASSWORD` = รหัสของคุณ, `NODE_VERSION` = `22`
4. Deploy แล้วใช้ลิงก์ `https://ชื่อ.onrender.com` (QR ใช้ลิงก์นี้อัตโนมัติ)

ข้อจำกัดแพ็กเกจฟรี: ถ้าไม่มีใครเข้าเว็บราว 15 นาที เครื่องจะหลับ ครั้งต่อไปที่เปิดจะช้า ~1 นาที และดิสก์ไม่ถาวร คิวจะหายถ้าเครื่องรีสตาร์ท ระหว่างงานที่มีหน้า `/player` เปิดค้างไว้ปกติจะไม่เป็นปัญหา แต่แนะนำให้ลองก่อนวันงาน

### VPS ของตัวเอง ด้วย Docker

```bash
cp .env.example .env     # แล้วแก้ ADMIN_PASSWORD
docker compose up -d --build
```

เปิดพอร์ต 3000 หรือวาง [Caddy](https://caddyserver.com) ไว้ข้างหน้าเพื่อให้มี https อัตโนมัติ:

```
party.example.com {
    reverse_proxy localhost:3000
}
```

แล้วตั้ง `PUBLIC_URL=https://party.example.com` ใน `.env`

ถ้าไม่ใช้ Docker: `npm ci && npm run build && npm start` แล้วใช้ `pm2` หรือ systemd ให้รันตลอด

---

## สำหรับนักพัฒนา

**Stack:** Node.js + Express 5 + Socket.IO (เรียลไทม์), React 19 + Vite + Tailwind CSS v4, dnd-kit (ลากเรียงที่ใช้ได้บนมือถือ), zod (ตรวจข้อมูลทุกคำสั่ง), TypeScript ทั้งโปรเจกต์, Vitest

```
server/
  index.ts      อ่าน .env, เปิดเซิร์ฟเวอร์, ลิงก์ Cloudflare
  app.ts        HTTP API + Socket.IO + การล็อกอินแอดมิน + บันทึกลงไฟล์
  queue.ts      คิว (แหล่งข้อมูลเดียว ทุกคำสั่งอ้างอิงเพลงด้วย id)
  youtube.ts    แยก video id จากลิงก์, ดึงชื่อเพลง
  tunnel.ts     Cloudflare quick tunnel
  types.ts      ชนิดข้อมูลที่ใช้ร่วมกับหน้าเว็บ
web/src/
  pages/Guest.tsx  Player.tsx  Admin.tsx
  components/ui.tsx   lib/socket.ts  lib/admin.ts
test/            เทสคิว + เทสเซิร์ฟเวอร์จริงด้วย client หลายตัว
```

**ทำไมไม่ชนกัน:** Node ทำงานเธรดเดียว ทุกคำสั่งแก้คิวแบบ synchronous แล้วเพิ่ม `version` และส่ง state ทั้งก้อนให้ทุก client คำสั่งเรียงคิวส่งเป็น "ย้าย id นี้ไปก่อน id นั้น" จึงยังถูกต้องแม้คิวเปลี่ยนระหว่างลาก และ "เล่นจบ" ต้องระบุ id ของเพลงที่กำลังเล่น จึงข้ามซ้ำไม่ได้

---

## English summary

1. Install Node.js 22 LTS, clone `https://github.com/qwrtsdev/comclub-music`, then run `bash setup.sh` (Linux/macOS) or double-click `setup.cmd` (Windows). It checks Node, installs packages, asks for the admin password (writes `.env`) and builds. Manual: `npm ci`, `cp .env.example .env`, set `ADMIN_PASSWORD`, `npm run build`.
2. `npm run share` starts the server with a free Cloudflare quick tunnel (no account). It prints a public `https://….trycloudflare.com` link; guests on any network can use it.
3. Open `http://localhost:3000/player` on the computer with speakers, log in and press Start. It shows a QR code with the public link.
4. Guests can type a song name to search YouTube, or paste a playlist link to pick songs from it. Admins open `/admin` (same password) to load a whole playlist ("add all", up to 200), drag-reorder, delete, play next, skip, pause, set volume, close submissions, limit song length and re-add from history.

The queue, history, settings and admin logins survive restarts (`data/`). `npm start` runs without the tunnel (same Wi‑Fi or a real server). Serverless hosts (Vercel etc.) won't work because the app needs a long-lived WebSocket server; use Render (free tier), any VPS (Dockerfile included) or just the laptop + tunnel. Quick-tunnel links change on every run and handle roughly 200 concurrent connections.

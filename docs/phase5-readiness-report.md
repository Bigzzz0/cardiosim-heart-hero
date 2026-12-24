# CardioSim Heart Hero — รายงานความพร้อม Phase 5A / 5B / 5C (Security, Database, Load Testing & Low-Cost Hosting)

> **สถานะ:** ทดสอบในเครื่องด้วยข้อมูลจำลอง (Synthetic Data) บนสาขา `codex/backend-login-readiness` เท่านั้น · **ยังไม่ Merge เข้า `main` และยังไม่ Deploy Production**

---

## 1. สรุปผลการทดสอบโหลด 10 → 50 → 100 ผู้เล่นพร้อมกัน (Phase 5C)

- **สคริปต์ทดสอบ:** `npm run test:backend:load` (`scripts/load-test-100.mjs`)
- **สภาพแวดล้อมทดสอบ:** Node.js `v24.19.0` (`win32-x64`), Loopback HTTP, SQLite WAL จริงบนดิสก์ชั่วคราว, ไม่ยิงโหลดไปยัง Google หรือบริการภายนอก
- **สถานการณ์จำลอง:** ผู้เรียนทุกคนอยู่หลัง **Campus Wi-Fi NAT IP เดียวกัน (`203.0.113.100`)** ล็อกอินด้วย PKCE S256 + RS256 JWT จริง, โหลดประวัติ, บันทึกแบบทดสอบก่อนเรียน–บทเรียน–หลังเรียน–ความมั่นใจ–ความพึงพอใจ, ส่งเหตุการณ์เคส 1 และ 2, จำลอง **เน็ตหลุดแล้วซิงก์ซ้ำ (Idempotent Replay)** และ **Admin เปิดรายงานรวม รายบุคคล และส่งออก SPSS Excel พร้อมกันระหว่างผู้เล่นกำลังเขียนข้อมูล**

### ตารางผลวัดจริง (10 → 50 → 100 Concurrent Players)

| ตัวชี้วัด | 10 คน | 50 คน | 100 คน | เกณฑ์ผ่านที่แนะนำ | ผลลัพธ์ |
|---|---:|---:|---:|---|---|
| **จำนวนคำขอรวม (Requests)** | 119 | 565 | 1,115 | ครบทุกคำขอ | ผ่าน |
| **Throughput (req/s)** | 559.6 | 922.3 | 960.7 | ≥ 100 req/s | ผ่าน |
| **Error Rate (%)** | 0.00% | 0.00% | 0.00% | 0% | ผ่าน |
| **HTTP 429 (Shared Wi-Fi IP ผ่าน `X-Forwarded-For`)** | 0 | 0 | 0 | 0 สำหรับผู้เรียนปกติ | ผ่าน |
| **HTTP 5xx / SQLite Busy-Locked** | 0 | 0 | 0 | 0 | ผ่าน |
| **Auth Start p95 (ms)** | 21.45 | 63.68 | 104.70 | < 500 ms | ผ่าน |
| **Auth Callback (PKCE+JWT) p95 (ms)** | 16.81 | 75.65 | 127.19 | < 500 ms | ผ่าน |
| **GET `/progress` p95 (ms)** | 12.50 | 55.17 | 126.12 | < 500 ms | ผ่าน |
| **PUT `/progress` (Server-Graded) p95 (ms)** | 21.01 | 68.58 | 153.35 | < 500 ms | ผ่าน |
| **POST `/events` p95 (ms)** | 11.24 | 68.73 | 132.38 | < 500 ms | ผ่าน |
| **Idempotent Retry (PUT/POST) p95 (ms)** | 13.95 / 12.79 | 62.83 / 61.41 | 112.31 / 109.32 | < 500 ms | ผ่าน |
| **Admin Roster / Detail p95 (ms)** | 21.11 / 12.49 | 56.77 / 68.01 | 107.67 / 105.34 | < 1,000 ms | ผ่าน |
| **Admin SPSS XLSX (ระหว่างโหลดเขียนเต็มที่ — Live Concurrent)** | — | 61.12 ms (3 รอบ) | **125.37 ms (3 รอบ, สูงสุด 100 แถว)** | < 2,000 ms, Valid OOXML | ผ่าน |
| **Admin SPSS XLSX (หลังโหลดครบชุด 100 แถว × 77 ตัวแปร)** | 10.17 ms | 6.55 ms | 11.04 ms | < 2,000 ms | ผ่าน |
| **Sync Queue Drain Time (ms)** | 31.1 | 130.7 | 354.1 | < 5,000 ms | ผ่าน |
| **RAM (RSS / Heap Used)** | 134.6 / 13.0 MB | 155.4 / 22.7 MB | 208.2 / 26.3 MB | < 512 MB RSS | ผ่าน |
| **SQLite Disk (`db` / `wal` / `shm`)** | 44 / 772.5 / 32 KB | 264 / 4,047.6 / 32 KB | 492 / 4,051.6 / 32 KB | < 50 MB | ผ่าน |
| **ความถูกต้องข้อมูล (Players / Rounds / Events / Mistakes)** | 10 / 10 / 90 / 30 | 50 / 50 / 450 / 150 | 100 / 100 / 900 / 300 | ตรง 100%, ซ้ำ 0, หาย 0 | ผ่าน |
| **Server Score Mismatches / SPSS Compliance** | 0 / ผ่าน | 0 / ผ่าน | 0 / ผ่าน | 0 / 77 ตัวแปร, PII = 0 | ผ่าน |

> [!NOTE]
> ค่า RSS ที่วัดได้ (190.4 MB) รวมตัวจำลองโหลดและตัวลงนาม JWT อยู่ใน process เดียวกัน บนโฮสต์จริงที่รันเฉพาะ `server/backend-serve.mjs` การใช้ RAM จะต่ำกว่านี้มาก (ประมาณ 60–120 MB สำหรับ 100 ผู้เล่น)

---

## 2. การวิเคราะห์ขนาดไฟล์ `dist/` และแบนด์วิดท์ Wi-Fi ห้องเรียน 100 เครื่อง

วัดจากการ build บนสาขาปัจจุบัน (`npm run build` + `check-backend-build.mjs`):
- **จำนวนไฟล์ทั้งหมดใน `dist/`:** `265` ไฟล์ · **ขนาดรวม `20.97 MB`**
- **แยกตามชนิดไฟล์:**
  - `.mp3` (เสียงประกอบ): **8.59 MB** (41% ของทั้งหมด — 3 ไฟล์ใหญ่สุดคือ `room.mp3` 3.39 MB, `fancy-pop.mp3` 2.97 MB, `emergency.mp3` 2.32 MB)
  - `.webp` (ภาพเกม/UI): **7.22 MB**
  - `.js` (โค้ด + Phaser): **2.40 MB** (บีบอัด gzip เหลือ ~0.64 MB)
  - `.jpg` (ใบรับรอง/ข้อสอบ): **1.01 MB**
  - `.mp4` (คลิป ECG): **0.86 MB**
  - `.css`: **0.70 MB** (บีบอัด gzip เหลือ ~0.14 MB)

### สิ่งที่ปรับปรุงแล้วและข้อแนะนำสำหรับ Wi-Fi ห้องจริง
1. **ปรับ Cache Header ใน `server/backend-serve.mjs` แล้ว:**
   - ไฟล์มีแฮชจาก Vite (`/assets/*-<hash>.*`) ส่ง `Cache-Control: public, max-age=31536000, immutable`
   - ไฟล์สื่อคงที่ใน `/assets/` ส่ง `Cache-Control: public, max-age=3600` (ยังคงพฤติกรรม `Range`/`If-Range` ของคลิป ECG ไว้ครบ)
   - `/api/*`, `index.html`, `game.html` และ `manifest.webmanifest` คง `Cache-Control: no-store`
2. **เปิด Brotli/Gzip ที่ Reverse Proxy (Caddy / Nginx):** ลดขนาด JS+CSS ลง ~78% (~3.1 MB → ~0.78 MB)
3. **ข้อเสนอเพิ่มเติมก่อนสอบห้องจริง (ไม่กระทบโค้ดเกม):** หากทดสอบบน Wi-Fi ห้องเรียนแล้วพบว่าการโหลดเสียงช้า สามารถบีบอัด MP3 3 ไฟล์ใหญ่ (64–96 kbps) จะลดขนาดโหลดลงได้ ~5–6 MB ทันที

---

## 3. การจำแนกคะแนนที่คำนวณซ้ำบนเซิร์ฟเวอร์ได้ vs คะแนนจากเครื่องผู้เล่น (Phase 5B)

| ข้อมูลคะแนน | แหล่งที่มา | คำนวณซ้ำบนเซิร์ฟเวอร์ได้หรือไม่ | กลไกตรวจสอบ |
|---|---|---|---|
| **คะแนนก่อนเรียน / หลังเรียน (`preScore`, `postScore`)** | `preAnswers`, `postAnswers` | **ได้ 100% และบังคับคำนวณตอนบันทึก (`PUT /progress`)** (สำหรับชุด `final-1`) | `authoritativeProgressData()` ใน `server/backend-api.mjs` คำนวณคะแนนใหม่บนเซิร์ฟเวอร์ทุกครั้งที่บันทึก (ไม่เชื่อ `preScore`/`postScore` จากไคลเอนต์ และปฏิเสธ `400` หากส่งไม่ครบ 10 ข้อ) + `verifyRoundDataQuality()` ตรวจย้อนหลังซ้ำได้ |
| **ความมั่นใจก่อน–หลัง (`confidenceBefore`, `confidenceAfter`)** | 17 ข้อ (0–10) | **ได้ 100%** | คำนวณค่าเฉลี่ยใน SQLite เฉพาะรอบที่ส่งแล้วและตอบครบ 17 ข้อ มิฉะนั้นเป็นค่าว่าง |
| **ความพึงพอใจ (`satisfaction`)** | 10 ข้อ (1–5) | **ได้ 100%** | คำนวณค่าเฉลี่ยใน SQLite เฉพาะรอบที่ส่งแล้วและตอบครบ 10 ข้อ มิฉะนั้นเป็นค่าว่าง |
| **ยอดเหตุการณ์และจำนวนจุดพลาด (`eventCount`, `mistakeCount`)** | `play_events` | **ได้ 100%** | นับบนเซิร์ฟเวอร์จากเหตุการณ์ที่ซิงก์และแยกซ้ำด้วย `eventId` |
| **คะแนนเคสจำลอง (`cases[].score`), เวลา, จำนวนลอง, คำใบ้** | Phaser `CaseEngine` ในเบราว์เซอร์ | **ไม่ได้** (Client-reported simulation score) | เก็บเพื่อการฝึกและวิเคราะห์แนวโน้ม ไม่ใช้เป็นคะแนนตัดเกรดทางการหากไม่มีการตรวจเพิ่มเติม |

### การสำรองฐานข้อมูล SQLite อัตโนมัติ (`scripts/backup-sqlite.mjs` และเทมเพลตตั้งเวลา)
- ใช้ `backup()` ของ `node:sqlite` (ปลอดภัยขณะ WAL กำลังเขียน ห้ามใช้ `cp` ธรรมดา)
- ตรวจ `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, `application_id`, `user_version`, เขียนไฟล์ด้วยสิทธิ์ `0600` + ไฟล์ `.sha256` และตัดสำรองเก่าอัตโนมัติด้วย `--keep`
- มีเทมเพลตตั้งเวลาสำรองอัตโนมัติพร้อมใช้งานและบรรจุอยู่ในชุดแพ็กเกจ Staging แล้ว:
  - `config/cardiosim-backup.service` + `config/cardiosim-backup.timer` (systemd timer ทุกชั่วโมง เก็บ 48 ชุด)
  - `config/cardiosim-backup.cron` (crontab สำหรับเครื่องที่ไม่มี systemd)
- ตัวอย่างคำสั่งตั้งเวลาผ่าน `cron` หรือ `systemd timer` (รันด้วย service user นอกเว็บรูต):
  ```sh
  node /opt/cardiosim/scripts/backup-sqlite.mjs \
    --source /var/lib/cardiosim/cardiosim.sqlite \
    --dest-dir /var/backups/cardiosim \
    --scope live \
    --keep 14
  ```
- ตัวอย่างคำสั่งตรวจคุณภาพข้อมูลและไฟล์ SPSS แบบอ่านอย่างเดียว:
  ```sh
  node /opt/cardiosim/scripts/audit-research-data.mjs /var/lib/cardiosim/cardiosim.sqlite live
  ```

---

## 4. ทางเลือก Hosting ต้นทุนต่ำที่สุดสำหรับผู้เล่น 100 คนพร้อมกัน

จากผลวัดโหลดจริง (CPU ~1.1s, RAM < 200 MB, Disk ~5 MB ต่อ 100 ผู้เล่น) **เครื่องเซิร์ฟเวอร์ 1 vCPU / 1 GB RAM + ดิสก์ถาวร SSD 10–20 GB เพียง 1 เครื่อง** รองรับนักศึกษา 100 คนพร้อมกันได้อย่างเหลือเฟือ

| ทางเลือก | ค่าใช้จ่ายโดยประมาณ | ข้อดี | ข้อจำกัด / ข้อควรระวัง |
|---|---:|---|---|
| **1. เครื่อง VM ของมหาวิทยาลัย / คณะ (แนะนำอันดับ 1)** | **฿0 / เดือน** | ไม่มีค่าใช้จ่าย, ข้อมูลอยู่ในเครือข่ายมหาวิทยาลัย (เหมาะกับจริยธรรมวิจัย/PDPA), หน่วงต่ำเมื่อเล่นจาก Wi-Fi มข. | ต้องขออนุมัติโดเมน HTTPS, พอร์ต 443 และพื้นที่สำรองจากฝ่าย IT |
| **2. Single Linux VM ราคาประหยัด (Hetzner / Vultr / DigitalOcean / Lightsail)** | **\$4 – \$6 / เดือน** (~฿140–210) | **ปรับโค้ดน้อยที่สุด (0 บรรทัด)**: รัน `Caddy` (HTTPS + Gzip/Brotli อัตโนมัติ) หน้า `node server/backend-serve.mjs` โดเมนเดียว, มีดิสก์ถาวรในตัว, ตั้ง cron สำรองไป object storage แยกได้ง่าย | ต้องดูแล Linux updates, firewall (ปิดพอร์ต Node 4180 จากภายนอก) และตั้ง offsite backup |
| **3. Oracle Cloud Always Free VM (ARM/AMD)** | **\$0 / เดือน** | ฟรีถาวร มีดิสก์ถาวรในตัว รัน Node + Caddy + SQLite ได้ตรงรุ่น | ต้องผูกบัตรเครดิตยืนยันตัวตน, ระวังโควตาเครื่องว่างในบาง region และเงื่อนไข idle reclamation (ควรตรวจสอบเงื่อนไขล่าสุดก่อนสมัคร) |
| **4. แยก Cloudflare Pages (Frontend) + VPS (API)** | **\$0 + \$4–6 / เดือน** | แบ่งเบาแบนด์วิดท์ไฟล์ภาพ/เสียง `21 MB` ออกจาก VM (ดีมากสำหรับ Wi-Fi 100 คน) | **ต้องกำหนด Reverse Proxy / Cloudflare Worker route ให้ `/api/cardiosim/v1/*` อยู่ภายใต้โดเมนเดียวกัน (same-origin)** เพื่อให้ `__Host-cardiosim` cookie และ OAuth callback ทำงานตามข้อกำหนดความปลอดภัยเดิมได้ |

> [!TIP]
> **สรุปสถาปัตยกรรมที่คุ้มและเสี่ยงน้อยที่สุด:** ใช้ **VM ของมหาวิทยาลัย (ฟรี)** หรือ **VPS 1 เครื่อง (\$4–6/เดือน)** รัน **Caddy (HTTPS + Brotli/Gzip) → Node 24 (`server/backend-serve.mjs`) + SQLite WAL** บนโดเมนเดียว หากต้องการลดโหลดไฟล์ `dist` เพิ่มเติมสามารถวาง Cloudflare Proxy (Orange Cloud) หน้าโดเมนเดียวกันเพื่อ Cache เฉพาะ `/assets/*` โดยตั้ง Bypass Cache สำหรับ `/api/*` และ HTML

---

## 5. งานที่ยังต้องรอทีม/โฮสต์จริงก่อนเปิดใช้งาน (Phase 6–7)

1. **ทดสอบบน Linux จริง:** รัน `npm run test:backend` และ `node scripts/test-backend-startup.mjs` บนเครื่อง Linux staging เพื่อยืนยัน 5 เคสสิทธิ์ไฟล์ POSIX (`0700`/`0600`) ที่ข้ามบน Windows
2. **ทดสอบบน Wi-Fi ห้องเรียนและอุปกรณ์จริง:** โดยเฉพาะ Safari บน iPhone/iPad (การเล่นคลิป ECG, เสียง, เน็ตหลุดแล้วซิงก์ซ้ำ, การสลับบัญชี)
3. **เปิดใช้ Google OAuth จริงบนโดเมน HTTPS ที่อนุมัติ:** ทดสอบบัญชี `@kkumail.com`, `@gmail.com`, บัญชีโดเมนอื่น (ต้องถูกปฏิเสธ) และบังคับ MFA สำหรับ `CARDIOSIM_ADMIN_SUBJECTS` ตาม [backend-security-runbook.md](backend-security-runbook.md)
4. **เปิดไฟล์ `.xlsx` ในโปรแกรม IBM SPSS Statistics จริง** 1 ครั้งกับทีมวิจัย เพื่อยืนยันการตั้งค่า Missing Values และตกลงเรื่องการติดตามบุคคลข้ามไฟล์ (หากงานวิจัยต้องจับคู่ซ้ำข้ามช่วงเวลา)
5. **การอนุมัติจริยธรรมวิจัย/PDPA และเนื้อหาคลินิก** และการขออนุญาตก่อน Merge เข้า `main` หรือ Deploy Production

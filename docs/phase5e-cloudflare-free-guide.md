# CardioSim Heart Hero — คู่มือและผลตรวจโควตา Cloudflare Free Plan 0 บาท/เดือน (Phase 5E)

> [!IMPORTANT]
> **ขอบเขต Phase 5E:** พัฒนาส่วนเชื่อมต่อ **Cloudflare Pages + Pages Functions (Workers) + D1** แยกออกจากระบบเดิมโดย **ไม่ลบหรือกระทบระบบ Oracle Cloud / Node.js + SQLite (`server/*.mjs`)** และ **ไม่แตะโค้ดเกมหรือ Merge เข้า `main`** · **ไม่สมัครบริการเสียเงินและไม่เปิด Billing**

---

## 1. สถาปัตยกรรมที่แยกชั้น Storage และ Runtime ชัดเจน

| ชั้นระบบ | Oracle Cloud / Linux VM (เดิม — คงไว้ 100%) | Cloudflare Free (Phase 5E — แยกใหม่) |
|---|---|---|
| **Static Frontend (`dist/`)** | Node (`server/backend-serve.mjs`) + Caddy | **Cloudflare Pages CDN (Unlimited Free Bandwidth & Requests)** |
| **API Runtime** | Node.js 24 HTTP (`server/backend-api.mjs`, `backend-auth.mjs`) | **Cloudflare Pages Functions / Workers** (`functions/api/cardiosim/v1/[[route]].js`, `cloudflare/worker-app.mjs`) |
| **Crypto & OIDC JWT** | `node:crypto` + `jose` | **Pure Web Crypto (`crypto.subtle`)** (`cloudflare/web-crypto.mjs`) — ไม่มี Node-only dependency |
| **Database Layer** | Sync SQLite WAL (`server/backend-store.mjs`) | **Async Cloudflare D1 Adapter** (`cloudflare/d1-store.mjs` + `cloudflare/schema.sql`) |
| **Sessions & Rate Limit** | ในหน่วยความจำ 1 process | **D1 Tables** (`sessions`, `oauth_flows`, `rate_limits`, `revoked_admins`, `admin_audit_logs`) รองรับหลาย Isolate อัตโนมัติ |
| **Excel / SPSS Export** | `server/admin-workbook.mjs` (`level: 3` deflate, สูงสุด 500 รอบ) | `server/admin-workbook.mjs` (**`level: 0` ZIP Store** เพื่อคุม CPU < 10 ms, สูงสุด 250 รอบ/ไฟล์บน Free Plan) |
| **Backup & Restore** | `scripts/backup-sqlite.mjs` + `systemd timer` | `scripts/backup-d1.mjs` (`wrangler d1 export --remote` + SQLite Replay Integrity Check + SHA-256) |

---

## 2. ผลทดสอบโหลด 10 → 50 → 100 ผู้เล่นพร้อมกัน และตรวจโควตา Cloudflare Free Plan

รันด้วย `npm run test:cf:load` (`scripts/test-cloudflare-load-100.mjs`) ผ่านตัวจำลอง D1 ที่วัดทุกคำสั่ง SQL (`rows_read`, `rows_written`), จำนวน Worker Requests, และเวลา JS CPU จริง โดยผู้เล่น 100 คนอยู่หลัง **Campus Wi-Fi IP เดียวกัน (`CF-Connecting-IP: 203.0.113.100`)** พร้อมจำลองเน็ตหลุดซิงก์ซ้ำและ Admin ส่งออก SPSS ระหว่างโหลด:

### ตารางเปรียบเทียบการใช้งานจริงกับโควตา Cloudflare Free Plan (฿0/เดือน)

| โควตา Cloudflare Free Plan | ขีดจำกัดฟรี | ใช้จริง: 10 คน | ใช้จริง: 50 คน | ใช้จริง: 100 คน | % โควตาต่อวัน (100 คน) | ผลประเมิน |
|---|---:|---:|---:|---:|---:|---|
| **Pages Static Requests & Bandwidth** (`dist` 20.97 MB) | **Unlimited** | 0 Worker Reqs | 0 Worker Reqs | **0 Worker Reqs** | **0%** | ✅ เหลือเฟือ (โหลดภาพ/เสียงฟรีผ่าน Edge CDN) |
| **Workers API Requests / วัน** | **100,000** | 118 | 560 | **1,109** | **1.11%** | ✅ รองรับได้ ~90 ห้องเรียน/วัน |
| **Workers JS CPU Time / คำขอ** | **10 ms** | เฉลี่ย 1.98 ms | เฉลี่ย 0.72 ms | **เฉลี่ย 0.73 ms** | ต่ำกว่า 10 ms | ✅ ผ่าน (ดูผล Excel ด้านล่าง) |
| **D1 Rows Read / วัน** | **5,000,000** | 3,065 | 21,709 | **39,079** | **0.78%** | ✅ รองรับได้ ~127 ห้องเรียน/วัน |
| **D1 Rows Written / วัน** | **100,000** | 393 | 1,879 | **3,726** | **3.73%** | ✅ รองรับได้ **~26 ห้องเรียน/วัน** |
| **D1 Storage รวม** | **5,120 MB (5 GB)** | 2.24 MB | 4.18 MB | **4.55 MB** | **0.09%** | ✅ เหลือเฟือ |
| **HTTP Error / 429 / 5xx** | 0 | 0 / 0 / 0 | 0 / 0 / 0 | **0 / 0 / 0** | — | ✅ ผ่าน 100% |

### ผลการวัด JS CPU สำหรับการส่งออก SPSS Excel (`.xlsx`) เทียบเพดาน 10 ms ของ Workers Free Plan

| จำนวนแถว (77 ตัวแปร SPSS) | เดิม: ZIP Deflate (`level: 3`) | ใหม่สำหรับ Workers: ZIP Store (`level: 0`) | ผ่านเกณฑ์ 10 ms Free CPU? |
|---:|---:|---:|---|
| **50 รอบ** | 10.17 ms (17 KB) ❌ เสี่ยงเกิน | **1.78 ms** (123 KB) | ✅ ผ่านสบาย |
| **100 รอบ (1 ห้องเต็ม)** | 13.37 ms (29 KB) ❌ เกิน 10 ms | **2.97 ms** (216 KB) | ✅ ผ่านสบาย |
| **250 รอบ** | 22.68 ms (67 KB) ❌ เกิน 10 ms | **6.94 ms** (506 KB) | ✅ ผ่าน (ค่าเพดานเริ่มต้นบน CF Free) |
| **500 รอบ** | 27.52 ms (131 KB) ❌ เกิน 10 ms | 13.45 ms (990 KB) ⚠️ เกิน 10 ms | ⚠️ แบ่งกรองตามช่วงวันที่ (≤ 250 รอบ/ไฟล์) |

> [!TIP]
> **ข้อค้นพบสำคัญก่อนเปิดใช้จริง:** การเปลี่ยน `level: 0` (ZIP Store — ไฟล์ `.xlsx` มาตรฐานเปิดได้ใน Excel และ IBM SPSS ตรงทุกประการ) ลดเวลา CPU ของการส่งออก SPSS 100 คนจาก `13.37 ms` เหลือเพียง **`2.97 ms`** และตั้งเพดานปลอดภัยบน Cloudflare Free ไว้ที่ **`250` รอบ/ไฟล์** (ปรับได้ผ่าน `CARDIOSIM_MAX_EXPORT_ROUNDS`) เพื่อกัน Cloudflare Error `1102` (CPU Time Limit Exceeded) ส่วนฝั่ง Oracle/Node เดิมยังคง `level: 3` และ `500` รอบ/ไฟล์ตามปกติ

---

## 3. เปรียบเทียบทางเลือก 0 บาท/เดือน: Cloudflare Free vs Oracle Cloud Always Free

| เกณฑ์ | Cloudflare Free (Pages + Workers + D1) | Oracle Cloud Always Free (VM + Caddy + SQLite) |
|---|---|---|
| **ต้องผูกบัตรเครดิตหรือไม่** | **ไม่ต้องผูกบัตร / ไม่ต้องเปิด Billing** | ต้องผูกบัตรเพื่อยืนยันตัวตน |
| **โหลดไฟล์เกม 21 MB × 100 เครื่องบน Wi-Fi** | **เร็วที่สุด** (Edge CDN ในไทย/สิงคโปร์, แบนด์วิดท์ฟรีไม่จำกัด) | ดี (10 TB/เดือน, เครื่องอยู่ที่สิงคโปร์) |
| **ความเสี่ยงเครื่องหยุดเอง (Idle)** | **ไม่มี** (Serverless ตื่นทันทีเมื่อมีคำขอ) | มีนโยบาย Idle Reclamation หากไม่ใช้งาน 7 วัน |
| **ข้อจำกัดสำคัญ** | 10 ms CPU/คำขอ (ส่งออก Excel จำกัด ≤ 250 รอบ/ไฟล์), 100k D1 writes/วัน (~26 ห้อง 100 คน/วัน), Backup ต้องรัน `wrangler d1 export` จากภายนอก | ต้องดูแล Linux OS/firewall/systemd เอง |
| **โดเมนฟรีสำหรับ Google OAuth Staging** | `*.pages.dev` (HTTPS อัตโนมัติ, ใช้ Google OAuth โหมด Testing ≤ 100 คนได้ทันที) | `*.duckdns.org` (HTTPS ผ่าน Caddy) |

---

## 4. ขั้นตอน Deploy ระบบทดลอง Staging บน Cloudflare Free (฿0 — ไม่เปิด Billing)

> ทำทั้งหมดจากสาขา `codex/backend-login-readiness` ด้วยข้อมูลจำลองก่อน ห้ามนำ `wrangler.toml` จริงหรือ secret ขึ้น Git

```bash
# 1) ติดตั้ง Wrangler เฉพาะการใช้งานชั่วคราว (ไม่ต้องเพิ่มลง package.json) และล็อกอิน Cloudflare (Free Account)
npx wrangler login

# 2) สร้างฐานข้อมูล D1 (Free Plan — ไม่ต้องเปิด Billing)
npx wrangler d1 create cardiosim-staging-db

# 3) คัดลอก wrangler.toml.example เป็น wrangler.toml (ถูก gitignore ไว้แล้ว) และใส่ database_id ที่ได้
cp wrangler.toml.example wrangler.toml

# 4) รัน Schema ขึ้น D1
npx wrangler d1 execute cardiosim-staging-db --remote --file=cloudflare/schema.sql

# 5) บิลด์ Frontend และเตรียมโฟลเดอร์ Pages (ไม่กระทบ dist/ เดิมของ Oracle)
npm run cf:prepare

# 6) สร้างโปรเจกต์ Cloudflare Pages และ Deploy ครั้งแรก (ยังปิด CARDIOSIM_ENABLE_REAL_ACCOUNTS=0)
npx wrangler pages project create cardiosim-heart-hero-staging --production-branch=codex/backend-login-readiness
npx wrangler pages deploy tmp/cf-pages-dist --project-name=cardiosim-heart-hero-staging
```

### ตั้งค่า Secrets & Google OAuth (ฝั่ง Cloudflare Dashboard หรือ CLI — ห้ามใส่ใน Git)
1. ใน Google Cloud Console สร้าง OAuth 2.0 Web Client (โหมด Testing, เพิ่มบัญชีทดสอบ ≤ 100 บัญชี) และตั้ง Redirect URI ให้ตรงตัวอักษร:
   `https://cardiosim-heart-hero-staging.pages.dev/api/cardiosim/v1/auth/google/callback`
2. ตรวจความถูกต้องด้วย Offline Preflight:
   ```sh
   node scripts/check-google-registration.mjs \
     --origin https://cardiosim-heart-hero-staging.pages.dev \
     --registered-callback https://cardiosim-heart-hero-staging.pages.dev/api/cardiosim/v1/auth/google/callback \
     --kku-domains kkumail.com \
     --audience external
   ```
3. ใส่ Secrets บน Cloudflare Pages (สร้างค่าสุ่ม 64-hex ด้วย `openssl rand -hex 32` แยกกันสำหรับ `AUDIT_KEY` และ `COOKIE_SECRET`):
   ```bash
   npx wrangler pages secret put CARDIOSIM_GOOGLE_CLIENT_ID --project-name=cardiosim-heart-hero-staging
   npx wrangler pages secret put CARDIOSIM_GOOGLE_CLIENT_SECRET --project-name=cardiosim-heart-hero-staging
   npx wrangler pages secret put CARDIOSIM_AUDIT_KEY --project-name=cardiosim-heart-hero-staging
   npx wrangler pages secret put CARDIOSIM_COOKIE_SECRET --project-name=cardiosim-heart-hero-staging
   ```
4. ตั้ง Environment Variables (`CARDIOSIM_ENABLE_REAL_ACCOUNTS=1`, `CARDIOSIM_ORIGIN`, `CARDIOSIM_KKU_DOMAINS=kkumail.com`, `CARDIOSIM_ADMIN_SUBJECTS=<verified-google-sub-with-MFA>`) ใน Cloudflare Pages Settings แล้ว Deploy อีกรอบ
5. ตรวจระบบ Staging จริงด้วยสคริปต์ตรวจอัตโนมัติ:
   ```sh
   npm run backend:verify-staging -- --origin https://cardiosim-heart-hero-staging.pages.dev
   ```

### การสำรองข้อมูล D1 และจัดการสิทธิ์ Admin บน Cloudflare Free
- **สำรอง D1 (ฟรี ฿0 — รันจากเครื่องผู้ดูแลหรือ GitHub Actions Schedule ที่เก็บไฟล์ออกนอก Git):**
  ```sh
  npm run cf:backup:d1 -- --db cardiosim-staging-db --dest-dir ./private-backups --keep 30
  ```
  สคริปต์จะ export SQL จาก D1, ทดลอง replay เข้า SQLite ใหม่เพื่อตรวจ `PRAGMA integrity_check` + `foreign_key_check`, ออกไฟล์ `.sha256` และตัดไฟล์เก่าอัตโนมัติ
- **ถอน/คืนสิทธิ์ Admin บน D1 (มีผลทันทีไม่ต้อง Deploy ใหม่):**
  - ถอนสิทธิ์ผ่าน API: `POST /api/cardiosim/v1/admin/revoke`
  - ถอน/คืนสิทธิ์ผ่าน D1 CLI:
    ```bash
    npx wrangler d1 execute cardiosim-staging-db --remote --command "INSERT OR IGNORE INTO revoked_admins(subject, revoked_at) VALUES ('<SUB>', datetime('now')); UPDATE sessions SET role='player' WHERE user_id='google:<SUB>';"
    npx wrangler d1 execute cardiosim-staging-db --remote --command "DELETE FROM revoked_admins WHERE subject='<SUB>';"
    ```

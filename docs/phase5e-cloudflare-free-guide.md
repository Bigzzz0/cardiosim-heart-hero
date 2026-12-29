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

## 2. ผลทดสอบจำลอง 10 → 50 → 100 ผู้เล่นพร้อมกัน และประมาณการโควตา Cloudflare Free Plan

การเปลี่ยนแปลงเกียรติบัตรบัญชี 29 ธันวาคม 2026: schema ใหม่มีตาราง `certificates` และ migration เพิ่มอย่างเดียว `cloudflare/migrations/0005_account_certificates.sql` สำหรับฐานเดิม ต้องจัด migration ใน release ที่ได้รับอนุมัติแยกต่างหาก งานแก้ไขนี้ไม่ได้ apply remote migration หรือ deploy การอ่าน progress เพิ่มหนึ่ง indexed query ต่อหน้าสูงสุด 50 รอบ (51 parameters รวม owner ต่ำกว่าเพดาน 100 ที่โครงการใช้); การออกใบใหม่อ่านเฉพาะรอบและเหตุการณ์ของเจ้าของ ตรวจด้วย `reconcileCaseScore` เดิม แล้ว INSERT แบบมี guard ต่อ payload/revision/จำนวนเหตุการณ์ การออกซ้ำอ่าน receipt เดิม ไม่เขียนทับข้อมูลวิจัยหรือต้นฉบับ ตัวเลขโหลดเดิมด้านล่างยังไม่ได้วัดซ้ำรวมเส้นทางเกียรติบัตร

ผลแก้ independent review เพิ่ม migration `0006_earned_case_passes.sql` สำหรับ proof ของ attempt ที่ผ่านก่อนออกใบด้วย ต้องมีทั้ง 0005/0006 ก่อนใช้ API รุ่นนี้ ไม่ backfill สิทธิ์จาก summary เก่าที่ไม่มี attempt provenance การอ่าน progress เก็บ/ตรวจ proof เป็นกลุ่มตามหน้าสูงสุด 50 รอบ ใช้ `json_each(?)` สำหรับรายการรอบ/INSERT proposals แทน query ต่อรอบ; แต่ละ statement เพิ่มใหม่นี้ใช้ไม่เกิน 5 bind parameters การเขียน progress เก็บ proof ของฉบับก่อนหน้าและฉบับใหม่ภายใต้ guard จาก payload/revision/event-count และตรวจบัญชีอีกครั้งก่อนเปลี่ยน snapshot จึงไม่ทำให้คะแนนล่าสุดกลายเป็น best score ยังไม่ได้วัด quota/CPU ของเส้นทางใหม่นี้บน deployed edge ตัวทดสอบ Miniflare โหลด schema ด้วย splitter ที่รักษา trigger body และทดสอบว่า research deletion guard ยังบังคับใช้จริง

> [!WARNING]
> **ข้อจำกัดของการวัดในเครื่อง (Local Estimate vs Live Cloudflare):**
> ตัวเลขด้านล่างได้จากการจำลองบนเครื่องพัฒนาด้วย **Local D1/SQLite Adapter (`npm run test:cf:load`)** และยืนยันพฤติกรรม D1 จริงด้วย **Wrangler + Miniflare (`npm run test:cf:miniflare`)** — **ยังไม่ใช่ผลวัดบนโครงสร้างพื้นฐาน Cloudflare Edge จริง** ค่าเวลาตอบสนองเครือข่ายจริง, CPU บนเครื่อง Cloudflare Edge จริง (เพดาน 10 ms) และยอด `rows_read`/`rows_written` จริงต้องตรวจสอบซ้ำจาก **Cloudflare Dashboard Analytics** หลัง Deploy ระบบทดลอง Staging ก่อนเปิดรับผู้เรียนจริง

รันด้วย `npm run test:cf:load` (`scripts/test-cloudflare-load-100.mjs`) โดยผู้เล่น 100 คนอยู่หลัง **Campus Wi-Fi IP เดียวกัน (`CF-Connecting-IP: 203.0.113.100`)**, **จำลองเน็ตหลุดและต่อกลับพร้อมกันทั้ง 100 เครื่อง (Simultaneous Reconnect Storm)** และ Admin ส่งออก SPSS ระหว่างโหลด:

### ตารางประมาณการการใช้งานในเครื่องเทียบโควตา Cloudflare Free Plan (฿0/เดือน)

| โควตา Cloudflare Free Plan | ขีดจำกัดฟรี | ประมาณการในเครื่อง: 10 คน | ประมาณการในเครื่อง: 50 คน | ประมาณการในเครื่อง: 100 คน | % โควตา (100 คน) | ผลประเมินเบื้องต้น |
|---|---:|---:|---:|---:|---:|---|
| **Pages Static Requests & Bandwidth** (`dist` 20.97 MB) | **Unlimited** | 0 Worker Reqs | 0 Worker Reqs | **0 Worker Reqs** | **0%** | ✅ เหลือเฟือ (โหลดภาพ/เสียงฟรีผ่าน Edge CDN) |
| **Workers API Requests / วัน** | **100,000** | 118 | 559 | **1,109** | **1.11%** | ✅ รองรับได้ ~90 ห้องเรียน/วัน |
| **Workers JS CPU Time / คำขอ** | **10 ms** | เฉลี่ย 1.19 ms | เฉลี่ย 0.76 ms | **เฉลี่ย 0.77 ms** | ต่ำกว่า 10 ms (ในเครื่อง) | ⚠️ ต้องวัดซ้ำบน Cloudflare จริง (ดูผล Excel ด้านล่าง) |
| **D1 Rows Read / วัน** | **5,000,000** | 3,068 | 16,639 | **38,859** | **0.78%** | ✅ รองรับได้ ~128 ห้องเรียน/วัน |
| **D1 Rows Written / วัน** | **100,000** | 393 | 1,876 | **3,726** | **3.73%** | ✅ รองรับได้ **~26 ห้องเรียน/วัน** |
| **D1 Storage ต่อฐานข้อมูล (Free Limit)** | **500 MB / ฐานข้อมูล** *(รวมสูงสุด 5 GB / บัญชี)* | 3.10 MB *(รวม WAL)* | 4.21 MB *(รวม WAL)* | **4.57 MB** *(รวม WAL; ~0.5 MB หลัง checkpoint)* | **0.91% ของ 500 MB** *(0.09% ของ 5 GB)* | ✅ เหลือเฟือ |
| **Simultaneous Reconnect Storm (100 เครื่องซิงก์ซ้ำพร้อมกัน)** | 0 Error / 0 ซ้ำ | 23.4 ms | 70.6 ms | **187.5 ms** | Error 0% / 429 = 0 | ✅ ผ่าน 100% |
| **D1 Parameter Limit (100 SQL params/query)** | ≤ 100 params | ผ่าน (ใช้ `json_each(?)` แค่ 2 params) | ผ่าน | **ผ่าน 99/100/101/200 events บน Miniflare จริง** | — | ✅ ยืนยันผ่าน `npm run test:cf:miniflare` |

### ผลการวัด JS CPU ในเครื่องสำหรับส่งออก SPSS Excel (`.xlsx`) เทียบเพดาน 10 ms ของ Workers Free Plan

| จำนวนแถว (77 ตัวแปร SPSS) | เดิม: ZIP Deflate (`level: 3`) | ใหม่สำหรับ Workers: ZIP Store (`level: 0`) | ผ่านเกณฑ์ 10 ms (ผลวัดในเครื่อง)? |
|---:|---:|---:|---|
| **50 รอบ** | 9.58 ms (17 KB) | **1.66 ms** (123 KB) | ✅ ผ่าน |
| **100 รอบ (1 ห้องเต็ม)** | 10.36 ms (29 KB) ❌ เกิน 10 ms | **2.87 ms** (216 KB) | ✅ ผ่าน |
| **250 รอบ** | 18.35 ms (67 KB) ❌ เกิน 10 ms | **7.36 ms** (506 KB) | ✅ ผ่าน (เพดานเริ่มต้นบน CF Free) |
| **500 รอบ** | 25.97 ms (131 KB) ❌ เกิน 10 ms | 11.30 ms (990 KB) ⚠️ เกิน 10 ms | ⚠️ แบ่งกรองตามช่วงวันที่ (≤ 250 รอบ/ไฟล์) |

### การป้องกันข้อมูลขยะสะสมใน D1 (Expired Sessions, OAuth Flows & Rate Limits)
- `cloudflare/d1-store.mjs` มี `pruneExpiredAuthState(nowMs)` ที่ลบแถวหมดอายุออกจาก `sessions`, `oauth_flows` และ `rate_limits` โดยใช้ดัชนี (`sessions_expiry_idx`, `oauth_flows_expiry_idx`, `rate_limits_window_idx`) และไม่แตะเซสชันที่ยังใช้งานอยู่
- ถูกเรียกอัตโนมัติแบบ throttled ผ่าน `ctx.waitUntil(...)` สูงสุด 1 ครั้งทุก 10 นาทีต่อ Isolate (ไม่เพิ่มภาระเขียน D1 ระหว่างโหลด 100 คน) และรองรับ Cloudflare Free Cron Trigger (`scheduled()` ใน `cloudflare/worker.mjs`)

### รายการที่ต้องวัดยืนยันบน Cloudflare จริงก่อนเปิดใช้งานจริง
- [ ] รัน `npm run test:cf:miniflare` เพื่อตรวจ local D1 runtime ก่อน Deploy ทุกครั้ง
- [ ] ตรวจ **Workers CPU Time (p95 / p99)** จาก Cloudflare Dashboard หลังทดลองส่งออก SPSS 100 และ 250 แถวบน Staging จริง (ยืนยันไม่เกิด Error `1102`)
- [ ] ตรวจ **D1 Rows Read / Rows Written / Database Size (เทียบเพดาน 500 MB/ฐานข้อมูล)** จาก Cloudflare D1 Analytics หลังซ้อมห้องทดสอบจริง
- [ ] ทดลองมือถือ iPhone/iPad Safari และ Wi-Fi ห้องเรียนจริง รวมถึงการซ้อม `npm run cf:backup:d1` และกู้คืนจริง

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

# CardioSim Heart Hero — คู่มือความปลอดภัย การตั้งค่า MFA และแผนรับมือเหตุผิดปกติ (Phase 5A)

เอกสารนี้สรุปมาตรการป้องกันที่ติดตั้งในโค้ดของระบบบัญชี (`server/backend-auth.mjs`, `server/backend-api.mjs`, `server/backend-serve.mjs`) และขั้นตอนที่ผู้ดูแลโฮสต์/ผู้วิจัยต้องดำเนินการก่อนเปิดใช้งานจริงในห้องเรียน

---

## 1. ขอบเขตสิทธิ์และโมเดลการป้องกันในโค้ด

| บทบาท | สิทธิ์การเข้าถึง | อายุเซสชัน (Monotonic Clock) | กลไกจำกัดความถี่ (Rate Limit) |
|---|---|---|---|
| **Guest** | เล่นและบันทึกเฉพาะในเบราว์เซอร์ ไม่ส่งข้อมูลขึ้น API | ไม่มีเซสชันเซิร์ฟเวอร์ | ไม่กระทบ API |
| **Player** (KKU Mail / Gmail) | อ่าน/เขียนเฉพาะรอบและเหตุการณ์ของบัญชีตนเองผ่าน `X-Cardiosim-Owner` + Signed HttpOnly Cookie | 8 ชั่วโมง (`28,800` วินาที) | **แยกตามบัญชี (`user.id`) ไม่ใช่ IP** · 120 คำขอ/นาที/บัญชี และ 6,000 คำขอ/นาทีรวมทั้ง process (`429` + `Retry-After`) |
| **Admin** (เฉพาะ Google `sub` ใน `CARDIOSIM_ADMIN_SUBJECTS`) | อ่านรายงานรวม, รายบุคคล, และดาวน์โหลด Excel/SPSS (POST เท่านั้น) | 1 ชั่วโมง (`3,600` วินาที) | 60 คำขอ/นาที/แอดมิน และ 240 คำขอ/นาทีรวมทั้ง process (`429` + `Retry-After`) |
| **Login Start** (`/auth/google`) | เริ่ม OAuth/OIDC + PKCE (S256) + Nonce + State | Flow หมดอายุใน 10 นาที (`600` วินาที) | **รองรับ 100 คนบน Wi-Fi เดียวกัน**: จำกัด 20 ครั้ง/นาทีต่อเบราว์เซอร์ที่มีคุกกี้, 300 ครั้ง/นาทีต่อ IP (เชื่อมใน `backend-serve.mjs` ผ่าน `CARDIOSIM_TRUSTED_IP_HEADER` ค่าเริ่มต้น `x-forwarded-for` ใช้ hop ขวาสุดที่ proxy เขียน), และ 400 ครั้ง/นาทีรวมทั้ง process (+ เพดาน 512 pending flows) |

> [!IMPORTANT]
> **ข้อควรระวังสำหรับ Reverse Proxy (Nginx / Caddy / Cloudflare)**
> ห้ามตั้ง IP rate limit แบบแคบ (เช่น 5–20 req/min ต่อ IP) ที่ชั้น Reverse Proxy สำหรับเส้นทาง `/api/cardiosim/v1/*` เพราะนักศึกษา 100 คนในห้องเรียนมหาวิทยาลัยอาจออกอินเทอร์เน็ตผ่าน Wi-Fi NAT IP เดียวกัน ให้ใช้เพดานต่อ IP อย่างน้อย **300 req/min สำหรับการล็อกอิน** และปล่อยให้เซิร์ฟเวอร์ Node บังคับเพดานรายบัญชี (`user.id`) สำหรับ `/progress` และ `/events`

---

## 2. การบังคับใช้ MFA (2-Step Verification) สำหรับบัญชีแอดมิน

ระบบไม่ได้เก็บรหัสผ่านใน SQLite แต่พึ่งพา Google OAuth/OIDC ดังนั้นการบังคับ MFA ต้องทำที่ระดับบัญชี Google ก่อนเพิ่ม `sub` เข้า `CARDIOSIM_ADMIN_SUBJECTS`:

1. **บัญชีผู้ดูแล KKU Google Workspace (แนะนำที่สุด):**
   - ประสานงานผู้ดูแล Google Workspace ของมหาวิทยาลัย/คณะ ให้เปิดบังคับ **2-Step Verification (2SV / MFA)** สำหรับ OU หรือกลุ่มบัญชีอาจารย์/ผู้วิจัยที่ได้รับสิทธิ์ Admin
   - บังคับใช้วิธีที่ทนฟิชชิงได้สูงกว่า SMS (เช่น Authenticator App, Google Prompt, หรือ Security Key / Passkey)
2. **บัญชี Gmail ส่วนตัว (กรณีจำเป็นต้องใช้เป็นผู้ดูแล):**
   - ผู้รับผิดชอบโครงการต้องตรวจสอบยืนยันว่าเปิด **Google 2-Step Verification** และปิด App Passwords ที่ไม่จำเป็นแล้วก่อนลงทะเบียน `sub` ใน `CARDIOSIM_ADMIN_SUBJECTS`
   - จำกัดจำนวนบัญชีแอดมินให้น้อยที่สุดตามหลัก Least Privilege (แนะนำไม่เกิน 2–3 บัญชี)
3. **บัญชีเจ้าของ Google Cloud OAuth Project:**
   - บังคับเปิด 2SV/MFA สำหรับทุกบัญชีที่มีสิทธิ์แก้ไข OAuth Client (`CARDIOSIM_GOOGLE_CLIENT_ID` / `CLIENT_SECRET`) และจำกัดสิทธิ์เฉพาะผู้ดูแลระบบตัวจริง

---

## 3. ขั้นตอนการถอนสิทธิ์และยกเลิกเซสชันฉุกเฉิน

### กรณีถอนสิทธิ์แอดมินปกติหรือกรณีฉุกเฉิน (บัญชีถูกสงสัยว่าถูกยึด)
ระบบมี **ช่องทางถอนสิทธิ์แบบคงอยู่ถาวรใน SQLite (`revoked_admins`)** ที่ทำงานทันทีแม้ยังไม่รีสตาร์ตและคงอยู่หลังรีสตาร์ต:
1. **ผ่าน API (สำหรับหัวหน้าผู้ดูแลที่ล็อกอินอยู่):** ส่ง `POST /api/cardiosim/v1/admin/revoke` พร้อม `{ "subject": "<google-sub>" }` (ตรวจ same-origin, owner, สิทธิ์ admin และเขียน audit log `report: "admin_revoke"` แบบ fail-closed)
2. **ผ่าน CLI บนเครื่องเซิร์ฟเวอร์ (ไม่ต้องเปิดเบราว์เซอร์และไม่ต้องรีสตาร์ต Node):**
   ```sh
   node /opt/cardiosim/scripts/manage-admins.mjs revoke --db /var/lib/cardiosim/cardiosim.sqlite --scope live --subject <google-sub>
   node /opt/cardiosim/scripts/manage-admins.mjs list   --db /var/lib/cardiosim/cardiosim.sqlite --scope live
   node /opt/cardiosim/scripts/manage-admins.mjs restore --db /var/lib/cardiosim/cardiosim.sqlite --scope live --subject <google-sub>
   ```
   เนื่องจาก `server/backend-auth.mjs` ตรวจ `store.isAdminRevoked(sub)` ทุกคำขอและทุกครั้งที่ล็อกอิน สิทธิ์ Admin จะถูกถอดเป็น `player` ทันทีในคำขอถัดไปและยังคงถูกถอนแม้หลังรีสตาร์ตบริการ
3. ลบ Google `sub` ของบัญชีดังกล่าวออกจาก `CARDIOSIM_ADMIN_SUBJECTS` ใน secret/config manager ของโฮสต์เมื่อสะดวก เพื่อความสะอาดของค่าตั้งต้น
4. หากต้องการตัดทุกเซสชันทั้งระบบทันที ให้รีสตาร์ตบริการ Node (`systemctl restart cardiosim`) ซึ่งจะล้างเซสชันในหน่วยความจำทั้งหมดโดยไม่สูญเสียข้อมูลใน SQLite
5. ตรวจสอบ audit log ย้อนหลังด้วยแฮช `actor` เพื่อดูว่ารายงานหรือไฟล์ส่งออกใดถูกดึงไปก่อนถอนสิทธิ์
6. หากสงสัยว่า `CARDIOSIM_GOOGLE_CLIENT_SECRET` หรือ `CARDIOSIM_AUDIT_KEY` รั่วไหล ให้สร้างค่าใหม่ (rotate) ใน Google Cloud Console / secret manager แล้วรีสตาร์ตบริการทันที

---

## 4. การจัดเก็บ Audit Log และเกณฑ์แจ้งเตือนเหตุผิดปกติ

`server/backend-serve.mjs` เขียน audit log ของการเข้าถึงรายงานผู้ดูแลทั้งหมดเป็น JSON ทีละบรรทัดออกทาง `stderr` (fd 2) ในรูปแบบ:

```json
{"event":"cardiosim_admin_report","actor":"<64-char-hmac-sha256>","report":"players|player|players_xlsx|player_xlsx|research_xlsx","status":200,"at":"2026-12-24T14:00:00.000Z"}
```

- **Fail-Closed:** หากปลายทางบันทึก audit ขัดข้องหรือตอบสนองช้ากว่ากำหนด (`1,500 ms`) ระบบจะตอบกลับ `503 audit_unavailable` และ **ไม่ส่งข้อมูลรายงานหรือไฟล์ Excel ออกไปเด็ดขาด**
- **ห้ามมีข้อมูลลับ/PII ใน Log:** ไม่มี `email`, `sub` ดิบ, `cookie`, `id_token`, OAuth `code`, `clientSecret`, ตัวกรองคำค้น หรือคำตอบผู้เรียน และต้องตั้งค่า Reverse Proxy **ไม่ให้บันทึก query string ของ `/api/cardiosim/v1/auth/google/callback` หรือ request body**

### การตั้งค่าปลายทาง Log บนโฮสต์ Linux
- ส่ง `stderr` ของ systemd service ไปยังไฟล์ append-only นอกเว็บรูตที่จำกัดสิทธิ์ `0600` หรือส่งเข้า `systemd-journald` ที่มี persistent storage และ rotation ตามนโยบายเก็บรักษาของโครงการ
- ทดสอบ fail-closed บนโฮสต์จริงก่อนเปิดใช้ (จำลองปลายทางเขียนไม่ได้/ดิสก์เต็ม แล้วตรวจว่า Admin ได้ `503` และไม่ได้ไฟล์)

### เกณฑ์แจ้งเตือน (Alerting Thresholds) ที่ควรตั้งบนโฮสต์
| เหตุการณ์ | เงื่อนไขแจ้งเตือน | ความหมายและการตอบสนอง |
|---|---|---|
| **Audit ล้มเหลว** | พบ `503 audit_unavailable` ≥ 1 ครั้ง | ตรวจพื้นที่ดิสก์/สิทธิ์ไฟล์ log ทันที |
| **ความพยายามเข้าหน้า Admin โดยไม่มีสิทธิ์** | พบ `cardiosim_admin_report` ที่ `status` เป็น `401` หรือ `403` ≥ 10 ครั้งใน 5 นาที | ตรวจว่ามีการสแกนหรือบัญชีผู้เรียนพยายามเรียก API แอดมิน |
| **การส่งออกข้อมูลจำนวนมาก/นอกเวลา** | พบ `report` เป็น `*_xlsx` ≥ 10 ครั้งใน 10 นาที หรือเกิดขึ้นนอกช่วงเวลาเรียน/วิจัย | ยืนยันกับเจ้าของบัญชีแอดมิน หากผิดปกติให้ถอนสิทธิ์และรีสตาร์ตบริการ |
| **Rate Limit พุ่งสูง** | พบ HTTP `429` ต่อเนื่อง ≥ 20 ครั้งใน 1 นาที | ตรวจว่าเป็นลูปจากเบราว์เซอร์หนึ่งเครื่องหรือมีการยิงโหลดผิดปกติ |
| **ดิสก์ใกล้เต็ม** | พื้นที่ว่างของพาร์ติชันเก็บ SQLite/Log < 20% | ล้างสำรองเก่าตามนโยบายหรือขยายดิสก์ก่อน SQLite เขียนไม่ได้ |

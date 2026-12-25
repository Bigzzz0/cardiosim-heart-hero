# CardioSim Heart Hero — คู่มือ Deploy ระบบทดลอง Staging ฟรี 0 บาท/เดือน (Phase 5D: Oracle Cloud Always Free)

> [!IMPORTANT]
> **ขอบเขตเอกสารนี้:** ใช้สำหรับ **Staging ระบบทดลองจากสาขา `codex/backend-login-readiness`** ด้วยข้อมูลจำลองและบัญชีทดสอบเท่านั้น · **ห้าม Merge เข้า `main`** และ **ห้ามเปิดรับข้อมูลนักศึกษาจริง** จนกว่าจะผ่านการทดสอบบนโฮสต์จริง มือถือจริง และได้รับอนุมัติโครงการ

---

## 1. ตรวจสอบเงื่อนไข 0 บาท/เดือน (แจ้งก่อนดำเนินการ)

| รายการ | โควตา Oracle Cloud Always Free | ค่าใช้จ่าย | สิ่งที่ต้องระวังเพื่อไม่ให้เกิดค่าใช้จ่าย |
|---|---|---:|---|
| **Compute VM (แนะนำหลัก)** | `VM.Standard.A1.Flex` (Ampere ARM64) สูงสุด 4 OCPUs + 24 GB RAM | **฿0** | แนะนำเลือก **2 OCPUs / 12 GB RAM** (หรือ 1 OCPU / 6 GB RAM) และติ๊กเฉพาะ Shape ที่มีป้าย **Always Free-eligible** |
| **Compute VM (สำรอง)** | `VM.Standard.E2.1.Micro` (AMD x86_64, 1 GB RAM) สูงสุด 2 เครื่อง | **฿0** | ใช้กรณี Region ที่เลือกขึ้น `Out of host capacity` สำหรับ ARM (1 GB RAM รองรับ 100 คนได้จากผลวัด ~200 MB) |
| **Boot Volume (SSD)** | รวมทั้งหมดสูงสุด **200 GB** (ค่าเริ่มต้น 47–50 GB/เครื่อง) | **฿0** | คงขนาด Boot Volume ไว้ที่ **50 GB** (เหลือพื้นที่สำรอง 150 GB ในโควตาฟรี) |
| **Outbound Bandwidth** | **10 TB / เดือน** | **฿0** | 100 คน × 21 MB = ~2.1 GB/ห้อง (รองรับได้มากกว่า 4,000 ห้อง/เดือน) |
| **โดเมนฟรีสำหรับ Staging** | **DuckDNS** (`<ชื่อโปรเจกต์>.duckdns.org`) | **฿0** | ใช้คู่กับ Google OAuth โหมด **Testing** (เพิ่มบัญชีทดสอบได้สูงสุด 100 บัญชี) · หากจะเปิดสาธารณะเต็มรูปแบบภายหลัง แนะนำขอโดเมนย่อยฟรีจากมหาวิทยาลัย (`*.kku.ac.th`) แทนการซื้อโดเมน |
| **HTTPS Certificate** | **Caddy + Let's Encrypt** อัตโนมัติ | **฿0** | ต้องเปิดพอร์ต 80 และ 443 เพื่อออกใบรับรองอัตโนมัติ |

> [!WARNING]
> **ข้อควรทราบก่อนสมัคร Oracle Cloud (ไม่มีค่าใช้จ่ายแอบแฝงหากทำตามนี้):**
> 1. **การยืนยันบัตร:** Oracle Cloud ต้องใช้บัตรเครดิต/เดบิตเพื่อยืนยันตัวตนตอนสมัคร (มีการกันวงเงินชั่วคราวเล็กน้อยแล้วคืนอัตโนมัติ) — **ห้ามกดปุ่ม "Upgrade to Paid / Pay As You Go"** เด็ดขาด ให้คงสถานะเป็น **Free Tier** เท่านั้น
> 2. **นโยบาย Idle Compute Reclamation:** บัญชี Free Tier ที่ไม่ได้อัปเกรด หาก VM มีการใช้งาน CPU/RAM/Network ใกล้ 0% ติดต่อกัน 7 วัน Oracle อาจหยุดเครื่อง (Stop) อัตโนมัติ (ข้อมูลบน Boot Volume ยังอยู่ แต่ต้องเข้าไปกด Start หรือสร้างใหม่) — จึงต้องตั้ง Automatic Backup และอย่าทิ้งฐานข้อมูลจริงไว้โดยไม่มีสำเนาแยก

---

## 2. ขั้นที่ 1 — สร้าง VM บน Oracle Cloud Always Free (Ubuntu 24.04 LTS)

1. เลือก Home Region ที่ใกล้ประเทศไทยที่สุด เช่น **Singapore (`ap-singapore-1`)**
2. ไปที่ **Compute → Instances → Create Instance**:
   - **Image:** `Canonical Ubuntu 24.04` (หรือ `24.04 Minimal`)
   - **Shape:** เลือก **Ampere `VM.Standard.A1.Flex`** (`Always Free-eligible`) → กำหนด `2 OCPUs`, `12 GB RAM` *(ถ้า Region แจ้ง Out of capacity ให้เลือก `VM.Standard.E2.1.Micro` 1 GB RAM แทน)*
   - **Networking:** เลือก **Assign a public IPv4 address**
   - **SSH Keys:** ดาวน์โหลด Private Key (`.key`) เก็บไว้เฉพาะเครื่องส่วนตัว ห้ามนำลง Git
   - **Boot Volume:** คงค่าเริ่มต้น `50 GB` (`Always Free-eligible`)
3. **เปิดพอร์ตไฟร์วอลล์ฝั่ง Oracle Cloud (VCN Security List):**
   - เข้าที่ **Subnet → Default Security List → Add Ingress Rules** เพิ่มเฉพาะ 2 กฎ:
     - Source CIDR `0.0.0.0/0` · Protocol `TCP` · Destination Port `80` (สำหรับ Let's Encrypt + Redirect HTTP→HTTPS)
     - Source CIDR `0.0.0.0/0` · Protocol `TCP` · Destination Port `443` (HTTPS)
   - **ห้ามเปิดพอร์ต `4180`** (Node.js ฟังเฉพาะ `127.0.0.1:4180`)

---

## 3. ขั้นที่ 2 — จดโดเมนฟรี DuckDNS (รองรับ HTTPS + Google OAuth Staging)

1. เข้า [https://www.duckdns.org](https://www.duckdns.org) ล็อกอินด้วยบัญชีทดสอบ/Google
2. สร้างชื่อโดเมนย่อย เช่น `cardiosim-staging` → จะได้ `cardiosim-staging.duckdns.org`
3. ใส่ **Public IPv4** ของ Oracle VM ในช่อง `current ip` แล้วกด `update ip`
4. ทดสอบจากเครื่องเราว่า DNS ชี้ตรงแล้ว:
   ```sh
   nslookup cardiosim-staging.duckdns.org
   ```

> [!NOTE]
> **ข้อแตกต่างระหว่าง Staging (DuckDNS) กับใช้งานจริง:**
> - บน DuckDNS สามารถตั้ง Google OAuth Consent Screen เป็นโหมด **Testing** แล้วเพิ่มอีเมล KKU/Gmail สำหรับซ้อมได้สูงสุด **100 บัญชี** โดยไม่ต้องจ่ายค่าโดเมน
> - เมื่อถึงระยะเก็บข้อมูลวิจัยจริง (Phase 7) แนะนำให้ขอโดเมนย่อยของมหาวิทยาลัย (เช่น `cardiosim.nu.kku.ac.th` ฿0) เพื่อให้ Google Workspace อนุมัติโหมด Internal/Production ได้เต็มรูปแบบ

---

## 4. ขั้นที่ 3 — ติดตั้ง Node.js 24, Caddy และเปิดพอร์ต 80/443 ใน Ubuntu

SSH เข้าเครื่อง Oracle VM (`ssh -i <key> ubuntu@<PUBLIC_IP>`) แล้วรันทีละขั้น:

```bash
# 1) อัปเดตระบบและเครื่องมือพื้นฐาน
sudo apt-get update && sudo apt-get install -y ca-certificates curl gnupg unzip iptables-persistent

# 2) ติดตั้ง Node.js 24.x (NodeSource)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v   # ต้องได้ v24.x.x

# 3) ติดตั้ง Caddy (HTTPS อัตโนมัติ)
sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update && sudo apt-get install -y caddy
caddy version

# 4) สำคัญมากสำหรับ Ubuntu บน Oracle Cloud: เปิดพอร์ต 80/443 ใน iptables ของ OS
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

---

## 5. ขั้นที่ 4 — สร้างและอัปโหลด Staging Package จากสาขา `codex/backend-login-readiness`

### บนเครื่องพัฒนา (Windows/Mac/Linux)
```sh
git checkout codex/backend-login-readiness
npm ci
npm run build
node scripts/package-backend-staging.mjs
```
จะได้ไฟล์ `tmp/cardiosim-backend-staging-<hash>.zip` และ `.sha256` (ไม่มีฐานข้อมูล ไม่มี secret)

### อัปโหลดขึ้น Oracle VM และติดตั้ง
```bash
# จากเครื่องพัฒนา:
scp -i <key> tmp/cardiosim-backend-staging-*.zip tmp/cardiosim-backend-staging-*.sha256 ubuntu@<PUBLIC_IP>:/tmp/

# บน Oracle VM:
cd /tmp
sha256sum -c cardiosim-backend-staging-*.sha256
sudo mkdir -p /opt/cardiosim
sudo unzip -q cardiosim-backend-staging-*.zip -d /opt/cardiosim
cd /opt/cardiosim

# ตรวจไฟล์ทั้งหมดเทียบ manifest ก่อนติดตั้ง dependency
node scripts/verify-backend-staging.mjs

# ติดตั้งเฉพาะ production dependencies (fflate, jose) ตาม lockfile
sudo npm ci --omit=dev --ignore-scripts --no-audit --no-fund

# รันสคริปต์เตรียมผู้ใช้ cardiosim, โฟลเดอร์ 0700/0600, systemd และ backup timer
sudo bash scripts/setup-staging-linux.sh
```

---

## 6. ขั้นที่ 5 — รันการทดสอบสิทธิ์ไฟล์บน Linux จริง (5 เคสที่ข้ามบน Windows)

ก่อนใส่ค่า OAuth จริง ให้ซ้อมเปิดและกู้ฐานข้อมูลด้วยข้อมูลสมมติในฐานะผู้ใช้ `cardiosim`:

```bash
sudo -u cardiosim node /opt/cardiosim/scripts/test-backend-startup.mjs
sudo -u cardiosim node /opt/cardiosim/scripts/test-backend-restore.mjs
```

หากต้องการรันชุด `npm run test:backend` เต็ม 75/75 (รวม 5 เคสสิทธิ์ไฟล์ POSIX `server/backend-files.test.mjs`) สามารถ clone สาขา `codex/backend-login-readiness` ลงโฟลเดอร์ชั่วคราว (เช่น `/tmp/cardiosim-verify`) แล้วรัน `npm ci && npm run test:backend && npm run test:backend:load` แล้วลบทิ้งหลังตรวจเสร็จ

---

## 7. ขั้นที่ 6 — ตั้งค่า Google OAuth จริง, Admin MFA และไฟล์ `/etc/cardiosim/staging.env`

1. เข้า [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → OAuth consent screen**:
   - เลือก **External** (เพื่อให้รองรับทั้ง `@kkumail.com` และ `@gmail.com`)
   - คงสถานะเป็น **Testing** และเพิ่มอีเมลบัญชีทดสอบที่จะใช้ใน **Test users** (ได้สูงสุด 100 อีเมล)
   - เพิ่ม Scopes เฉพาะ `openid` และ `email` (ไม่ขอสิทธิ์เข้าถึง Drive/Mail)
2. ไปที่ **Credentials → Create Credentials → OAuth client ID → Web application**:
   - **Authorized JavaScript origins:** `https://cardiosim-staging.duckdns.org`
   - **Authorized redirect URIs (ต้องตรงตัวอักษรทุกตัว):**
     `https://cardiosim-staging.duckdns.org/api/cardiosim/v1/auth/google/callback`
   - คัดลอก `Client ID` และ `Client Secret`
3. **ตรวจความถูกต้องก่อนเปิดใช้ (Offline Preflight):**
   ```bash
   node /opt/cardiosim/scripts/check-google-registration.mjs \
     --origin https://cardiosim-staging.duckdns.org \
     --registered-callback https://cardiosim-staging.duckdns.org/api/cardiosim/v1/auth/google/callback \
     --kku-domains kkumail.com \
     --audience external
   ```
4. **บังคับ MFA (2-Step Verification)** สำหรับบัญชีที่จะตั้งเป็น Admin (ดูรายละเอียดใน [backend-security-runbook.md](backend-security-runbook.md)) แล้วเตรียมค่า `CARDIOSIM_AUDIT_KEY` แบบสุ่ม 64 ตัวอักษร:
   ```bash
   openssl rand -hex 32
   ```
5. แก้ไข `/etc/cardiosim/staging.env` (`sudo nano /etc/cardiosim/staging.env`):
   ```ini
   CARDIOSIM_ENABLE_REAL_ACCOUNTS=1
   CARDIOSIM_ORIGIN=https://cardiosim-staging.duckdns.org
   CARDIOSIM_DATABASE=/var/lib/cardiosim/cardiosim.sqlite
   CARDIOSIM_GOOGLE_CLIENT_ID=<YOUR_CLIENT_ID>
   CARDIOSIM_GOOGLE_CLIENT_SECRET=<YOUR_CLIENT_SECRET>
   CARDIOSIM_KKU_DOMAINS=kkumail.com
   CARDIOSIM_ADMIN_SUBJECTS=<GOOGLE_SUB_ของแอดมินที่เปิด_MFA_แล้ว>
   CARDIOSIM_AUDIT_KEY=<64_HEX_FROM_OPENSSL>
   CARDIOSIM_PORT=4180
   CARDIOSIM_TRUSTED_IP_HEADER=x-forwarded-for
   ```
   *(ถ้ายังไม่ทราบ Google `sub` ของแอดมิน ให้ปล่อย `CARDIOSIM_ADMIN_SUBJECTS=` ว่างไว้ก่อน ล็อกอิน 1 ครั้ง แล้วตรวจ `id` จากตาราง `players` ใน SQLite จะเห็น `google:<sub_id>` จึงนำเฉพาะ `<sub_id>` มาใส่แล้วรีสตาร์ตบริการ)*

---

## 8. ขั้นที่ 7 — เปิดใช้งาน Caddy HTTPS, Node Service และ Automatic Backup

```bash
# 1) คัดลอกและแก้ชื่อโดเมนใน Caddyfile
sudo cp /opt/cardiosim/config/Caddyfile.example /etc/caddy/Caddyfile
sudo sed -i 's/cardiosim-staging.duckdns.org/<YOUR_DOMAIN>/g' /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy

# 2) เปิดบริการ CardioSim และตัวสำรองฐานข้อมูลรายชั่วโมง
sudo systemctl enable --now cardiosim.service cardiosim-backup.timer

# 3) ตรวจสถานะบริการและ timer
sudo systemctl status cardiosim.service --no-pager
sudo systemctl list-timers cardiosim-backup.timer --no-pager
```

---

## 9. ขั้นที่ 8 — ตรวจสอบระบบ Staging จริงและซ้อมก่อนรับผู้เรียน

1. **ตรวจ HTTPS, Security Headers, Cache และ OAuth Redirect อัตโนมัติ (ไม่มี PII):**
   ```bash
   node /opt/cardiosim/scripts/verify-staging-live.mjs --origin https://<YOUR_DOMAIN>
   ```
   ทุกข้อ (`8/8`) ต้องขึ้น `"ok": true`
2. **ตรวจ Automatic Backup ทันที 1 รอบ:**
   ```bash
   sudo systemctl start cardiosim-backup.service
   sudo ls -la /var/backups/cardiosim
   ```
   ต้องเห็นไฟล์ `cardiosim-backup-*.sqlite` (สิทธิ์ `-rw-------`) และ `.sha256`
3. **ตรวจ Audit Log (`0600`) และทดสอบ Fail-Closed:**
   - ล็อกอินเป็น Admin เปิดแดชบอร์ด `https://<YOUR_DOMAIN>/?backend-admin=1` แล้วตรวจ `sudo tail -n 5 /var/log/cardiosim/audit.jsonl` ต้องเห็น JSON ที่มีเฉพาะแฮช `actor` และไม่มีอีเมล/token/คำตอบ
4. **ทดสอบด้วยอุปกรณ์และ Wi-Fi จริง:**
   - ทดลองเข้าสู่ระบบด้วยบัญชีทดสอบ `@kkumail.com`, `@gmail.com`, บัญชีโดเมนอื่น (ต้องถูกปฏิเสธ `blocked`) และบัญชี Admin
   - ทดสอบบน **iPhone/iPad Safari** และ Android Chrome: เล่นคลิป ECG, เสียง, ตัดเน็ตแล้วต่อใหม่เพื่อซิงก์ซ้ำ, สลับเครื่องเล่นต่อ และดาวน์โหลดไฟล์ SPSS เปิดตรวจในโปรแกรม SPSS จริง
   - ทดสอบถอนและคืนสิทธิ์ Admin ผ่าน `sudo -u cardiosim node /opt/cardiosim/scripts/manage-admins.mjs`

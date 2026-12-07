# คู่มือตั้งค่า Google OAuth & Supabase Database สำหรับ CardioSim

เอกสารนี้อธิบายขั้นตอนการเปิดใช้งานระบบล็อกอินด้วย Google, บันทึกความคืบหน้ากลางเกมข้ามเครื่อง, Export ข้อมูลวิจัย SPSS รวมสำหรับผู้วิจัย (`admin`) และระบบ Ping กัน Supabase Free Tier หยุดทำงานอัตโนมัติทุก 5 วัน

---

## 1. สร้างโปรเจกต์ Supabase และรัน SQL Migration

1. สมัคร/เข้าสู่ระบบ [Supabase](https://supabase.com/) แล้วสร้างโปรเจกต์ใหม่ (แนะนำ Region `Southeast Asia (Singapore)` เพื่อให้หน่วงต่ำในไทย)
2. เปิดเมนู **SQL Editor → New Query**
3. คัดลอกเนื้อหาทั้งหมดจากไฟล์ `supabase/migrations/0001_initial_schema.sql` มาวางแล้วกด **Run**
4. ตรวจสอบผลลัพธ์ใน **Table Editor** ว่ามีตารางและ View ครบ:
   - `public.profiles` (ข้อมูลผู้ใช้ + รหัสนักศึกษา/ชื่อไทย/สถาบัน + role)
   - `public.user_learning_state` (ความคืบหน้า Pre-test, ใบความรู้ 6 เรื่อง, stage ปัจจุบัน)
   - `public.case_progress` (เซฟกลางเกม Checkpoint + ผลจบเกม + Post-test + Survey 1 แถวต่อคนต่อเคส)
   - `public.system_health` (แถวเดียวสำหรับ keep-alive ping)
   - `public.v_research_spss_export` (View รวม 42 คอลัมน์พร้อม Export SPSS)

---

## 2. ตั้งค่า Google OAuth

### ฝั่ง Google Cloud Console
1. ไปที่ [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → OAuth consent screen**
   - เลือก **External** (เพื่อเปิดรับทุกบัญชี Google ก่อน หรือเปลี่ยนเป็นจำกัดโดเมนภายหลัง)
   - กรอกชื่อแอป `CardioSim: Heart Hero Simulation` และอีเมลผู้ดูแล
2. ไปที่ **Credentials → Create Credentials → OAuth client ID**
   - Application type: **Web application**
   - **Authorized JavaScript origins**:
     - `http://localhost:3000`
     - `https://<โดเมนเว็บจริงของคุณ>`
   - **Authorized redirect URIs**:
     - `https://<project-ref>.supabase.co/auth/v1/callback` *(คัดลอก URL จริงได้จากหน้า Google Provider ใน Supabase)*
3. คัดลอก **Client ID** และ **Client Secret**

### ฝั่ง Supabase Dashboard
1. ไปที่ **Authentication → Providers → Google** แล้วเปิดใช้งาน (Enable)
2. วาง **Client ID** และ **Client Secret** จาก Google Cloud Console แล้วกด **Save**
3. ไปที่ **Authentication → URL Configuration**:
   - **Site URL**: `https://<โดเมนเว็บจริงของคุณ>` (หรือ `http://localhost:3000` ช่วงพัฒนา)
   - **Redirect URLs**: เพิ่มทั้ง `http://localhost:3000/**` และ `https://<โดเมนเว็บจริงของคุณ>/**`

---

## 3. ตั้งค่าตัวแปรสภาพแวดล้อม (.env.local)

1. คัดลอก `.env.example` เป็น `.env.local` (ไฟล์ `.env.local` ถูก `.gitignore` ไว้แล้ว ไม่ถูก push ขึ้น GitHub)
2. นำค่าจาก Supabase Dashboard (**Project Settings → API**) มาใส่:

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-public-key>
VITE_ALLOWED_EMAIL_DOMAINS=
```

> **หมายเหตุเรื่องการจำกัดอีเมล มข. ในอนาคต:**
> - ช่วงแรกปล่อย `VITE_ALLOWED_EMAIL_DOMAINS=` ว่างไว้ ระบบจะรับบัญชี Google ทุกบัญชี
> - เมื่อพร้อมล็อกให้เข้าได้เฉพาะอีเมลมหาวิทยาลัยขอนแก่น ให้แก้เป็น:
>   `VITE_ALLOWED_EMAIL_DOMAINS=kkumail.com,kku.ac.th`
> - หากไม่ได้ตั้งค่า `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` ตัวแอปจะทำงานในโหมด Local/Guest Fallback โดยอัตโนมัติ

---

## 4. แต่งตั้งบัญชีผู้วิจัยเป็น Admin (สำหรับ Export CSV รวมทุกคน)

หลังจากบัญชีของผู้วิจัย/อาจารย์ล็อกอิน Google เข้าแอปครั้งแรกแล้ว ให้รันคำสั่ง SQL นี้ใน Supabase SQL Editor:

```sql
update public.profiles
set role = 'admin'
where email = 'tankun@kku.ac.th';
```

*(ระบบมี Trigger `prevent_role_escalation` ป้องกันไม่ให้นักศึกษาแก้ `role` เองผ่านหน้าเว็บ จึงต้องตั้งค่า Admin ผ่าน SQL Editor หรือ Service Role เท่านั้น)*

เมื่อรีเฟรชหน้าเว็บ ปุ่ม **"ข้อมูลวิจัย (Admin)"** จะปรากฏบนแถบด้านบน เพื่อให้กดดาวน์โหลดไฟล์ `.CSV` รวมทุกคน (มี `UTF-8 BOM` เปิดใน Excel/SPSS ภาษาไทยไม่เพี้ยน)

---

## 5. เปิดระบบ Ping กัน Supabase Free Tier Auto-Pause (ทุก 5 วัน)

### วิธีที่ 1: GitHub Actions (ตั้งค่าไว้แล้วใน `.github/workflows/supabase-keepalive.yml`)
1. ไปที่ GitHub Repository → **Settings → Secrets and variables → Actions → New repository secret**
2. เพิ่ม 2 secrets:
   - `SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `SUPABASE_ANON_KEY` = `<anon-public-key>`
3. ทดสอบรันทันทีที่แท็บ **Actions → Supabase Keep-Alive Ping → Run workflow**

### วิธีที่ 2: สำรองด้วย cron-job.org (กรณี repo ไม่มี commit เกิน 60 วัน)
GitHub Actions จะหยุดรัน schedule อัตโนมัติหาก repo ไม่มี commit นานเกิน 60 วัน หากช่วงเก็บข้อมูลวิจัยไม่ได้ commit โค้ดเพิ่ม สามารถตั้ง [cron-job.org](https://cron-job.org/) ฟรี (ทุก 5 วัน) ยิงมาที่ RPC เดียวกันได้ทันที:
- **Method:** `POST`
- **URL:** `https://<project-ref>.supabase.co/rest/v1/rpc/keepalive_ping`
- **Headers:**
  - `apikey: <anon-public-key>`
  - `Authorization: Bearer <anon-public-key>`
  - `Content-Type: application/json`
- **Body:** `{}`

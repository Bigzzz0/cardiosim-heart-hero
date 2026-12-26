<div align="center">

<img src="public/assets/ui/cardiosim-logo-hd.webp" alt="CardioSim: Heart Hero" width="320">

### เกมจำลองการพยาบาลผู้ป่วยโรคหัวใจบนเว็บ

ฟังคนไข้ · ตรวจอาการ · เชื่อมโยงหลักฐาน · ตัดสินใจดูแล

[![เล่นเดโม](https://img.shields.io/badge/▶_เล่นเดโม-e84393?style=for-the-badge)](https://cardiosim-heart-hero-staging.pages.dev/)

![React](https://img.shields.io/badge/React_18-20232a?logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Phaser](https://img.shields.io/badge/Phaser_3-6b4fa0)
![Vite](https://img.shields.io/badge/Vite_5-646cff?logo=vite&logoColor=white)

[ในเกมมีอะไร](#features) · [เคสผู้ป่วย](#cases) · [รันบนเครื่อง](#run-locally) · [อัปเดตเว็บเดโม](#deploy) · [สถานะโครงการ](#project-status)

<br>

<img src="docs/readme/cover.jpg" alt="หน้าปก CardioSim พร้อมปุ่ม START และพี่พยาบาล" width="860">

</div>

> [!IMPORTANT]
> เป็นเดโมสำหรับทดลองเล่นและฝึกฝน เนื้อหาทางคลินิกยังรอผู้เชี่ยวชาญตรวจรับ ห้ามใช้แทนแนวทางดูแลผู้ป่วยจริง

<a id="features"></a>

## 🩺 ในเกมมีอะไร

- **เส้นทางเรียนครบในที่เดียว:** แบบทดสอบก่อนเรียน บทเรียน เคสผู้ป่วย แบบทดสอบหลังเรียน แบบประเมิน และเกียรติบัตร
- **ลงมือทำข้างเตียง:** ซักประวัติ ตรวจร่างกาย เตรียมยา บันทึกสารน้ำ ติดสาย 12-Lead ECG และรับมือภาวะฉุกเฉิน
- **คนไข้และพยาบาลขยับได้** พร้อมเสียงประกอบในเกม
- **ดาว แรงค์ และมินิเกม:** ปรับหยดน้ำเกลือ, นักสืบจังหวะหัวใจ และใครก่อนดี (ได้ดาวโบนัส ไม่มีผลกับคะแนนเคส)

**เส้นทางเรียน 9 ขั้น:** ก่อนเรียน → ความมั่นใจ → บทเรียน → ดูแลผู้ป่วย → ผลภารกิจ → หลังเรียน → ความมั่นใจ → ความพึงพอใจ → รางวัล

<a id="cases"></a>

## 🛏️ เคสผู้ป่วย

<div align="center">
<img src="docs/readme/case-select.jpg" alt="หน้าเลือกเคสผู้ป่วยแบบแฟ้มคลิปบอร์ดสองเคส" width="780">
</div>

| | เคส 1 | เคส 2 |
| --- | --- | --- |
| **ผู้ป่วย** | หญิง 65 ปี | ชาย 68 ปี |
| **สถานการณ์** | หัวใจล้มเหลวกำเริบร่วมกับภาวะน้ำเกิน | AF with RVR ร่วมกับภาวะหัวใจล้มเหลวกำเริบ |
| **จุดฝึก** | ตรวจร่างกาย, 12-Lead EKG, บริหารยา, บันทึก I/O | ประเมิน ABC, ความปลอดภัยของยา, สมดุล I/O, CPR & EKG |
| **เวลาโดยประมาณ** | 5 นาที | 7 นาที |

| รับเวรเคส 1 | รับเวรเคส 2 |
| --- | --- |
| <img src="docs/readme/case-1.jpg" alt="รับเวรเคส 1 ในห้องผู้ป่วย"> | <img src="docs/readme/case-2.jpg" alt="รับเวรเคส 2 ในห้องผู้ป่วย"> |

<div align="center">
<img src="docs/readme/play.jpg" alt="ห้องผู้ป่วยพร้อมจอมอนิเตอร์และถาดเครื่องมือ" width="780">
</div>

### 🏅 เกียรติบัตร

ต้องผ่าน **ทั้งสองเคส เคสละอย่างน้อย 70/100** และส่งแบบทดสอบกับแบบประเมินให้ครบ ไม่มีคะแนนหลังเรียนขั้นต่ำ เมื่อผ่านแล้วเล่นซ้ำได้โดยยังเก็บสิทธิ์เดิม เกียรติบัตรนี้ไม่ใช่การรับรองสมรรถนะทางคลินิก

<a id="run-locally"></a>

## 💻 รันบนเครื่อง

ต้องมี Node.js 22 ขึ้นไปและ npm

```bash
git clone https://github.com/Bigzzz0/cardiosim-heart-hero.git
cd cardiosim-heart-hero
npm ci
npm run dev
```

เปิด [http://localhost:3000](http://localhost:3000) หรือเข้าห้องผู้ป่วยตรง ๆ เพื่อทดสอบฉาก:

- `http://localhost:3000/game.html?case=case-01`
- `http://localhost:3000/game.html?case=case-02`

การรับเกียรติบัตรต้องเริ่มจากหน้าแรก

### คำสั่งที่ใช้บ่อย

| คำสั่ง | ใช้ทำอะไร |
| --- | --- |
| `npm run typecheck` | ตรวจชนิดข้อมูล TypeScript |
| `npm run test:game` | เทสต์ตรรกะเกม |
| `npm run test:game:browser` | เทสต์บนเบราว์เซอร์ (ครั้งแรกรัน `npx playwright install chromium`) |
| `npm run build` | สร้างไฟล์เว็บไว้ใน `dist/` |
| `npm run preview` | เปิดดูไฟล์ใน `dist/` |

### ลองระบบบัญชีและหน้าผู้ดูแล (ข้อมูลจำลอง)

ใช้ **Node.js 24** แล้วรัน `npm run backend:demo` จากนั้นเปิด URL ที่ขึ้นในเทอร์มินัล มีทั้งบัญชีจำลองและโหมด Guest ทำงานเฉพาะบนเครื่องนี้ ดู [วิธีทดสอบและข้อจำกัด](docs/backend-prototype.md)

<a id="deploy"></a>

## 🚀 อัปเดตเว็บเดโม (Cloudflare Pages)

เว็บเดโมอยู่ที่ [cardiosim-heart-hero-staging.pages.dev](https://cardiosim-heart-hero-staging.pages.dev/) เปิดมาจะเจอหน้าเข้าสู่ระบบก่อน ลิงก์เข้าห้องผู้ป่วยโดยตรงจะใช้ได้หลังเข้าแล้วเท่านั้น การ push เข้า GitHub อย่างเดียวไม่ได้อัปเดตเว็บ ต้องอัปโหลดด้วย Wrangler จากบัญชี Cloudflare ที่มีสิทธิ์ในโปรเจกต์

1. ดึงโค้ดล่าสุด ตรวจ และสร้างไฟล์ (ถ้าขั้นไหนไม่ผ่านให้หยุดก่อน)

   ```bash
   git switch main
   git pull
   npm ci
   npm run typecheck
   npm run test:game
   npm run cf:prepare
   ```

2. เข้าสู่ระบบ Cloudflare (ทำครั้งแรกครั้งเดียว)

   ```bash
   npx wrangler login
   ```

3. อัปโหลดแบบ preview แล้วเปิดลิงก์ที่ได้เพื่อตรวจหน้าตา (ล็อกอิน Google ใช้กับลิงก์ preview ไม่ได้)

   ```bash
   npx wrangler pages deploy tmp/cf-pages-dist --project-name=cardiosim-heart-hero-staging --branch=preview
   ```

4. ขึ้นเว็บจริง

   ```bash
   npx wrangler pages deploy tmp/cf-pages-dist --project-name=cardiosim-heart-hero-staging --branch=codex/backend-login-readiness
   ```

> [!WARNING]
> - ค่า `--branch` ในขั้นที่ 4 ต้องตรงกับ **Production branch** ของโปรเจกต์ใน Cloudflare Dashboard (คู่มือตั้งค่าครั้งแรกใช้ `codex/backend-login-readiness`) ถ้าไม่ตรงจะได้แค่ preview เป็นเพียงป้ายชื่อของการอัปโหลด ไฟล์ที่ขึ้นคือไฟล์ในเครื่องคุณ
> - ถ้ามีไฟล์ `wrangler.toml` ในเครื่อง ค่าในไฟล์จะมีผลกับเว็บ อย่าคัดลอกไฟล์ตัวอย่างมาทับโดยไม่ใส่ค่าจริง

การตั้งค่าฐานข้อมูล D1, secrets และ Google OAuth ครั้งแรก ดู [คู่มือ Cloudflare](docs/phase5e-cloudflare-free-guide.md)

## 🧰 โครงสร้างโปรเจกต์

| ตำแหน่ง | มีอะไร |
| --- | --- |
| [`src/course/`](src/course/) | หน้าหลักสูตร บทเรียน แบบทดสอบ และเกียรติบัตร |
| [`src/game/`](src/game/) | ห้องผู้ป่วย ภารกิจ มินิเกม และเทสต์ |
| [`src/backend/`](src/backend/) | หน้าเข้าสู่ระบบ การซิงก์ และหน้าผู้ดูแล |
| [`server/`](server/), [`cloudflare/`](cloudflare/), [`functions/`](functions/) | เซิร์ฟเวอร์ต้นแบบและ Cloudflare Pages Functions |
| [`public/`](public/) | ภาพและสื่อของเกม |
| [`scripts/`](scripts/) | เทสต์บนเบราว์เซอร์และเครื่องมือจัดแพ็กเกจ |
| [`docs/`](docs/) | เอกสารการออกแบบ การทดสอบ และการเผยแพร่ |

<a id="project-status"></a>

## 📋 สถานะโครงการ

**เดโมสำหรับทดลองเล่น** เนื้อหาคลินิกยังไม่ได้รับการรับรอง ดู [เอกสารตรวจทานเนื้อหา](docs/clinical-review/README.md)

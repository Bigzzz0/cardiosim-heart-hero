<div align="center">

<img src="public/assets/ui/cardiosim-logo-hd.webp" alt="CardioSim: Heart Hero" width="320">

### เกมจำลองการพยาบาลผู้ป่วยโรคหัวใจบนเว็บ

ฟังคนไข้ · ตรวจอาการ · เชื่อมโยงหลักฐาน · ตัดสินใจดูแล

[![เล่นเดโม](https://img.shields.io/badge/▶_เล่นเดโม-e84393?style=for-the-badge)](https://cardiosim-heart-hero-demo.vercel.app/)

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

## 🚀 อัปเดตเว็บเดโม (Vercel)

การ push เข้า GitHub **ไม่ได้** อัปเดตเว็บเดโมอัตโนมัติ ต้องอัปโหลดเอง โดยใช้บัญชี Vercel ที่มีสิทธิ์ในโปรเจกต์ `cardiosim-heart-hero-demo`

1. ดึงโค้ดล่าสุด ตรวจ และสร้างไฟล์เว็บ (ถ้าขั้นไหนไม่ผ่านให้หยุดก่อน)

   ```bash
   git switch main
   git pull
   npm ci
   npm run typecheck
   npm run test:game
   npm run build
   ```

2. เข้าสู่ระบบ Vercel (ทำครั้งแรกครั้งเดียว)

   ```bash
   npx vercel login
   ```

3. อัปโหลดแบบ preview ก่อน แล้วเปิดลิงก์ที่ได้เพื่อลองเล่น

   ```bash
   npx vercel deploy dist --project cardiosim-heart-hero-demo
   ```

4. เมื่อ preview ใช้งานได้ ให้ขึ้นเว็บจริง

   ```bash
   npx vercel deploy dist --prod --project cardiosim-heart-hero-demo
   ```

ถ้าบัญชีอยู่หลายทีม ให้เติม `--scope ชื่อทีม` ทั้งสองคำสั่ง วิธีนี้อัปโหลดเฉพาะหน้าเว็บ ไม่มีเซิร์ฟเวอร์หรือฐานข้อมูล ข้อมูลผู้เล่นจึงอยู่ในเบราว์เซอร์ของแต่ละคน ให้ใช้ข้อมูลสมมติเมื่อลองเดโม

## 🧰 โครงสร้างโปรเจกต์

| ตำแหน่ง | มีอะไร |
| --- | --- |
| [`src/course/`](src/course/) | หน้าหลักสูตร บทเรียน แบบทดสอบ และเกียรติบัตร |
| [`src/game/`](src/game/) | ห้องผู้ป่วย ภารกิจ มินิเกม และเทสต์ |
| [`src/backend/`](src/backend/) | หน้าเข้าสู่ระบบ การซิงก์ และหน้าผู้ดูแล |
| [`server/`](server/), [`cloudflare/`](cloudflare/) | เซิร์ฟเวอร์ต้นแบบ |
| [`public/`](public/) | ภาพและสื่อของเกม |
| [`scripts/`](scripts/) | เทสต์บนเบราว์เซอร์และเครื่องมือจัดแพ็กเกจ |
| [`docs/`](docs/) | เอกสารการออกแบบ การทดสอบ และการเผยแพร่ |

<a id="project-status"></a>

## 📋 สถานะโครงการ

**เดโมสำหรับทดลองเล่น** เนื้อหาคลินิกยังไม่ได้รับการรับรอง ดู [เอกสารตรวจทานเนื้อหา](docs/clinical-review/README.md)

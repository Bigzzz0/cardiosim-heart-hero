# ก่อนเชื่อม Google บน staging: KKU และ Gmail ส่วนตัว

จุดประสงค์: ตรวจว่าค่าที่ผู้ดูแลเตรียมไว้ **ตรงกัน** ก่อนเปิดบริการ ไม่ได้ล็อกอิน ไม่ตรวจสิทธิ์ Workspace ไม่ตรวจ TLS และไม่อนุมัติการเปิดรับผู้เรียน

## ตรวจในเครื่องโดยไม่ใช้ค่าลับ

ใช้ Node.js 24 ที่รากโครงการ ตัวอย่างใช้โดเมนสมมติ เปลี่ยน origin เป็นโดเมน HTTPS ที่ได้รับอนุมัติ และคัดลอก **Authorized redirect URI** จากรายการของ OAuth Web Client อย่างอิสระ (อย่าสร้างทั้งสองค่าจากตัวแปรเดียวกัน)

```sh
node scripts/check-google-registration.mjs --origin https://staging.example.invalid --registered-callback https://staging.example.invalid/api/cardiosim/v1/auth/google/callback --kku-domains kkumail.com --audience external
```

- ไม่ใช้ client secret, token, อีเมล, Google subject หรือไฟล์ credentials เป็น input เครื่องมือนี้ไม่อ่านค่าของบริการ ไม่ติดต่อ Google/KKU และไม่เปิดพอร์ต
- ค่า origin ไม่มี path หรือ slash ท้าย ส่วน redirect URI ต้องตรงทั้งโดเมนและเส้นทาง ระบบใช้ authorization-code flow ฝั่งเซิร์ฟเวอร์ ไม่ใช่แค่ปุ่ม Sign in ที่โหลดฝั่งเบราว์เซอร์ ตั้งค่าตาม [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) และ [redirect URI สำหรับเว็บเซิร์ฟเวอร์](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation)
- ระบุเฉพาะโดเมน Google Workspace ที่ผู้ดูแลสถาบันยืนยัน คั่นด้วยจุลภาคหากมีมากกว่าหนึ่ง ค่าเริ่มต้นของเซิร์ฟเวอร์คือ `kkumail.com` แต่ถ้าตั้งรายการเป็นค่าว่างจะหยุด ไม่เปิดแบบ Gmail-only โดยที่ผู้ดูแลไม่ทราบ การมีโดเมนอยู่ในรายการไม่แปลว่า Workspace อนุญาต client นี้แล้ว
- ใส่ `external` เมื่อเจ้าของ Google Cloud ตรวจว่า audience ของ Web Client เปิดให้บัญชีส่วนตัว ไม่ได้หมายความว่าเผยแพร่สถานะ Production แล้ว Gmail ส่วนตัวไม่ใช่ Workspace domain จึงไม่ใส่ `gmail.com` ในรายการ KKU
- รัน `node --test server/backend-auth-config.test.mjs` เพื่อตรวจว่า URL ใน redirect ที่ตัวจัดการล็อกอินสร้างจริงตรงกับค่าที่ preflight ยอมรับ โดยไม่ทำ token exchange

## เมื่อมี staging ที่ได้รับอนุมัติ

1. เจ้าของบริการตรวจโดเมน, สถานะ testing/production, บัญชีทดสอบและ branding ใน Google Cloud; ผู้ดูแล KKU ยืนยัน client และ Workspace domain ที่อนุญาต เก็บค่าลับใน secret store ฝั่งเซิร์ฟเวอร์ ไม่ใส่ Git/รายงาน/แชท
2. ลงชื่อเข้าใช้ด้วยบัญชีทดสอบ KKU ที่อนุมัติ และ Gmail ส่วนตัว ทดสอบตามลำดับบน origin เดียวกัน ออกจากระบบแล้วเริ่มรอบใหม่ โปรไฟล์ KKU ต้องถูกจัดประเภทจากอีเมลที่ยืนยันและ `hd` ตรงกัน ส่วน Gmail ส่วนตัวใช้กฎแยก ไม่มีสิทธิ์ผู้ดูแลจากโดเมนอัตโนมัติ
3. บันทึกเฉพาะรุ่นที่ทดสอบ, สภาพแวดล้อม, วันเวลา, ประเภทบัญชี, ผลโหลดรอบ/ออกจากระบบ/แยกสิทธิ์ และผู้ทดสอบตามกระบวนการภายใน ไม่แนบ token, cookie, secret, อีเมลหรือบันทึกคำตอบจริง ทดสอบการเล่นและเทียบข้อมูลใน Excel ตาม [runbook ของ backend](backend-operations.md)
4. ยังไม่นับว่าผ่านจริงหากมีเพียงผล PASS ของ preflight หรือเทสต์จำลอง ต้องผ่านข้อ 1–3 บนโฮสต์ที่อนุมัติและให้ผู้รับผิดชอบบันทึกผลก่อน

import type { Finding } from '../types';

export const source1 = 'เคส 1 ฉบับแก้ไข · ตารางสถานการณ์ แถว 5';
export const interview1: Finding[] = [
  { id: 'ask-1', section: 'History', title: 'วันนี้มาด้วยอาการอะไรคะ และเริ่มมีอาการตั้งแต่เมื่อไหร่คะ', text: 'ช่วง 2 วันที่ผ่านมาเหนื่อยมากขึ้นค่ะ หายใจหอบ เดินนิดเดียวก็เหนื่อย และวันนี้เหนื่อยมากจนต้องมาโรงพยาบาลค่ะ', source: source1, interview: 'relevant' },
  { id: 'ask-2', section: 'History', title: 'ช่วงนี้มีอาการปวดฟันหรือเจ็บเหงือกบ้างไหมคะ', text: 'ไม่มีค่ะ', source: source1, interview: 'other' },
  { id: 'ask-3', section: 'History', title: 'ช่วงนี้มีอาการเหนื่อย หายใจหอบ นอนราบไม่ได้ หรือตื่นกลางดึกเพราะหายใจไม่ออกไหมคะ', text: 'มีค่ะ ช่วง 2 วันที่ผ่านมาเหนื่อยมากขึ้น นอนราบไม่ได้ ต้องหนุนหมอนประมาณ 3 ใบ แล้วก็ตื่นกลางดึกเพราะหายใจไม่ออกค่ะ', source: source1, interview: 'relevant' },
  { id: 'ask-4', section: 'History', title: 'ช่วงนี้มีอาการคันตามผิวหนังหรือมีผื่นขึ้นบ้างไหมคะ', text: 'ไม่มีค่ะ', source: source1, interview: 'other' },
  { id: 'ask-5', section: 'History', title: 'ช่วง 1 สัปดาห์ที่ผ่านมา น้ำหนักเพิ่มขึ้น ขาบวม หรือปัสสาวะน้อยลงกว่าปกติไหมคะ', text: 'มีค่ะ น้ำหนักเพิ่มประมาณ 3 กิโลกรัม ขาทั้งสองข้างบวม และช่วงนี้ปัสสาวะออกน้อยลงกว่าปกติค่ะ', source: source1, interview: 'relevant' },
  { id: 'ask-6', section: 'History', title: 'ช่วงนี้รับประทานอาหารเค็มหรือดื่มน้ำมากกว่าปกติไหมคะ', text: 'ช่วงนี้รับประทานอาหารเค็มกว่าปกติค่ะ แล้วก็ดื่มน้ำมากขึ้น เพราะรู้สึกคอแห้งและกระหายน้ำค่ะ', source: source1, interview: 'relevant' },
  { id: 'ask-7', section: 'History', title: 'รับประทานยาหัวใจ ยาความดัน และยาขับปัสสาวะตามที่แพทย์สั่งสม่ำเสมอไหมคะ มีลืมหรือหยุดยาเองบ้างไหมคะ', text: 'ช่วงสัปดาห์ที่ผ่านมา ลืมรับประทานยาบางมื้อค่ะ แล้วก็มียาขับปัสสาวะที่ไม่ได้รับประทานสม่ำเสมอค่ะ', source: source1, interview: 'relevant' },
];

export const source2 = 'เคส 2 ฉบับแก้ไข · ตารางสถานการณ์ แถว 5';
export const interview2: Finding[] = [
  { id: 'ask-1', section: 'History', title: 'วันนี้มาด้วยอาการอะไรคะ และเริ่มมีอาการตั้งแต่เมื่อไหร่คะ', text: 'มีใจสั่นและเหนื่อยหอบครับ เริ่มมีอาการตั้งแต่เมื่อวานแล้ว วันนี้เหนื่อยมากขึ้นเลยมาหาหมอ', source: source2, interview: 'relevant' },
  { id: 'ask-2', section: 'History', title: 'ในช่วง 1 วันที่ผ่านมา มีอาการเหนื่อยหอบหรือนอนราบไม่ได้ไหมค่ะ', text: 'มีครับ นอนราบแล้วหายใจลำบาก ต้องยกหัวสูงถึงจะหายใจสะดวกครับ', source: source2, interview: 'relevant' },
  { id: 'ask-3', section: 'History', title: 'ช่วงนี้มีปวดท้องหรือคลื่นไส้อาเจียนไหม', text: 'ไม่มีครับ', source: source2, interview: 'other' },
  { id: 'ask-4', section: 'History', title: 'ช่วง 1 สัปดาห์ที่ผ่านมา น้ำหนักเพิ่มขึ้น ขาบวม หรือปัสสาวะน้อยลงกว่าปกติไหมคะ', text: 'มีครับ ขาและข้อเท้าทั้งสองข้างบวมมากขึ้นครับ', source: source2, interview: 'relevant' },
  { id: 'ask-5', section: 'History', title: 'ช่วงนี้มีน้ำมูก เจ็บคอ หรือไอมีเสมหะไหม', text: 'ไม่มีครับ', source: source2, interview: 'other' },
  { id: 'ask-6', section: 'History', title: 'รับประทานยาหัวใจและยาความดันตามแพทย์สั่งสม่ำเสมอไหมครับ', text: 'บางครั้งมีลืมบ้างครับ', source: source2, interview: 'relevant' },
  { id: 'ask-7', section: 'History', title: 'มีอาการแน่นหน้าอก เจ็บหน้าอก หรือหน้ามืดร่วมด้วยไหมครับ', text: 'มีแน่นหน้าอกเล็กน้อยครับ แต่ไม่มีเจ็บหน้าอกร้าวหรือหมดสติครับ', source: source2, interview: 'relevant' },
];

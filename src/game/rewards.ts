import type { ChartEntry } from './types';

const skills = [
  {id:'assessment', label:'ประเมินอาการ', entries:['history','lungs','bp','oxygen']},
  {id:'planning', label:'วางแผนดูแล', entries:['diagnosis','nursing-care']},
  {id:'medication', label:'ยาและสารน้ำ', entries:['medication','io']},
  {id:'emergency', label:'ฉุกเฉินและ EKG', entries:['airway','breathing','circulation','ecg','emergency-treatment']},
] as const;

export function skillMedals(findings: readonly Pick<ChartEntry, 'id'>[]) {
  const ids = new Set(findings.map(entry => entry.id));
  return skills.map(({id,label,entries}) => ({id,label,done:entries.some(key => ids.has(key))}));
}

export function findingsForSkill(skill: typeof skills[number]['id'], findings: readonly ChartEntry[]) {
  const ids: readonly string[] = skills.find(item => item.id === skill)?.entries ?? [];
  return findings.filter(entry => ids.includes(entry.id));
}

export const reviewTips: Record<string,string> = {
  PATIENT_INFORMATION:'ทวนคำตอบจากผู้ป่วยในแฟ้ม',
  ASSESSMENT:'จับคู่เครื่องมือกับจุดที่ตรวจอีกครั้ง',
  DIAGNOSIS:'เทียบหลักฐานในแฟ้มกับลำดับปัญหา',
  NURSING_INTERVENTION:'จับคู่กิจกรรมกับปัญหาที่วางแผนไว้',
  MEDICATION:'ตรวจใบสั่งยาคู่กับฉลากและขั้นตอนเตรียมยา',
  IO_BALANCE:'แยกรายการน้ำเข้าและออกก่อนรวมยอดแต่ละฝั่ง',
  ABC_ASSESSMENT:'ทวนผลตรวจแต่ละขั้นของ ABC',
  ECG_PLACEMENT:'ทวนจุดวาง V1 ถึง V6 และ limb lead บนผัง',
  ECG_INTERPRETATION:'ย้อนดูคลื่นและเปรียบเทียบกับตัวเลือก',
  EMERGENCY_TREATMENT:'ทบทวนลำดับการช่วยเหลือตามอาการที่เปลี่ยนไป',
};

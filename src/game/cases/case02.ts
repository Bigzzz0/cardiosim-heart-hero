import { carePlan } from './carePlan';
import { interview2 } from './interviews';
import type { GameCase } from '../types';
import { verticalSlice } from './verticalSlice';
import { registerSuppliedPatientHotspots, suppliedPatientPresentation } from '../suppliedPatientPresentation';
import { ASSETS } from '../../constants/assets';

const case02 = structuredClone(verticalSlice) satisfies GameCase;
case02.id = 'case-02-acute-decompensated-heart-failure';
case02.version = 2;
case02.title = 'AF with RVR ร่วมกับภาวะหัวใจล้มเหลวกำเริบ';
case02.clinicalStatus = 'CASE 02 · เกมจำลองเพื่อการศึกษา · รอตรวจรับรอง';
case02.gradable = true;
case02.sources = ['สถานการณ์ที่ 2 ฉบับแก้ไข · แบบจำลองเพื่อการศึกษา',
  'เคส 2 แถว 15–21 · ภาวะฉุกเฉินและผลลัพธ์', 'เคส 2 แถว 9–14 · ยาและสารน้ำ',
  'เคส 2 แถว 4–5 · รับเวรและประเมิน', 'เคส 2 แถว 6–8 · วางแผน'];
case02.assets.room = ASSETS.environments.patientRoom;
case02.assets.patient = ASSETS.patients.patientCase02;
case02.assets.patientCritical = case02.assets.patient;
case02.assets.patientSupport = { bed: ASSETS.patients.patientCase02Bed, pillow: ASSETS.patients.patientCase02Pillow };
case02.presentation = suppliedPatientPresentation;
case02.hotspots = registerSuppliedPatientHotspots(case02.hotspots);
case02.initialVitals = { hr: 144, bpSystolic: 148, bpDiastolic: 88, rr: 26, spo2: 90 };
case02.initialPatient = { condition: 'unstable', breathing: 'labored', posture: 'semi_fowler', animation: 'dyspnea' };
case02.monitorTraces = undefined;
case02.scenarios = [{ id: 'case-02', title: case02.title, summary: 'CASE 02', enabled: true, status: case02.clinicalStatus }];
case02.findings = case02.findings.filter(f => !f.interview).concat(interview2);
case02.findings = case02.findings.map(finding => {
  switch (finding.id) {
    case 'history': return { ...finding, text: 'ผู้ป่วยชายอายุ 68 ปี เป็น Heart Failure มา 3 ปี และ Hypertension ประมาณ 10 ปี รับประทานยาประจำ มีใจสั่น เหนื่อยหอบ นอนราบไม่ได้ 2 ชั่วโมงก่อนมาโรงพยาบาล แรกรับรู้สึกตัวดี พูดเป็นประโยคสั้น ๆ ได้ ขาบวมสองข้าง pitting edema 2+ เอกสารระบุ EKG เป็น AF with RVR อัตราประมาณ 145 ครั้ง/นาที', source: case02.sources[3] };
    case 'lungs': return { ...finding, text: 'พบ fine crackles หอบและขาบวมทั้งสองข้าง · ศีรษะสูง 45°', source: case02.sources[3] };
    case 'labs': return { ...finding, text:'K⁺ 3.2 mEq, Na⁺ 133 mEq/L, BNP 850 pg/mL', source: case02.sources[3] };
    case 'bp': return { ...finding, text: 'ช่วงประเมินผู้ป่วย BP 148/88 mmHg, HR 144 ครั้ง/นาที ตามหน้า 3', source: case02.sources[3] };
    case 'oxygen': return { ...finding, text: 'ช่วงประเมินผู้ป่วย SpO₂ 90% ขณะหายใจ Room air และ RR 26 ครั้ง/นาที ตามหน้า 3', source: case02.sources[3] };
    case 'edema': return { ...finding, text: 'ขาบวมทั้งสองข้าง กดบุ๋ม (pitting edema) ระดับ 2+', source: case02.sources[3] };
    case 'airway': return { ...finding, text: 'ประเมินทางเดินหายใจในฉากฉุกเฉิน · ผู้ป่วยหอบเหนื่อยมากขึ้น', source: case02.sources[1] };
    case 'breathing': return { ...finding, text: 'RR 32 ครั้ง/นาที · SpO₂ 88% ขณะใช้ O₂ cannula 3 L/min', source: case02.sources[1] };
    case 'circulation': return { ...finding, text: 'ชีพจรเร็ว HR 168 ครั้ง/นาที · BP 86/54 mmHg ตามช่วงประเมินในเอกสาร', source: case02.sources[1] };
    case 'diagnosis': return { ...finding, text: 'บันทึกการจัดลำดับข้อวินิจฉัย 4 ข้อและจับคู่ข้อมูลสนับสนุนตามแบบฝึกเคส 2 หน้า 7–10', source: case02.sources[4] };
    case 'nursing-care': return { ...finding, text: 'บันทึกการจับคู่การพยาบาลกับข้อวินิจฉัย 4 ข้อตามแบบฝึกเคส 2 หน้า 11–13', source: case02.sources[4] };
    case 'medication': return { ...finding, text: 'อ่าน Doctor Order ของเคส 2 และบันทึกคำตอบเรื่องผลข้างเคียงกับการเฝ้าระวังจากแบบฝึก Amiodarone', source: case02.sources[2] };
    case 'io': return { ...finding, text: 'I/O 24 ชั่วโมงตามเอกสารเคส 2: น้ำดื่ม 1,000 mL + IV 300 mL รวมเข้า 1,300 mL ปัสสาวะออก 600 mL ผลต่าง +700 mL (Positive fluid balance)', source: case02.sources[2] };
    case 'ecg': return { ...finding, text: 'ติด lead ครบในผังจำลอง', source: case02.sources[0] };
    case 'ecg-read': return { ...finding, text: 'คลื่นในช่วงฉุกเฉินของเคส 2 · Ventricular tachycardia', source: case02.sources[0] };
    case 'emergency-treatment': return { ...finding, text: 'ทบทวนการตอบสนองในโจทย์สมมติว่าไม่พบชีพจร · แยกจากข้อมูล ABC ไม่คิดคะแนน', source: case02.sources[1] };
    default: return finding;
  }
});

case02.missions = case02.missions.map(mission => {
  if (mission.id === 'CASE_INTRO') return { ...mission, title: 'รับช่วงต่อ\nดูแลผู้ป่วย', description: 'ชายอายุ 68 ปี มีประวัติ Heart Failure และ Hypertension ใจสั่น เหนื่อยหอบ นอนราบไม่ได้ 2 ชั่วโมงก่อนมาโรงพยาบาล เอกสารระบุ AF with RVR', hint: 'แรกรับ HR 144 ครั้ง/นาที, BP 148/88 mmHg, RR 26 ครั้ง/นาที, SpO₂ 90% Room air ตามหน้า 2', button: 'เริ่มดูแลผู้ป่วย' };
  if (mission.id === 'PATIENT_INFORMATION') return { ...mission, title: 'ฟังอาการจากผู้ป่วย', description: 'ลากหรือแตะซักประวัติที่ศีรษะผู้ป่วยเพื่อเปิดข้อมูลประวัติใน Chart', hint: 'Heart Failure 3 ปี และ Hypertension ประมาณ 10 ปี มีใจสั่น เหนื่อยหอบ นอนราบไม่ได้และขาบวม' };
  if (mission.id === 'ASSESSMENT') return {
    ...mission, title: 'ประเมินผู้ป่วย\nจากข้อมูลที่มี',
    description: 'ตรวจหน้าอก ความดัน SpO₂ และอาการบวมที่ขา โดยใช้ข้อมูลช่วงประเมินผู้ป่วยตามเอกสารหน้า 3–4',
    hint: 'BP 148/88 mmHg, HR 144 ครั้ง/นาที, RR 26 ครั้ง/นาที, SpO₂ 90% Room air และ fine crackles',
    dataStatus: 'demo-derived', gradable: true,
    onEnter: { duration: 0, vitals: { hr: 144, bpSystolic: 148, bpDiastolic: 88, rr: 26, spo2: 90 } },
    objectives: mission.objectives?.map(objective => ({ ...objective, sound: undefined, feedback: objective.tool === 'stethoscope' ? 'ตรวจหน้าอกพบ fine crackles' : objective.tool === 'bp' ? 'บันทึก BP 148/88 mmHg แล้ว' : objective.tool === 'palpate' ? 'พบ pitting edema 2+ ทั้งสองข้าง · บันทึกผลแล้ว' : 'บันทึก SpO₂ 90% Room air แล้ว' })),
  };
  if (mission.id === 'DIAGNOSIS' || mission.id === 'NURSING_INTERVENTION') return carePlan(true).find(item => item.id === mission.id)!;
  if (mission.id === 'MEDICATION') return {
    ...mission, dataStatus: 'demo-derived', gradable: true,
    description: 'อ่าน Doctor Order จากเอกสารเคส 2 แล้วเลือกผลข้างเคียงและการพยาบาลที่ต้องเฝ้าระวัง',
    hint: 'เปิดใบคำสั่งแพทย์และเลือกคำตอบทั้งสองช่องก่อนบันทึก',
    activity: mission.activity ? {
      ...mission.activity, dataStatus: 'demo-derived', source: case02.sources[2], gradable: true, drugPhoto: 'amiodarone', eyebrow: 'CASE 02 · MEDICATION', expectedResponses: { 'side-effect':'หัวใจเต้นช้าและความดันโลหิตตก', monitoring:'Monitor EKG และเฝ้าระวัง Phlebitis' },
      explanation: 'ทบทวนผลต่อชีพจร ความดันและการเฝ้าระวังบริเวณให้ยาอีกครั้ง',
      steps: [], allowMissingDataAcknowledgement: false,
      title: 'ทบทวนความปลอดภัยของยา',
      notice: 'เคส 2 · ทบทวนคำสั่งยาจากสถานการณ์จำลอง',
      rows: [
        { label: 'O₂', value: 'Cannula 3 L/min เป้าหมาย SpO₂ ≥ 94%' },
        { label: 'Doctor Order', value: 'Amiodarone 150 mg + D5W 100 mL IV drip over 1 hr' },
        { label: 'การติดตาม', value: 'Monitor ECG และ V/S · Strict I/O' },
      ],
      fields: [
        { id: 'side-effect', label: 'ผลข้างเคียงที่ต้องเฝ้าระวัง', placeholder: 'เลือกคำตอบ', type: 'select', options: ['หัวใจเต้นช้าและความดันโลหิตตก', 'หัวใจเต้นเร็วและความดันโลหิตตก', 'ความดันโลหิตสูง', 'ปัสสาวะออกมากผิดปกติ'] },
        { id: 'monitoring', label: 'การพยาบาลที่ต้องเฝ้าระวัง', placeholder: 'เลือกคำตอบ', type: 'select', options: ['Monitor EKG และเฝ้าระวัง Phlebitis', 'ประเมิน bowel sound', 'ติดตามระดับน้ำตาลในเลือดและเฝ้าระวัง Infiltrate', 'เฝ้าระวัง K⁺ ต่ำ'] },
      ],
      success: 'บันทึกคำตอบรอบฝึกเรื่องความปลอดภัยของยาแล้ว',
    } : undefined,
  };
  if (mission.id === 'IO_BALANCE') return {
    ...mission, dataStatus: 'demo-derived', gradable: true,
    description: 'จัดรายการสารน้ำเข้าและออกใน 24 ชั่วโมง แล้วเลือกว่าสมดุลเป็นบวกหรือลบ',
    hint: 'รวมน้ำดื่ม 1,000 mL กับ IV 300 mL แล้วเทียบกับปัสสาวะ 600 mL',
    activity: mission.activity ? {
      ...mission.activity, dataStatus: 'demo-derived', source: case02.sources[2], gradable: true, eyebrow: 'CASE 02 · I/O', expectedResponses: { 'intake-total':'1300', 'output-total':'600', 'balance-total':'700' },
      careChoices: ["บันทึก Intake และ Output อย่างเคร่งครัด", "ประเมินอาการบวม เสียงปอด และภาวะหอบเหนื่อย", "แนะนำให้ดื่มน้ำเพิ่มเมื่อรู้สึกกระหายน้ำ", "จำกัดน้ำตามแผนการรักษา", "ให้ยาขับปัสสาวะตามแผนการรักษา และติดตามปริมาณปัสสาวะ", "ให้สารน้ำทางหลอดเลือดดำเพิ่มเพื่อป้องกันภาวะขาดน้ำ", "จัดท่านอนราบและยกปลายเท้าสูง"], careKey: '1245',
      items: [
        { id: 'oral-intake', label: 'น้ำดื่ม · 1,000 mL', zoneId: 'intake' },
        { id: 'iv-intake', label: 'IV Fluid · 300 mL', zoneId: 'intake' },
        { id: 'urine-output', label: 'ปัสสาวะ · 600 mL', zoneId: 'output' },
      ],
      fields: mission.activity.fields?.map(field => ({...field,assessmentMode:undefined})), allowMissingDataAcknowledgement: false,
      notice: 'ข้อมูล I/O 24 ชั่วโมง · เคส 2 · กรอกขนาดผลต่าง แล้วเลือกทิศทางแยกกัน',
      calculation: { expectedResponses: { 'intake-total': '1300', 'output-total': '600', 'balance-total': '700' }, direction: 'positive', explanation: 'เข้า 1,300 − ออก 600 = +700 mL ดังนั้นขนาดผลต่าง 700 mL และ Positive' },
      rows: [{ label: 'INTAKE', value: 'น้ำดื่ม 1,000 mL + IV 300 mL' }, { label: 'OUTPUT', value: 'ปัสสาวะ 600 mL' }],
      success: 'บันทึกคำตอบแล้ว · ตามเอกสาร สารน้ำเข้า 1,300 − ออก 600 = +700 mL เป็น Positive fluid balance',
    } : undefined,
    decision: mission.decision ? {
      ...mission.decision, expected: ['positive'],
      options: [
        { id: 'positive', label: 'POSITIVE', detail: 'สารน้ำเข้ามากกว่าสารน้ำออก' },
        { id: 'negative', label: 'NEGATIVE', detail: 'สารน้ำออกมากกว่าสารน้ำเข้า' },
      ],
      explanation: 'ทบทวนยอดรวม สมดุล และตัวเลือกการดูแลทั้ง 4 ข้อ',
      success: 'บันทึกคำตอบแล้ว · ตามเอกสาร สารน้ำเข้า 1,300 − ออก 600 = +700 mL เป็น Positive fluid balance',
    } : undefined,
  };
  if (mission.id === 'EMERGENCY_TRANSITION') return {
    ...mission, description: 'ผู้ป่วยแน่นหน้าอก หอบมากขึ้นและเริ่มซึม สังเกตการเปลี่ยนแปลงที่มอนิเตอร์',
    hint: 'ใช้ข้อมูลช่วงฉุกเฉินประเมิน ABC',
    onEnter: { ...mission.onEnter, vitals: { hr: 168, bpSystolic: 86, bpDiastolic: 54, rr: 32, spo2: 88 } },
  };
  if (mission.id === 'ABC_ASSESSMENT') return {
    ...mission, description: 'ประเมิน ABC ตามลำดับและตรวจการเปลี่ยนแปลงในแฟ้ม',
    objectives: mission.objectives?.map((o,i)=>({...o,feedback:[
      'A · บันทึกข้อมูลทางเดินหายใจแล้ว','B · RR 32 ครั้ง/นาที และ SpO₂ 88%','C · HR 168 ครั้ง/นาที และ BP 86/54 mmHg',
    ][i]})),
  };
  if (mission.id === 'ECG_INTERPRETATION') return {
    ...mission, gradable: true, dataStatus: 'demo-derived',
    activity: { ...mission.activity!, source: case02.sources[1], eyebrow: 'EKG · CASE 02',
      notice: 'คลื่นจากเหตุการณ์ฉุกเฉินในแบบฝึก',
      fields: [{ id:'rhythm-answer', label:'จังหวะที่บันทึกในเคส', type:'select', placeholder:'เลือกจังหวะ',
        options:['Atrial fibrillation','Ventricular fibrillation','Ventricular tachycardia'] }],
      expectedResponses:{'rhythm-answer':'Ventricular tachycardia'},
      explanation:'ทบทวนอัตราและลักษณะคลื่นในคลิปอีกครั้ง', success:'ระบุจังหวะในคลิปเคส 2 ได้ถูกต้อง',
    },
  };
  if (mission.id === 'EMERGENCY_TREATMENT') return {
    ...mission, gradable: false, activity: undefined,
    description: 'โจทย์ฝึกแยกจากค่าบนจอ · สมมติว่าประเมินซ้ำแล้วไม่พบชีพจร จัดการ์ดการช่วยเหลือให้ครบ 4 ด้าน ข้อนี้ไม่คิดคะแนน',
    hint: 'อ่านเงื่อนไขเรื่องชีพจรในโจทย์ฝึก แล้วจัดการ์ดแต่ละด้าน',
    decision: mission.decision ? {
      ...mission.decision, expected: [],
      rows: [
        { label: 'Doctor Order · ข้อมูลประกอบ', value: 'Amiodarone 150 mg + D5W 100 mL IV drip over 1 hr then Amiodarone 900 mg + D5W 500 mL IV drip in 24 hr' },
        { label: 'จุดเน้นของสถานการณ์', value: 'โจทย์สมมติว่าไม่พบชีพจร · แยกจากค่ามอนิเตอร์ช่วง ABC' },
      ],
      slots: [
        { id: 'response', label: 'การช่วยชีวิตทันที', expected: '' },
        { id: 'equipment', label: 'การเตรียมอุปกรณ์', expected: '' },
        { id: 'team', label: 'การเรียกทีมช่วยเหลือ', expected: '' },
        { id: 'monitor', label: 'การติดตามผู้ป่วย', expected: '' },
      ],
      options: [
        { id: 'priority-response', label: 'เริ่ม CPR ทันที', detail: 'เมื่อประเมินแล้วคลำชีพจรไม่พบ' },
        { id: 'defibrillator', label: 'เตรียม Defibrillator และ Emergency Trolley', detail: 'เตรียมอุปกรณ์สำหรับทีมช่วยชีวิต' },
        { id: 'emergency-team', label: 'เรียกทีมฉุกเฉินและรายงานแพทย์ทันที', detail: 'ขอความช่วยเหลือเมื่อพบผู้ป่วยไม่มีชีพจร' },
        { id: 'monitor-patient', label: 'ติดตาม EKG และสัญญาณชีพอย่างต่อเนื่อง', detail: 'ติดตามระหว่างการช่วยชีวิต' },
      ],
      explanation: 'จัดการ์ดการช่วยชีวิตให้ครบก่อนยืนยัน',
      success: 'บันทึกตัวเลือกเพื่อทบทวนแล้ว · ไม่คิดคะแนนในฉากสมมตินี้',
    } : undefined,
  };
  if (mission.id === 'PATIENT_STABILIZED') return {
    ...mission, description: 'ผู้ป่วยรู้สึกตัวดีขึ้น ใจสั่นและแน่นหน้าอกลดลง พูดได้ดีขึ้น จังหวะกลับเป็น AF ตามฉากสรุป',
    onEnter: { ...mission.onEnter, vitals: { hr:88, bpSystolic:118, bpDiastolic:72, rr:22, spo2:95 } },
  };
  if (mission.id === 'CASE_SUMMARY') return { ...mission, description: 'จบเคส 2 · ทบทวนการเปลี่ยนแปลงของอาการและผลตรวจ' };
  return mission;
});

export { case02 };

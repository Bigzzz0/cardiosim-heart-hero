import type { MissionDefinition } from '../types';

export function carePlan(second: boolean): MissionDefinition[] {
  const labels = ['Decreased Cardiac Output','Impaired Gas Exchange','Excess Fluid Volume',
    second ? 'Electrolyte Imbalance' : 'Risk for Electrolyte Imbalance'];
  const ids = ['output','gas','fluid','electrolyte'];
  const evidence = second ? [
    'ชีพจรไม่สม่ำเสมอ ECG พบ AF with RVR และใจสั่น',
    'SpO₂ 90% หอบเหนื่อย ใช้กล้ามเนื้อช่วยหายใจ',
    'ขาบวมกดบุ๋ม 2+ มี fine crackles นอนราบไม่ได้',
    'หัวใจเต้นผิดจังหวะ K⁺ 3.2 และ Na⁺ 133 mEq/L',
  ] : [
    'หัวใจล้มเหลวเรื้อรัง HR 108 และ capillary refill 3 วินาที',
    'หอบเหนื่อย SpO₂ 92% ขณะหายใจอากาศปกติ',
    'น้ำหนักขึ้น 3 กก. ขาบวม ปัสสาวะลดลงและมี fine crackles',
    'K⁺ 3.4, Na⁺ 132, BUN 35 และ Creatinine 1.5',
  ];
  const slots = ids.flatMap((id, i) => [
    {id:'diagnosis-'+(i+1), label:'ข้อวินิจฉัยลำดับ '+(i+1), expected:'diagnosis-'+id},
    {id:'evidence-'+(i+1), label:'ข้อมูลสนับสนุนลำดับ '+(i+1), expected:'evidence-'+id},
  ]);
  const options = ids.flatMap((id,i) => [
    {id:'diagnosis-'+id,label:labels[i],detail:'ข้อวินิจฉัย'},
    {id:'evidence-'+id,label:evidence[i],detail:'ข้อมูลสนับสนุน'},
  ]);
  options.push({id:'evidence-abdominal', label:'ปวดท้อง คลื่นไส้ มีผื่นคัน',detail:'ข้อมูลสนับสนุน'},
    {id:'evidence-secretions',label:'คัดจมูก ปวดศีรษะ มีเสมหะมากขึ้น',detail:'ข้อมูลสนับสนุน'});
  const care = ['monitoring','oxygen','diuresis','labs'];
  const careSlots = (second ? [1,0,2,3] : [0,1,2,3]).map(i => (
    {id:'care-'+ids[i],label:labels[i],expected:'care-'+care[i]}
  ));
  return [
    {id:'DIAGNOSIS',kind:'decision',phase:'03 · NURSING DIAGNOSIS',title:'จัดลำดับปัญหาและจับคู่หลักฐาน',
      description:'ลากการ์ดลงช่อง หรือแตะการ์ดตามลำดับข้อวินิจฉัยและข้อมูลสนับสนุน ดูผลตรวจซ้ำได้ในแฟ้ม',
      hint:'ดูข้อมูลหัวใจ การหายใจ น้ำเกิน และเกลือแร่ในแฟ้มตามลำดับ',chartFinding:'diagnosis',
      decision:{presentation:'bedside-clipboard',answerMode:'drag-slot',ordered:false,slots,
        options:[4,6,0,2,5,1,8,3,9,7].map(i => options[i]),expected:slots.map(s=>s.expected),
        explanation:'ทบทวนลำดับและหลักฐานในแฟ้ม แล้วแตะคำตอบที่ต้องการแก้',
        success:'จับคู่ข้อมูลสนับสนุนครบทั้ง 4 ปัญหาแล้ว'}},
    {id:'NURSING_INTERVENTION',kind:'decision',phase:'04 · NURSING CARE',title:'วางแผนการพยาบาล',
      description:'จับคู่การดูแลกับข้อวินิจฉัยทั้ง 4 ข้อ',hint:'อ่านหัวข้อในแต่ละช่องก่อนเลือกการ์ด',chartFinding:'nursing-care',
      decision:{presentation:'bedside-clipboard',answerMode:'drag-slot',ordered:false,slots:careSlots,
        expected:careSlots.map(s=>s.expected),options:[
          {id:'care-labs',label:second?'ติดตาม ECG การให้สารน้ำ และผล Lab':'ติดตาม Electrolyte และประเมินการทำงานของไต',detail:'ผลตรวจ'},
          {id:'care-supine',label:second?'ติดตาม ECG จัดท่านอนราบยกปลายเท้าสูง':'จัดท่าศีรษะสูง 90° และประเมินอาการหอบ',detail:'การจัดท่า'},
          {id:'care-oxygen',label:'ออกซิเจนตามแผน จัดท่า Semi-Fowler ติดตาม SpO₂ และ RR',detail:'การหายใจ'},
          {id:'care-diuresis',label:'ดูแลยาขับปัสสาวะตามแผน บันทึก Intake และ Output',detail:'สมดุลสารน้ำ'},
          {id:'care-drinking',label:'ส่งเสริมให้ดื่มน้ำเพิ่มและบันทึก I/O',detail:'สมดุลสารน้ำ'},
          {id:'care-monitoring',label:second?'ติดตาม ECG และรายงานเมื่อ HR สูงต่อเนื่อง':'ติดตาม ECG, BP, HR, MAP และ capillary refill',detail:'ระบบไหลเวียน'},
        ],explanation:'ตรวจอีกครั้งว่ากิจกรรมตรงกับปัญหาในแต่ละช่องหรือยัง',success:'บันทึกแผนการพยาบาลครบ 4 ข้อแล้ว'}},
  ];
}

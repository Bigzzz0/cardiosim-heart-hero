import test from 'node:test';
import assert from 'node:assert/strict';
import { PRETEST_QUESTIONS } from '../../data/preTestData';
import { POSTTEST_QUESTIONS } from '../../data/postTestData';
import { carePlan } from '../cases/carePlan';

// Supplied DOCX (20 12 69), OOXML P6–12 and P23–29.
// Strip only the displayed question/choice numbering and join key with reason.
const suppliedQuestion2 = [
  {
    "id": 2,
    "question": "ผู้ป่วยชายอายุ 65 ปี มีประวัติเป็นภาวะหัวใจล้มเหลวเรื้อรัง เข้ารับการรักษาด้วยอาการเหนื่อยง่าย อ่อนเพลีย ปัสสาวะลดลง และมีอาการบวมบริเวณเท้าและขาทั้งสองข้างมากขึ้นในช่วง 3 วันที่ผ่านมา จากการประเมินพบว่า BP 90/60 mmHg, HR 112 ครั้ง/นาที, Capillary refill time 4 วินาที และปัสสาวะออก 20 mL/hr กลไกการชดเชยใดเป็นสาเหตุสำคัญที่ทำให้ผู้ป่วยเกิดการคั่งของน้ำและโซเดียมในร่างกาย",
    "options": [
      {
        "key": "ก",
        "text": "ไตได้รับเลือดลดลง กระตุ้น RAAS และ ADH ทำให้ร่างกายดูดกลับน้ำและโซเดียมเพิ่มขึ้น"
      },
      {
        "key": "ข",
        "text": "ไตได้รับเลือดเพิ่มขึ้น กระตุ้นการขับน้ำและโซเดียมออกจากร่างกายมากขึ้น"
      },
      {
        "key": "ค",
        "text": "ระบบประสาทซิมพาเทติกถูกยับยั้ง ทำให้อัตราการเต้นของหัวใจลดลง"
      },
      {
        "key": "ง",
        "text": "หลอดเลือดส่วนปลายขยายตัว ทำให้ความต้านทานหลอดเลือดลดลง"
      }
    ],
    "correctAnswer": "ก",
    "explanation": "เฉลย: ก. เหตุผล: เมื่อหัวใจสูบฉีดเลือดได้ลดลง ส่งผลให้เลือดไปเลี้ยงไตลดลง กระตุ้นระบบ RAAS และ ADH ทำให้ไตดูดกลับน้ำและโซเดียมเพิ่มขึ้น เกิดการคั่งของน้ำในร่างกายและนำไปสู่อาการบวม"
  },
  {
    "id": 2,
    "question": "ผู้ป่วยหญิงอายุ 68 ปี มีประวัติเป็นภาวะหัวใจล้มเหลวเรื้อรัง มีอาการเหนื่อยง่าย อ่อนเพลีย ปัสสาวะลดลง และมีอาการบวมบริเวณข้อเท้าทั้งสองข้างมากขึ้นในช่วง 3 วันที่ผ่านมา จากการประเมินพบว่า BP 92/60 mmHg, HR 110 ครั้ง/นาที, Capillary refill time 4 วินาที และปัสสาวะออก 25 mL/hr กลไกการชดเชยใดเป็นสาเหตุสำคัญที่ทำให้ผู้ป่วยเกิดการคั่งของน้ำและโซเดียมในร่างกาย",
    "options": [
      {
        "key": "ก",
        "text": "ระบบประสาทซิมพาเทติกถูกกระตุ้น ทำให้หลอดเลือดส่วนปลายขยายตัว"
      },
      {
        "key": "ข",
        "text": "ไตได้รับเลือดลดลง กระตุ้น RAAS และ ADH ทำให้ไตดูดกลับน้ำและโซเดียมเพิ่มขึ้น"
      },
      {
        "key": "ค",
        "text": "ไตได้รับเลือดเพิ่มขึ้น กระตุ้นการขับน้ำและโซเดียมออกจากร่างกายมากขึ้น"
      },
      {
        "key": "ง",
        "text": "ระบบประสาทซิมพาเทติกถูกยับยั้ง ทำให้อัตราการเต้นของหัวใจลดลง"
      }
    ],
    "correctAnswer": "ข",
    "explanation": "เฉลย: ข. เหตุผล: เมื่อหัวใจสูบฉีดเลือดได้ลดลง ส่งผลให้เลือดไปเลี้ยงไตลดลง กระตุ้นระบบ RAAS และ ADH ทำให้ไตดูดกลับน้ำและโซเดียมเพิ่มขึ้น ส่งผลให้เกิดการคั่งของน้ำในร่างกายและมีอาการบวมบริเวณข้อเท้าทั้งสองข้าง"
  }
];
const expectedKeys = [["ง","ก","ค","ข","ค","ข","ก","ก","ข","ก"],["ก","ข","ข","ง","ค","ง","ข","ค","ก","ง"]];

for (const [index, bank] of [PRETEST_QUESTIONS, POSTTEST_QUESTIONS].entries()) {
  const name = index === 0 ? 'Pre-test' : 'Post-test';
  test(name + ' question 2 preserves the supplied scenario, choices, key and reason', () => {
    assert.deepEqual(bank.find(q => q.id === 2), suppliedQuestion2[index]);
  });
  test(name + ' retains all 10 question IDs and unaffected answer keys', () => {
    assert.equal(bank.length, 10);
    assert.deepEqual(bank.map(q => q.id), Array.from({ length: 10 }, (_, i) => i + 1));
    assert.deepEqual(bank.map(q => q.correctAnswer), expectedKeys[index]);
  });
}

test('Case 2 diagnosis and care slots display output before gas and preserve identity mappings', () => {
  const [diagnosis, intervention] = carePlan(true);
  const dx = diagnosis.decision!;
  const care = intervention.decision!;
  const identities = ['output', 'gas', 'fluid', 'electrolyte'];
  const labels = ['Decreased Cardiac Output', 'Impaired Gas Exchange', 'Excess Fluid Volume', 'Electrolyte Imbalance'];
  const activities = ['monitoring', 'oxygen', 'diuresis', 'labs'];
  const evidence = [
    'ชีพจรไม่สม่ำเสมอ ECG พบ AF with RVR และใจสั่น',
    'SpO₂ 90% หอบเหนื่อย ใช้กล้ามเนื้อช่วยหายใจ',
    'ขาบวมกดบุ๋ม 2+ มี fine crackles นอนราบไม่ได้',
    'หัวใจเต้นผิดจังหวะ K⁺ 3.2 และ Na⁺ 133 mEq/L',
  ];
  assert.equal(dx.slots?.length, 8);
  assert.equal(care.slots?.length, 4);
  identities.forEach((id, i) => {
    assert.deepEqual(dx.slots!.slice(i * 2, i * 2 + 2).map(s => [s.id, s.expected]), [
      ['diagnosis-' + (i + 1), 'diagnosis-' + id],
      ['evidence-' + (i + 1), 'evidence-' + id],
    ]);
    assert.equal(dx.options.find(o => o.id === 'diagnosis-' + id)?.label, labels[i]);
    assert.equal(dx.options.find(o => o.id === 'evidence-' + id)?.label, evidence[i]);
    assert.deepEqual(care.slots![i], { id: 'care-' + id, label: labels[i], expected: 'care-' + activities[i] });
    assert.ok(care.options.some(o => o.id === care.slots![i].expected));
  });
  assert.deepEqual(dx.expected, dx.slots!.map(s => s.expected));
  assert.deepEqual(care.expected, care.slots!.map(s => s.expected));
});

test('Case 1 retains its existing diagnosis and care order and risk label', () => {
  const [diagnosis, intervention] = carePlan(false);
  assert.deepEqual(diagnosis.decision!.expected, [
    'diagnosis-output', 'evidence-output', 'diagnosis-gas', 'evidence-gas',
    'diagnosis-fluid', 'evidence-fluid', 'diagnosis-electrolyte', 'evidence-electrolyte',
  ]);
  assert.deepEqual(intervention.decision!.slots!.map(s => [s.id, s.expected]), [
    ['care-output', 'care-monitoring'], ['care-gas', 'care-oxygen'],
    ['care-fluid', 'care-diuresis'], ['care-electrolyte', 'care-labs'],
  ]);
  assert.equal(intervention.decision!.slots![3].label, 'Risk for Electrolyte Imbalance');
});

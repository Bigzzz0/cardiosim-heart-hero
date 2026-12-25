import type { QuizQuestion } from '../types/game';
import { PRETEST_QUESTIONS } from './preTestData';
import { POSTTEST_QUESTIONS } from './postTestData';
import { instruments } from './confidence';

export const LEGACY_KNOWLEDGE_VERSION = 'final-1';
export type KnowledgeVersion = typeof LEGACY_KNOWLEDGE_VERSION | typeof instruments.knowledge;

// Absent metadata identifies the original bank. Unknown values must never
// silently select a key for a different instrument.
export function resolveKnowledgeVersion(version: unknown): KnowledgeVersion | null {
  if (version === undefined || version === LEGACY_KNOWLEDGE_VERSION) return LEGACY_KNOWLEDGE_VERSION;
  return version === instruments.knowledge ? instruments.knowledge : null;
}

// Original Q2 definitions copied from git 703ef9b. The other 18 questions are shared.
const legacyQuestion2: Record<'pre' | 'post', QuizQuestion> = {
  pre: {
  "id": 2,
  "question": "ผู้ป่วยชายอายุ 68 ปี มีประวัติโรคกล้ามเนื้อหัวใจขาดเลือดเฉียบพลัน มาโรงพยาบาลด้วยอาการหอบเหนื่อยเมื่อปฏิบัติกิจวัตรประจำวันเบาๆ (เช่น ทำงานบ้าน ทำความสะอาดร่างกาย) นอนราบไม่ได้ต้องหนุนหมอนสูง (Orthopnea) และสะดุ้งตื่นมาหอบเหนื่อยกลางคืน (PND) แต่ไม่มีอาการเหนื่อยขณะพัก จากข้อมูลข้างต้น อาการของผู้ป่วยจัดอยู่ในภาวะหัวใจล้มเหลวระดับใดตาม NYHA Functional Classification",
  "options": [
    {
      "key": "ก",
      "text": "NYHA Class I"
    },
    {
      "key": "ข",
      "text": "NYHA Class II"
    },
    {
      "key": "ค",
      "text": "NYHA Class III"
    },
    {
      "key": "ง",
      "text": "NYHA Class IV"
    }
  ],
  "correctAnswer": "ค",
  "explanation": "เฉลย: ค. NYHA Class III คำอธิบาย: NYHA Class III คือ ผู้ป่วยมีข้อจำกัดในการทำกิจกรรมอย่างมาก (Marked limitation of physical activity) รู้สึกสบายขณะพัก แต่การทำกิจกรรม น้อยกว่าปกติ/กิจวัตรประจำวันเบาๆ ทำให้เกิดอาการเหนื่อย หอบ หรือมี Orthopnea/PND"
},
  post: {
  "id": 2,
  "question": "ผู้ป่วยหญิงอายุ 74 ปี มีประวัติโรคกล้ามเนื้อหัวใจขาดเลือดเฉียบพลัน มาโรงพยาบาลด้วยอาการหอบเหนื่อยเมื่อปฏิบัติกิจวัตรประจำวันเบาๆ (เช่น ทำงานบ้าน ทำความสะอาดร่างกาย) นอนราบไม่ได้ต้องหนุนหมอนสูง (Orthopnea) และสะดุ้งตื่นมาหอบเหนื่อยกลางคืน (PND) แต่ไม่มีอาการเหนื่อยขณะพัก จากข้อมูลข้างต้น อาการของผู้ป่วยจัดอยู่ในภาวะหัวใจล้มเหลวระดับใดตาม NYHA Functional Classification",
  "options": [
    {
      "key": "ก",
      "text": "NYHA Class II"
    },
    {
      "key": "ข",
      "text": "NYHA Class III"
    },
    {
      "key": "ค",
      "text": "NYHA Class IV"
    },
    {
      "key": "ง",
      "text": "NYHA Class I"
    }
  ],
  "correctAnswer": "ข",
  "explanation": "เฉลย: ข. NYHA Class III คำอธิบาย: NYHA Class III คือ ผู้ป่วยมีข้อจำกัดในการทำกิจกรรมอย่างมาก (Marked limitation of physical activity) รู้สึกสบายขณะพัก แต่การทำกิจกรรม น้อยกว่าปกติ/กิจวัตรประจำวันเบาๆ ทำให้เกิดอาการเหนื่อย หอบ หรือมี Orthopnea/PND"
},
};
const legacyBanks = {
  pre: PRETEST_QUESTIONS.map(q => q.id === 2 ? legacyQuestion2.pre : q),
  post: POSTTEST_QUESTIONS.map(q => q.id === 2 ? legacyQuestion2.post : q),
};

export function knowledgeQuestions(kind: 'pre' | 'post', version: unknown): QuizQuestion[] | null {
  const resolved = resolveKnowledgeVersion(version);
  if (!resolved) return null;
  if (resolved === LEGACY_KNOWLEDGE_VERSION) return legacyBanks[kind];
  return kind === 'pre' ? PRETEST_QUESTIONS : POSTTEST_QUESTIONS;
}

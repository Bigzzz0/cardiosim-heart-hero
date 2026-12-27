// Small, allowlisted XLSX reports. Text is always inline text, never a formula.
import { strToU8, zipSync } from 'fflate';

export const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relations = 'http://schemas.openxmlformats.org/package/2006/relationships';
const types = 'http://schemas.openxmlformats.org/package/2006/content-types';
const xml = body => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + body;
const neutralized = value => {
  const text = String(value);
  return /^\s*[=+\-@]|^[\t\r]/.test(text) ? "'" + text : text;
};
const escaped = value => neutralized(value).replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]);
const column = index => {
  let result = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result;
  return result;
};

function workbook(sheets, { level = 3 } = {}) {
  const entries = {};
  const add = (name, body) => { entries[name] = strToU8(xml(body)); };
  const each = fn => sheets.map((sheet, i) => fn(sheet, i + 1)).join('');
  add('[Content_Types].xml', `<Types xmlns="${types}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${each((_, i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)}</Types>`);
  add('_rels/.rels', `<Relationships xmlns="${relations}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  add('xl/workbook.xml', `<workbook xmlns="${spreadsheet}" xmlns:r="${office}"><sheets>${each(({ name }, i) => `<sheet name="${escaped(name)}" sheetId="${i}" r:id="rId${i}"/>`)}</sheets></workbook>`);
  add('xl/_rels/workbook.xml.rels', `<Relationships xmlns="${relations}">${each((_, i) => `<Relationship Id="rId${i}" Type="${office}/worksheet" Target="worksheets/sheet${i}.xml"/>`)}</Relationships>`);
  sheets.forEach(({ rows }, i) => {
    const widths = rows[0].map((header, j) => Math.min(40, Math.max(14, header.length + 4,
      ...rows.slice(1, 51).map(row => String(row[j] ?? '').length + 2))));
    const columns = widths.map((width, j) => `<col min="${j + 1}" max="${j + 1}" width="${width}" customWidth="1"/>`).join('');
    const data = rows.map((row, j) => `<row r="${j + 1}">${row.map((value, k) => {
      if (value == null) return '';
      const ref = column(k) + (j + 1);
      return typeof value === 'number' && Number.isFinite(value) ? `<c r="${ref}"><v>${value}</v></c>`
        : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escaped(value)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const range = 'A1:' + column(rows[0].length - 1) + rows.length;
    add(`xl/worksheets/sheet${i + 1}.xml`, `<worksheet xmlns="${spreadsheet}"><dimension ref="${range}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${data}</sheetData><autoFilter ref="${range}"/></worksheet>`);
  });
  return zipSync(entries, { level });
}

const statusNames = { active: 'กำลังฝึก', idle: 'ค้างเกิน 3 วัน', finished: 'จบรอบแล้ว', unsynced: 'ยังไม่ซิงก์ความคืบหน้า' };
const stepNames = { pre: 'ทดสอบก่อนเรียน', before: 'ประเมินก่อนเรียน', lessons: 'บทเรียน', cases: 'ฝึกในเกม', report: 'สรุปผลเคส',
  post: 'ทดสอบหลังเรียน', after: 'ประเมินหลังเรียน', survey: 'แบบสอบถาม', results: 'สรุปผล' };
const group = type => type === 'kku' ? 'KKU Mail' : 'Gmail';
const field = (label, key) => [label, key];
// Classify using the recorded submission for each instrument; a full set of answers can still be a draft.
const answerGroups = [
  ['ก่อนเรียน', 'preAnswers', 'pre'], ['หลังเรียน', 'postAnswers', 'post'],
  ['ความมั่นใจก่อน', 'confidenceBefore', 'before'], ['ความมั่นใจหลัง', 'confidenceAfter', 'after'],
  ['ความพึงพอใจ', 'surveyScores', 'survey'],
];

// One row per saved round. Only numeric fields enter Data, with missing cells left blank.
export function buildResearchWorkbook(rows, options) {
  const fields = [
    ['participant', 'รหัสผู้เล่นภายในไฟล์นี้เท่านั้น ห้ามใช้จับคู่ข้ามไฟล์'],
    ['sequence_no', 'ลำดับรอบที่มีข้อมูลบันทึกภายในช่วงที่เลือก เรียงตามการซิงก์ครั้งแรก'],
    ['sync_day', 'วันที่ซิงก์รอบครั้งแรกตามเวลาไทย YYYYMMDD'],
    ['finished', 'ถึงหน้าสรุปผลแล้ว 1 = ใช่, 0 = ยัง'],
    ['pre', 'คะแนนก่อนเรียน 0–10'], ['post', 'คะแนนหลังเรียน 0–10'], ['gain', 'หลังเรียนลบก่อนเรียน'],
    ['conf_pre', 'ความมั่นใจก่อนเรียน เฉลี่ยครบ 17 ข้อ 0–10'],
    ['conf_post', 'ความมั่นใจหลังเรียน เฉลี่ยครบ 17 ข้อ 0–10'],
    ['conf_gain', 'ความมั่นใจหลังเรียนลบก่อนเรียน'],
    ['satisfaction', 'ความพึงพอใจ เฉลี่ยครบ 10 ข้อ 1–5'],
    ['case_1', 'คะแนนฝึกเคส 1 เต็ม 100'], ['case_2', 'คะแนนฝึกเคส 2 เต็ม 100'],
  ];
  const items = [];
  for (const [label, key, step] of answerGroups) {
    const quiz = step === 'pre' || step === 'post';
    const scale = quiz ? '1=ก 2=ข 3=ค 4=ง' : step === 'survey' ? '1–5' : '0–10';
    for (let i = 1; i <= (key.startsWith('confidence') ? 17 : 10); i++) {
      fields.push([step + '_' + i, label + ' ข้อ ' + i + ' (' + scale + ')']);
      items.push({ step, key, item: step === 'survey' ? 'q' + i : i, quiz });
    }
  }
  const diff = (post, pre) => post == null || pre == null ? null : post - pre;
  const data = rows.map(({ participant, sequence, day, payload, beforeMean, afterMean, satisfaction }) => {
    const d = JSON.parse(payload);
    const sent = new Set(Array.isArray(d.sent) ? d.sent : []);
    const pre = sent.has('pre') ? d.preScore : null;
    const post = sent.has('post') ? d.postScore : null;
    return [participant, sequence, Number(day.replaceAll('-', '')), Number(d.step === 'results'),
      pre, post, diff(post, pre), beforeMean, afterMean, diff(afterMean, beforeMean), satisfaction,
      ...['case-01', 'case-02'].map(id => d.cases?.find(c => c.caseId === id)?.score),
      ...items.map(({ step, key, item, quiz }) => {
        const value = sent.has(step) ? d[key]?.[item] : null;
        return quiz ? ({ ก: 1, ข: 2, ค: 3, ง: 4 })[value] : value;
      })];
  });
  return workbook([
    { name: 'Data', rows: [fields.map(([key]) => key), ...data] },
    { name: 'Codebook', rows: [['ตัวแปร', 'คำอธิบาย · ช่องว่างหมายถึงไม่มีข้อมูลหรือยังไม่ส่ง'], ...fields] },
  ], options);
}

export function buildAdminWorkbook(report, detail, options) {
  if (!detail) return workbook([{ name: 'ผู้เล่น', rows: [
    ['อีเมล', 'ประเภทบัญชี', 'รอบการเล่น', 'เหตุการณ์', 'ครั้งที่พลาด', 'อัปเดตล่าสุด (UTC)',
      'สถานะรอบล่าสุด', 'ขั้นล่าสุด', 'ก่อนเรียน (เต็ม 10)', 'หลังเรียน (เต็ม 10)', 'เคส 1 (เต็ม 100)', 'เคส 2 (เต็ม 100)'],
    ...report.players.map(p => [p.email, group(p.accountType), p.roundCount, p.eventCount, p.mistakeCount, p.updatedAt,
      statusNames[p.status] ?? null, stepNames[p.step] ?? p.step ?? null, p.pre ?? null, p.post ?? null, p.case1 ?? null, p.case2 ?? null]),
  ] }], options);
  const { email, accountType, rounds, caseVisits } = report.player;
  const visits = new Map(caseVisits.map(v => [JSON.stringify([v.roundId, v.caseId]), v]));
  const cases = ['case-01', 'case-02'];
  const roundFields = [
    field('คะแนนก่อนเรียน (เต็ม 10)', 'preScore'), field('คะแนนหลังเรียน (เต็ม 10)', 'postScore'),
    field('เวลารวม (วินาที)', 'totalTimeSeconds'), field('ขั้นตอนล่าสุด', 'step'),
    field('เริ่ม (UTC)', 'createdAt'), field('จบ (UTC)', 'completedAt'),
  ];
  const prefix = ['อีเมล', 'รอบที่'];
  return workbook([
    { name: 'รอบการเล่น', rows: [
      [...prefix, 'ประเภทบัญชี', 'สถานะข้อมูล', 'อัปเดตล่าสุด (UTC)', ...roundFields.map(([header]) => header),
        'เหตุการณ์ที่ซิงก์ (ครั้ง)', 'พลาดจากเหตุการณ์ที่ซิงก์ (ครั้ง)',
        'รุ่นแบบทดสอบความรู้', 'รุ่นแบบประเมินความมั่นใจ', 'รุ่นแบบประเมินความพึงพอใจ',
        ...cases.flatMap((_, i) => [`เคส ${i + 1}: ครั้งที่เข้าเคสที่ระบุได้จากเหตุการณ์ซิงก์`, `เคส ${i + 1}: เหตุการณ์ซิงก์ที่ไม่ระบุครั้งที่เข้า`]),
        'จำนวนบทที่บันทึกว่าทบทวนแล้ว', 'หมายเลขบทที่บันทึกว่าทบทวนแล้ว'],
      ...rounds.map(({ roundId, roundNumber, lastActivityAt, eventCount, mistakeCount, data }) => [email, roundNumber, group(accountType),
        data ? 'มีข้อมูลการฝึก' : 'มีเฉพาะเหตุการณ์', lastActivityAt, ...roundFields.map(([, key]) => data?.[key]), eventCount, mistakeCount,
        // The original snapshot's version identifies the knowledge test only.
        data?.version, data?.instrumentVersions?.confidence, data?.instrumentVersions?.satisfaction,
        ...cases.flatMap(caseId => {
          const row = visits.get(JSON.stringify([roundId, caseId]));
          return [row?.identifiedVisits ?? 0, row?.unidentifiedEvents ?? 0];
        }),
        // Only a saved course snapshot can establish zero reviewed lessons. List numbers, not click order.
        data?.reviewed?.length, data?.reviewed?.length ? [...data.reviewed].sort((a, b) => a - b).join(', ') : null]),
    ] },
    { name: 'ผลเคส', rows: [
      [...prefix, 'เคส', 'คะแนนจำลอง', 'การกระทำในผลเคส (ครั้ง)', 'นับผิดในผลเคส (ครั้ง)', 'คำใบ้', 'เวลา (วินาที)', 'จบ (UTC)'],
      ...rounds.flatMap(r => (r.data?.cases ?? []).map(c => [email, r.roundNumber, c.caseId === 'case-01' ? 'เคส 1' : 'เคส 2',
        c.score, c.attempts, c.mistakes, c.hints, c.durationMs / 1000, c.completedAt])),
    ] },
    { name: 'คำตอบ', rows: [
      [...prefix, 'แบบประเมิน', 'ข้อ', 'คำตอบ', 'สถานะการส่งแบบประเมิน'],
      ...rounds.flatMap(r => answerGroups.flatMap(([label, key, step]) =>
        Object.entries(r.data?.[key] ?? {}).map(([item, answer]) => [email, r.roundNumber, label, Number(item.replace(/^q/, '')), answer,
          r.data.sent.includes(step) ? 'ส่งแล้ว' : 'ยังไม่มีบันทึกการส่ง']))),
    ] },
  ], options);
}

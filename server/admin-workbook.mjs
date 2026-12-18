// Small, allowlisted XLSX reports. Text is always inline text, never a formula.
import { strToU8, zipSync } from 'fflate';

export const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relations = 'http://schemas.openxmlformats.org/package/2006/relationships';
const types = 'http://schemas.openxmlformats.org/package/2006/content-types';
const xml = body => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + body;
const escaped = value => String(value).replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]);
const column = index => {
  let result = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result;
  return result;
};

function workbook(sheets) {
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
  return zipSync(entries, { level: 3 });
}

const group = type => type === 'kku' ? 'KKU Mail' : 'Gmail';
const field = (label, key) => [label, key];
// Classify using the recorded submission for each instrument; a full set of answers can still be a draft.
const answerGroups = [
  ['ก่อนเรียน', 'preAnswers', 'pre'], ['หลังเรียน', 'postAnswers', 'post'],
  ['ความมั่นใจก่อน', 'confidenceBefore', 'before'], ['ความมั่นใจหลัง', 'confidenceAfter', 'after'],
  ['ความพึงพอใจ', 'surveyScores', 'survey'],
];

export function buildAdminWorkbook(report, detail) {
  if (!detail) return workbook([{ name: 'ผู้เล่น', rows: [
    ['อีเมล', 'ประเภทบัญชี', 'รอบการเล่น', 'เหตุการณ์', 'ครั้งที่พลาด', 'อัปเดตล่าสุด (UTC)'],
    ...report.players.map(p => [p.email, group(p.accountType), p.roundCount, p.eventCount, p.mistakeCount, p.updatedAt]),
  ] }]);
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
  ]);
}

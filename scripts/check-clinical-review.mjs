import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const snapshot = JSON.parse(readFileSync('docs/clinical-review/content-snapshot.json', 'utf8'));
assert.equal(snapshot.status, 'pending-expert-review');
assert.equal(snapshot.sourceHashNormalization, 'utf8-lf');
assert.equal(snapshot.questions.length, 20);
assert.equal(snapshot.cases.length, 2);
assert.equal(snapshot.findings.length, 12);
assert.equal(snapshot.knowledgeTopics.length, 6);
assert(snapshot.knowledgeTopics.every(topic => topic.reviewStatus === 'pending'));
for (const { file, sha256 } of snapshot.sourceFiles) {
  assert.equal(createHash('sha256').update(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex'), sha256, `Clinical review snapshot is stale: ${file}`);
}
for (const question of snapshot.questions) {
  assert.equal(question.reviewStatus, 'pending');
  assert(question.options.some(option => option.key === question.correctAnswer), `Missing current key for ${question.reviewId}`);
}
for (const finding of snapshot.findings) {
  assert.equal(finding.status, 'pending');
  assert(finding.locations.length > 0);
  for (const location of finding.locations) assert(readFileSync(location.file, 'utf8').split('\n')[location.line - 1]?.includes(location.anchor), `Review location moved: ${finding.id}`);
}
assert(snapshot.cases.every(c => c.gradable));
assert.equal(snapshot.cases[1].missions.find(m=>m.id==='EMERGENCY_TREATMENT').gradable,false);
for(const [mission,field] of [['MEDICATION','side-effect']]){
  const activity=snapshot.cases[0].missions.find(m=>m.id===mission).activity;
  assert.equal(activity.fields.find(f=>f.id===field).assessmentMode,'record-only');
  assert(!Object.hasOwn(activity.expectedResponses,field));
}
// Team reflection explicitly approves magnitude + direction for calculation;
// keep that software contract distinct from still-pending clinical approval.
const fluid1 = snapshot.cases[0].missions.find(m=>m.id==='IO_BALANCE').activity;
assert.equal(fluid1.calculation.expectedResponses['balance-total'], '1900');
assert.equal(fluid1.calculation.direction, 'negative');
assert.notEqual(fluid1.fields.find(f=>f.id==='balance-total').assessmentMode, 'record-only');
const fluid2 = snapshot.cases[1].missions.find(m=>m.id==='IO_BALANCE').activity;
assert.equal(fluid2.calculation.expectedResponses['balance-total'], '700');
assert.equal(fluid2.calculation.direction, 'positive');
assert.deepEqual(snapshot.cases[1].initialVitals, { hr:144,bpSystolic:148,bpDiastolic:88,rr:26,spo2:90 }, 'Case 2 admission vitals must match the revised scenario');
const csv = readFileSync('docs/clinical-review/review-checklist.csv', 'utf8');
assert(csv.startsWith('\ufeff'), 'Checklist must preserve Thai text in spreadsheet applications');
assert.equal(csv.trim().split(/\r?\n/).length, 41, 'Expected header and 40 review rows');
console.log(`PASS: ${snapshot.sourceFiles.length} source hashes, 2 cases, 20 questions, 6 topics and 40 checklist rows. Snapshot status remains pending expert review.`);

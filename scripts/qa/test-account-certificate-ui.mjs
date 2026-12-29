// Synthetic loopback fixture; never connects to deployed hosts or existing profiles.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const dir = 'tmp/skills/deployment-qa-2026-12-29';
const html = dir + '/certificate-ui.html', fixture = dir + '/certificate-ui.tsx';
execFileSync('git', ['check-ignore', '--', html, fixture]);
await mkdir(dir, { recursive: true });
await writeFile(html, '<div id="root"></div><script type="module" src="/ONE"></script>'.replace('ONE', fixture));
await writeFile(fixture, `
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CertificateModal} from '/src/components/common/CertificateModal';
import {RoundSummary} from '/src/backend/BackendEntry';
import {requestCertificateReceipt} from '/src/backend/certificateReceipt';
import {start} from '/src/course/session';
import {knowledgeQuestions} from '/src/data/knowledgeVersions';
const initial = start({studentId:'cardiosim-account:google:synthetic', name:'Synthetic Profile'});
initial.id='synthetic-round'; initial.step='results';
initial.sent=Object.fromEntries(['pre','post','before','after','survey'].map(s=>[s,'2026-12-29T05:00:00.000Z']));
for(const s of ['pre','post']) initial.telemetry[s+'TestAnswers']=Object.fromEntries(knowledgeQuestions(s,initial.versions.knowledge).map(q=>[q.id,q.options[0].key]));
initial.telemetry.preTestScore=0; initial.telemetry.postTestScore=10;
initial.telemetry.confidenceBefore=initial.telemetry.confidenceAfter=Object.fromEntries(Array.from({length:17},(_,i)=>[i+1,5]));
initial.telemetry.surveyScores=Object.fromEntries(Array.from({length:10},(_,i)=>['q'+(i+1),5]));
initial.telemetry.caseResults=Object.fromEntries(['case-01','case-02'].map(caseId=>[caseId,{caseId,completedAt:'2026-12-29T05:00:00.000Z',durationMs:6000,attempts:1,mistakes:0,hints:0,findings:[],clinicalStatus:'simulation',scoreStatus:'demo',demoScore:100}]));
const remote=await (await fetch('/api/cardiosim/v1/progress')).json();
initial.certificate=remote.certificate;
function Fixture(){
 const [round,setRound]=useState(initial); const [loading,setLoading]=useState(true);
 return <><button onClick={()=>setLoading(false)}>Finish loading</button>
 <button onClick={()=>setRound(r=>({...r,telemetry:{...r.telemetry,student:{...r.telemetry.student,name:'Edited Profile'}}}))}>Edit profile</button>
 <RoundSummary round={round} loading={loading}/>
 <CertificateModal round={round} name={round.telemetry.student.name} saved={true} issue={async (_,name)=>{
 const certificate=await requestCertificateReceipt('google:synthetic',round.id,name,new AbortController().signal);
 setRound(r=>({...r,certificate}));}}/></>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`);
const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch();
  let receipt, calls = 0;
  const errors = [];
  async function fresh() {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    await context.route('**/api/cardiosim/v1/**', async route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { certificate: receipt } });
      calls++;
      if (calls === 1) return route.fulfill({ status: 500, json: { error: 'synthetic_failure' } });
      receipt ??= { roundId: 'synthetic-round', name: 'Synthetic Profile', email: 'synthetic@example.test', issuedAt: '2026-12-29T05:00:00.000Z' };
      return route.fulfill({ json: { certificate: receipt } });
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/' + html);
    await page.getByText('กำลังโหลดคะแนนและความคืบหน้า…').waitFor();
    assert.equal(await page.locator('.be-summary dl').count(), 0);
    await page.getByText('Finish loading', { exact: true }).click();
    await page.getByText('0/10', { exact: true }).waitFor();
    return { context, page };
  }
  let { context, page } = await fresh();
  await page.getByRole('button', { name: 'รับเกียรติบัตร', exact: true }).click();
  await page.locator('[data-name-confirm]').click();
  await page.getByRole('alert').filter({ hasText: 'ยังยืนยันการออก' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'พิมพ์ / บันทึก PDF' }).count(), 0);
  await page.locator('[data-name-confirm]').click();
  await page.getByRole('button', { name: 'พิมพ์ / บันทึก PDF' }).waitFor();
  await page.getByRole('button', { name: 'ปิด', exact: true }).click();
  await page.getByText('Edit profile', { exact: true }).click();
  await page.getByRole('button', { name: 'พิมพ์เกียรติบัตรอีกครั้ง' }).click();
  assert.equal(await page.locator('#certificate-canvas strong').innerText(), receipt.name);
  await context.close();
  ({ context, page } = await fresh());
  await page.getByRole('button', { name: 'พิมพ์เกียรติบัตรอีกครั้ง' }).click();
  await page.getByRole('button', { name: 'พิมพ์ / บันทึก PDF' }).waitFor();
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('#certificate-canvas strong').innerText(), receipt.name);
  assert.equal(await page.locator('#certificate-canvas .certificate-email').innerText(), receipt.email);
  assert.ok(await page.locator('#certificate-canvas .certificate-email').isVisible());
  assert.equal(calls, 2, 'reprint/fresh context never issues again');
  assert.deepEqual(errors, []);
  await context.close();
  console.log('PASS: isolated certificate failure/retry, frozen name/email, fresh-storage reprint, print media and loading/genuine zero');
} finally { await browser?.close(); await server.close(); }

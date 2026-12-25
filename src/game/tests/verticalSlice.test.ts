import {stageResults} from '../../course/stages';
import test from 'node:test';
import { starsFor } from '../systems/ScoreSystem';
import assert from 'node:assert/strict';
import { CaseEngine } from '../core/CaseEngine';
import { parseCheckpoint } from '../core/checkpoint';
import { validateCase } from '../core/validateCase';
import { verticalSlice } from '../cases/verticalSlice';
import { caseRegistry, getGameCase } from '../cases';
import { case02 } from '../cases/case02';

test('interaction preview is side-effect-free and reports the same target and outcome as the real drop', () => {
  const game = new CaseEngine(verticalSlice);
  game.next();
  game.selectTool('interview');

  const attemptsBeforePreview = game.score.data.attempts;
  game.beginToolDrag('interview');
  game.endToolDrag(null);
  assert.equal(game.score.data.attempts, attemptsBeforePreview, 'cancelling a drag outside the room is not an attempt');
  assert.equal(game.score.data.mistakeCount, 0, 'cancelling a drag outside the room is not a mistake');
  assert.equal(game.chart.length, 0, 'cancelling a drag does not reveal chart findings');
  game.selectTool('interview');
  game.useAt({x:-100,y:-100});
  assert.equal(game.score.data.attempts, attemptsBeforePreview);
  const feedbackBeforePreview = game.feedback;
  const logsBeforePreview = game.bus.logs.length;

  const validPreview = game.previewAt({ x: 550, y: 280 });
  assert.equal(validPreview.outcome, 'valid');
  assert.equal(validPreview.toolId, 'interview');
  assert.equal(validPreview.targetId, 'head');
  assert.equal(validPreview.objectiveId, 'history');
  assert.deepEqual(validPreview.point, { x: 550, y: 280 });
  const wrongPreview = game.previewAt(verticalSlice.hotspots.find(target => target.id === 'chest')!);
  assert.equal(wrongPreview.outcome, 'invalid');
  assert.equal(wrongPreview.targetId, 'chest');
  assert.ok(wrongPreview.reason);
  assert.equal(game.score.data.attempts, attemptsBeforePreview);
  assert.equal(game.bus.logs.length, logsBeforePreview);
  assert.equal(game.feedback, feedbackBeforePreview);

  game.interact('chest');
  const rejected = game.bus.logs.find(event => event.type === 'WRONG_ACTION');
  assert.equal(rejected?.interaction?.toolId, 'interview');
  assert.equal(rejected?.interaction?.targetId, 'chest');
  assert.equal(rejected?.interaction?.phase, 'rejected');
  assert.equal(game.score.data.mistakeCount, 1);

  game.beginToolDrag('interview');
  game.endToolDrag({ x: 550, y: 280 });
  const started = game.bus.logs.find(event => event.type === 'INTERACTION_STARTED');
  assert.equal(started?.interaction?.toolId, 'interview');
  assert.equal(started?.interaction?.targetId, 'head');
  assert.equal(started?.interaction?.phase, 'started');
  assert.equal(started?.interaction?.objectiveId, 'history');
  assert.equal(game.score.data.attempts, attemptsBeforePreview + 2, 'preview did not score; one rejected and one accepted action did');
  game.update(750);
  const completed = game.bus.logs.find(event => event.type === 'ASSESSMENT_RECORDED');
  assert.equal(completed?.interaction?.phase, 'completed');
  assert.equal(completed?.interaction?.message, verticalSlice.missions[1]?.objectives?.[0]?.feedback);
});

test('the storyboard missions share one room and support retry, confirm, emergency response and a full checkpoint round trip', () => {
  validateCase(verticalSlice);
  const {game,verifyRetries}=recordedJourney(verticalSlice);
  assert.equal(game.mission.current.id, 'CASE_INTRO');
  game.next();
  assert.equal(game.mission.current.id, 'PATIENT_INFORMATION');

  game.selectTool('interview'); game.interact('chest');
  assert.equal(game.score.data.mistakeCount, 1, 'wrong locations teach and allow retry');
  game.interact('head'); game.update(750);
  assert.equal(game.chart[0]?.id, 'history');
  assert.equal(game.next(),false,'Head contact alone must not bypass patient dialogue');
  for(const n of [1,3,5,6,7])game.askPatient('ask-'+n);
  game.next(); assert.equal(game.mission.current.id, 'ASSESSMENT');
  for (const [tool, target, duration] of [['stethoscope','chest',1550],['bp','arm',1150],['spo2','finger',950],['palpate','leg',1050]] as const) {
    game.selectTool(tool); game.interact(target); game.update(duration);
  }
  assert.equal(game.chart.length, 10);
  game.next(); assert.equal(game.mission.current.id, 'DIAGNOSIS');
  for (const name of ['DIAGNOSIS','NURSING_INTERVENTION']) {
    assert.equal(game.mission.current.id,name);
    const slots = game.mission.current.decision!.slots!;
    for (const slot of slots) game.chooseForSlot(slot.id,slot.expected);
    game.chooseForSlot(slots[0].id,slots[1].expected);
    assert.equal(game.confirmDecision(),false);
    game.chooseForSlot(slots[0].id,slots[0].expected);
    assert.equal(game.confirmDecision(),true); game.next();
  }
  assert.equal(game.mission.current.id,'MEDICATION');
  const attemptsBeforeMedication = game.score.data.attempts;
  game.setResponse('drug','Furosemide (Lasix)'); game.setResponse('dose','10'); game.setResponse('route','IV stat'); game.setResponse('side-effect','Hypotension'); game.setResponse('monitoring','BP, urine output, K⁺');
  assert.equal(game.completeActivityStep('step_label_check'),false,'equipment steps must be completed in the configured order');
  assert.equal(game.confirmActivity(),false,'confirmation waits for all seven preparation steps');
  const prepSteps = verticalSlice.missions.find(mission=>mission.id==='MEDICATION')?.activity?.steps ?? [];
  for (const step of prepSteps.slice(0,3)) {
    if(step.interaction && step.interaction.kind!=='syringe-withdrawal') for(const object of step.interaction.objects) game.performActivityStepAction(step.id,object.id,object.targetId);
    assert.equal(game.completeActivityStep(step.id),true);
  }
  const syringeStep = prepSteps[3];
  assert.equal(game.completeActivityStep(syringeStep.id),false,'the syringe action cannot be skipped by clicking its checklist row');
  assert.equal(game.placeActivityStepTool(syringeStep.id,'wrong-target'),false,'syringe must contact the configured ampoule target');
  assert.equal(game.placeActivityStepTool(syringeStep.id,'ampoule'),true);
  game.setActivityStepAmount(syringeStep.id,2);
  const syringeCheckpoint = parseCheckpoint(JSON.stringify(game.checkpoint()),verticalSlice);
  assert.equal(syringeCheckpoint?.activityStepProgress[syringeStep.id]?.amount,2,'withdrawal amount is preserved by checkpoints');
  const syringeResume = new CaseEngine(verticalSlice); syringeResume.restore(syringeCheckpoint!);
  assert.equal(syringeResume.activityStepProgress[syringeStep.id]?.toolPlaced,true,'placed syringe state resumes in the station');
  const legacySyringeCheckpoint = parseCheckpoint(JSON.stringify({ ...game.checkpoint(), activityStepProgress: undefined }),verticalSlice);
  assert.deepEqual(legacySyringeCheckpoint?.activitySteps,prepSteps.slice(0,3).map(step=>step.id),'older saves retain completed steps while restarting the current equipment action');
  assert.deepEqual(legacySyringeCheckpoint?.activityStepProgress,{});
  assert.equal(game.completeActivityStep(syringeStep.id),false,'an incorrect drawn volume can be rejected and retried');
  const attemptsBeforeCorrection = game.score.data.attempts;
  game.setActivityStepAmount(syringeStep.id,4);
  assert.equal(game.feedback.kind, 'info', 'Changing a rejected amount clears stale error feedback without grading the draft');
  assert.equal(game.score.data.attempts, attemptsBeforeCorrection, 'Editing the draft is not another attempt');
  assert(!game.activitySteps.includes(syringeStep.id), 'Correct draft amount still requires Confirm');
  assert.equal(game.completeActivityStep(syringeStep.id),true,'the configured volume completes the syringe action');
  for (const step of prepSteps.slice(4)) {
    if(step.interaction && step.interaction.kind!=='syringe-withdrawal') for(const object of step.interaction.objects) game.performActivityStepAction(step.id,object.id,object.targetId);
    assert.equal(game.completeActivityStep(step.id),true);
  }
  assert.equal(game.confirmActivity(),false,'incorrect medication data can be retried after preparation');
  game.setResponse('dose','40');
  assert.equal(game.canContinue,true); assert.equal(game.confirmActivity(),true,'the configured medication demo data can be confirmed');
  assert.equal(game.mission.current.id,'MEDICATION'); assert.equal(game.mission.decisionConfirmed,true);
  assert.equal(game.score.data.attempts,attemptsBeforeMedication+11,'tool placement, withdrawal retries, preparation actions, and both confirmations are recorded');
  game.next(); assert.equal(game.mission.current.id,'IO_BALANCE');
  game.setResponse('intake-total','1100'); game.setResponse('output-total','3000'); game.setResponse('balance-total','-1900'); game.setResponse('care','1247');
  game.placeActivityItem('iv-intake','output'); game.placeActivityItem('oral-intake','intake'); game.placeActivityItem('urine-output','output'); game.choose('positive'); assert.equal(game.confirmDecision(),false,'I/O placement and totals are checked on Confirm');
  game.placeActivityItem('iv-intake','intake');
  game.choose('negative'); game.setResponse('care','1234'); assert.equal(game.confirmDecision(),false);
  game.setResponse('care','1247'); game.setResponse('balance-total','-1500'); assert.equal(game.confirmDecision(),true); game.next();
  assert.equal(game.mission.current.id,'EMERGENCY_TRANSITION');
  assert.equal(game.emergency.alarm, true);
  game.update(5000);
  assert.equal(game.mission.current.id, 'ABC_ASSESSMENT');
  assert.equal(game.vitals.current.bpSystolic, 180);
  assert.equal(game.vitals.current.bpDiastolic, 105);
  assert.equal(game.vitals.current.spo2, 82);
  assert.equal(game.vitals.current.hr, 125);
  assert.equal(game.vitals.current.rr, 34);
  assert.equal(game.patient.state.condition, 'critical');

  game.selectTool('hand'); game.interact('chest');
  assert.equal(game.score.data.mistakeCount, 8, 'ordered ABC actions can be retried after earlier practice errors');
  game.selectTool(null);
  for (const [target, duration] of [['head',950],['chest',950],['wrist',950]] as const) { game.selectTool('hand'); game.interact(target); game.update(duration); }
  game.next(); assert.equal(game.mission.current.id, 'ECG_PLACEMENT');
  for (const step of ['cotton', 'alcohol', 'gel'] as const) { game.selectECGPreparation(step); game.completeECGPreparation(); }
  assert.equal(game.placeLead('V1',{x:0,y:0}),false);
  assert.equal(game.ecg.placed.has('V1'),false);
  for (const lead of verticalSlice.ecg.targets) assert.equal(game.placeLead(lead.id,lead),true);
  assert.equal(game.ecg.complete,false,'placement alone does not grade');
  assert.equal(game.confirmECG(),true);
  assert.equal(game.ecg.complete,true);
  game.next(); assert.equal(game.mission.current.id, 'ECG_INTERPRETATION');
  game.setResponse('rhythm-answer','not a rhythm'); assert.equal(game.confirmActivity(),false,'ECG interpretation checks the Case 1 demo key');
  game.setResponse('rhythm-answer','Sinus tachycardia'); assert.equal(game.confirmActivity(),true); game.next();
  assert.equal(game.mission.current.id, 'EMERGENCY_TREATMENT');
  game.chooseForSlot('response','rapid-iv-fluid');
  game.chooseForSlot('monitoring','monitor-ecg-vitals');
  game.chooseForSlot('oxygen','oxygen-support');
  game.chooseForSlot('medication','ordered-furosemide');
  assert.equal(game.canContinue,false,'all care cards still require an explicit medication selection');
  game.setResponse('emergency-medication','Furosemide (Lasix)');
  assert.equal(game.confirmDecision(),false);
  game.chooseForSlot('response','position-high-fowler'); assert.equal(game.confirmDecision(),true); game.next();
  assert.equal(game.mission.current.id, 'PATIENT_STABILIZED');
  game.update(6500);
  assert.equal(game.vitals.current.spo2,94);
  assert.equal(game.vitals.current.hr,92);
  assert.equal(game.vitals.current.bpSystolic,150);
  assert.equal(game.vitals.current.rr,24);
  assert.equal(game.emergency.alarm,false);
  game.next(); assert.equal(game.mission.current.id, 'CASE_SUMMARY');
  verifyRetries();
  const breakdown=stageResults(game.checkpoint());
  assert.equal(breakdown.stages?.length,7);
  assert.equal(breakdown.stages?.reduce((n,s)=>n+s.mistakes,0),game.score.data.mistakeCount);
  assert.equal(breakdown.stages?.reduce((n,s)=>n+s.hints,0),game.score.data.hintCount);
  for(const entry of breakdown.starts!)assert.ok(parseCheckpoint(JSON.stringify(entry),game.config),entry.mission);
  assert.ok(game.score.data.completionTime);

  const serialized = JSON.stringify(game.checkpoint());
  const parsed = parseCheckpoint(serialized, verticalSlice);
  assert.equal(parsed?.mission,'CASE_SUMMARY');
  const resumed = new CaseEngine(verticalSlice); resumed.restore(parsed!);
  assert.equal(resumed.chart.length,21);
  assert.match(resumed.chart.find(f=>f.id==='labs')!.text,/BUN 35/);
  assert.equal(resumed.practiceAnswers.length,1, 'unrelated record-only medication response remains');
  assert.equal(resumed.score.data.breakdown?.calculationAttempts[0].responses['balance-total'], '-1900');
  assert.equal(resumed.ecg.placed.size,10);
  assert.equal(resumed.score.data.mistakeCount,game.score.data.mistakeCount);
});

test('Case 2 uses source-documented admission and assessment vitals and scores matched evidence', () => {
  assert.equal(caseRegistry.find(item => item.scenarios[0]?.id === 'case-02'), case02);
  assert.equal(getGameCase('case-02'), case02,'case ids must resolve to the configured case, not the first case with stale scenario metadata');
  validateCase(case02);
  const game = new CaseEngine(case02);
  assert.deepEqual(game.vitals.current, { hr:144,bpSystolic:148,bpDiastolic:88,rr:26,spo2:90 });
  assert.equal(case02.monitorTraces, undefined);
  game.next(); game.selectTool('interview'); game.interact('head'); game.update(750);
  assert.match(game.chart[0]?.text ?? '', /ชายอายุ 68 ปี/);
  for(const n of [1,2,4,6,7])game.askPatient('ask-'+n);
  game.next();
  assert.deepEqual(game.vitals.current, { hr:144,bpSystolic:148,bpDiastolic:88,rr:26,spo2:90 });
  for (const [tool,target,duration] of [['stethoscope','chest',1550],['bp','arm',1150],['spo2','finger',950],['palpate','leg',1050]] as const) { game.selectTool(tool); game.interact(target); game.update(duration); }
  assert.equal(game.chart.some(entry => /SpO₂ 90%/.test(entry.text)), true);
  game.next();
  game.chooseForSlot('diagnosis-1','diagnosis-output');
  assert.equal(game.confirmDecision(),false,'diagnosis and supporting evidence must fill all eight slots');
  for (const [rank,id] of ['output','gas','fluid','electrolyte'].entries()) {
    game.chooseForSlot(`diagnosis-${rank+1}`,`diagnosis-${id}`);
    game.chooseForSlot(`evidence-${rank+1}`,`evidence-${id}`);
  }
  const mistakesBefore = game.score.data.mistakeCount;
  assert.equal(game.confirmDecision(), true, 'Case 2 evidence matches the corrected source');
  assert.equal(game.score.data.mistakeCount, mistakesBefore);
  assert.match(game.feedback.text, /ข้อมูลสนับสนุน/);
});

test('Case 2 completes sourced activities with scenario-specific emergency vitals', () => {
  const {game,verifyRetries}=recordedJourney(case02);
  const clinicalScore = game.score.total;
  game.next(); game.selectTool('interview'); game.interact('head'); game.update(750);
  for(const n of [1,2,4,6,7])game.askPatient('ask-'+n);
  game.next();
  for (const [tool,target,duration] of [['stethoscope','chest',1550],['bp','arm',1150],['spo2','finger',950],['palpate','leg',1050]] as const) { game.selectTool(tool); game.interact(target); game.update(duration); }
  game.next();
  for (const [rank,id] of ['output','gas','fluid','electrolyte'].entries()) {
    game.chooseForSlot(`diagnosis-${rank+1}`,`diagnosis-${id}`);
    game.chooseForSlot(`evidence-${rank+1}`,`evidence-${id}`);
  }
  assert.equal(game.confirmDecision(),true); game.next();
  for (const [slot,option] of [['care-gas','care-oxygen'],['care-output','care-monitoring'],['care-fluid','care-diuresis'],['care-electrolyte','care-labs']] as const) game.chooseForSlot(slot,option);
  assert.equal(game.confirmDecision(),true); game.next();
  assert.equal(case02.missions.find(mission=>mission.id==='MEDICATION')?.activity?.fields?.length,2);
  assert.equal(game.confirmActivity(),false,'both medication safety responses are required');
  game.setResponse('side-effect','หัวใจเต้นช้าและความดันโลหิตตก');
  game.setResponse('monitoring','Monitor EKG และเฝ้าระวัง Phlebitis');
  assert.equal(game.confirmActivity(),true); game.next();
  assert.equal(case02.missions.find(mission=>mission.id==='IO_BALANCE')?.activity?.items?.length,3);
  assert.equal(game.canContinue,false,'I/O requires placing the documented items and selecting a balance');
  game.placeActivityItem('oral-intake','intake');
  game.placeActivityItem('iv-intake','intake');
  game.placeActivityItem('urine-output','output');
  game.choose('positive');
  game.setResponse('intake-total','1300'); game.setResponse('output-total','600'); game.setResponse('balance-total','700'); game.setResponse('care','1245');
  const beforeIO = game.score.data.attempts;
  assert.equal(game.submitCalculation(),true);
  assert.equal(game.confirmDecision(),true); assert.equal(game.score.data.attempts,beforeIO+2); game.next();
  game.update(5000);
  for (const target of ['head','chest','wrist']) { game.selectTool('hand'); game.interact(target); game.update(950); }
  assert.equal(game.canContinue,true);
  assert.deepEqual(game.vitals.current,{hr:168,bpSystolic:86,bpDiastolic:54,rr:32,spo2:88});
  game.next();
  for (const step of ['cotton', 'alcohol', 'gel'] as const) { game.selectECGPreparation(step); game.completeECGPreparation(); }
  for (const lead of case02.ecg.targets) assert.equal(game.placeLead(lead.id,lead),true);
  assert.equal(game.confirmECG(),true);
  game.next(); game.setResponse('rhythm-answer','Ventricular tachycardia'); assert.equal(game.confirmActivity(),true); game.next();
  game.chooseForSlot('response',case02.missions.find(mission=>mission.id==='EMERGENCY_TREATMENT')?.decision?.options[0]?.id ?? '');
  assert.equal(game.confirmDecision(),false,'all emergency care slots must be filled before recording');
  game.chooseForSlot('equipment','defibrillator');
  game.chooseForSlot('team','emergency-team');
  game.chooseForSlot('monitor','monitor-patient');
  assert.equal(game.confirmDecision(),true); game.next(); game.update(6500); game.next();
  assert.equal(game.mission.current.id,'CASE_SUMMARY');
  verifyRetries();
  const breakdown=stageResults(game.checkpoint());
  assert.equal(breakdown.stages?.length,7);
  assert.equal(breakdown.stages?.reduce((n,s)=>n+s.mistakes,0),game.score.data.mistakeCount);
  assert.equal(breakdown.stages?.reduce((n,s)=>n+s.hints,0),game.score.data.hintCount);
  for(const entry of breakdown.starts!)assert.ok(parseCheckpoint(JSON.stringify(entry),game.config),entry.mission);
  assert.deepEqual(game.vitals.current,{hr:88,bpSystolic:118,bpDiastolic:72,rr:22,spo2:95});
  assert.equal(game.score.total,clinicalScore,'correct answers preserve all points');
  assert.equal(game.score.data.mistakeCount,0,'ungraded emergency choices do not count as mistakes');
  assert.ok(game.chart.some(entry=>entry.id==='history'));
  assert.match(game.chart.find(f=>f.id==='labs')!.text,/BNP 850/);
  assert.equal(game.practiceAnswers.length,4);
  assert.ok(game.chart.some(entry=>entry.id==='ecg-read'));
});

test('old missing-data checkpoints reopen the source-documented activity without losing earlier progress', () => {
  for (const mission of ['MEDICATION','IO_BALANCE'] as const) {
    const game = new CaseEngine(case02);
    game.mission.jumpTo(mission);
    const old = game.checkpoint();
    old.responses = { 'missing-data-ack': 'recorded' };
    old.decisionConfirmed = true;
    old.completed = ['history'];
    const migrated = parseCheckpoint(JSON.stringify(old),case02);
    assert(migrated);
    assert.equal(migrated.mission,mission);
    assert.equal(migrated.decisionConfirmed,false);
    assert.deepEqual(migrated.responses,{});
    assert.deepEqual(migrated.completed,['history']);
    const restored = new CaseEngine(case02);
    restored.restore(migrated);
    assert.equal(restored.canContinue,false);
  }
});

test('legacy blank Case 2 vitals migrate by phase and recover the supplied emergency values', () => {
  for (const [mission, expected] of [
    ['CASE_INTRO', {hr:144,bpSystolic:148,bpDiastolic:88,rr:26,spo2:90}],
    ['ASSESSMENT', {hr:144,bpSystolic:148,bpDiastolic:88,rr:26,spo2:90}],
    ['EMERGENCY_TRANSITION', {hr:168,bpSystolic:86,bpDiastolic:54,rr:32,spo2:88}],
    ['ABC_ASSESSMENT', {hr:168,bpSystolic:86,bpDiastolic:54,rr:32,spo2:88}],
  ] as const) {
    const game = new CaseEngine(case02);
    game.mission.jumpTo(mission);
    const old = game.checkpoint();
    old.vitals = {hr:null,bpSystolic:null,bpDiastolic:null,rr:null,spo2:null};
    const migrated = parseCheckpoint(JSON.stringify(old),case02);
    assert(migrated);
    assert.deepEqual(migrated.vitals, expected);
    const restored = new CaseEngine(case02);
    restored.restore(migrated);
    assert.deepEqual(restored.vitals.current, expected);
  }
});

test('legacy two-slot Case 2 matching saves reopen the expanded activity and keep earlier progress', () => {
  for (const [mission, decisions] of [
    ['DIAGNOSIS',['problem::other-problem','support::unrelated-evidence']],
    ['NURSING_INTERVENTION',['intervention-1::position-care','intervention-2::monitor-care']],
  ] as const) {
    const game = new CaseEngine(case02);
    game.mission.jumpTo(mission);
    const old = game.checkpoint();
    old.decisions = [...decisions];
    old.decisionConfirmed = true;
    old.completed = ['history'];
    const migrated = parseCheckpoint(JSON.stringify(old),case02);
    assert(migrated);
    assert.deepEqual(migrated.decisions,[]);
    assert.equal(migrated.decisionConfirmed,false);
    assert.deepEqual(migrated.completed,['history']);
    assert.equal(migrated.mission,mission);
    const tampered = { ...old, decisions:['unknown-slot::unknown-option'] };
    assert.equal(parseCheckpoint(JSON.stringify(tampered),case02),null);
  }
});

test('Case 1 version 2 checkpoints migrate vitals by phase and reopen the superseded rhythm answer', () => {
  for (const [mission, expected] of [
    ['PATIENT_INFORMATION', {hr:108,bpSystolic:165,bpDiastolic:95,rr:24,spo2:92}],
    ['ECG_INTERPRETATION', {hr:125,bpSystolic:180,bpDiastolic:105,rr:34,spo2:82}],
    ['PATIENT_STABILIZED', {hr:92,bpSystolic:150,bpDiastolic:90,rr:24,spo2:94}],
  ] as const) {
    const game = new CaseEngine(verticalSlice);
    game.mission.jumpTo(mission);
    const old = game.checkpoint();
    old.version = 2;
    old.vitals = {hr:148,bpSystolic:220,bpDiastolic:130,rr:36,spo2:82};
    old.completed = ['history'];
    if(mission==='ECG_INTERPRETATION'){
      old.responses = {'rhythm-answer':'SVT'};
      old.decisionConfirmed = true;
    }
    const migrated = parseCheckpoint(JSON.stringify(old),verticalSlice);
    assert(migrated);
    assert.equal(migrated.version,4);
    assert.deepEqual(migrated.vitals,expected);
    assert.deepEqual(migrated.completed,['history']);
    if(mission==='ECG_INTERPRETATION'){
      assert.equal(migrated.decisionConfirmed,false);
      assert.deepEqual(migrated.responses,{});
    }
    const restored = new CaseEngine(verticalSlice);
    restored.restore(migrated);
    assert.deepEqual(restored.vitals.current,expected);
  }
});

test('case validation rejects missing ECG leads and checkpoint validation rejects edited data', () => {
  const invalid = structuredClone(verticalSlice);
  invalid.ecg.targets = invalid.ecg.targets.filter(lead => lead.id !== 'V6');
  assert.throws(() => validateCase(invalid), /Missing ECG lead V6/);
  assert.equal(parseCheckpoint('{broken',verticalSlice),null);
  const game = new CaseEngine(verticalSlice);
  game.next(); game.selectTool('interview'); game.interact('head'); game.update(750);
  const edited = JSON.parse(JSON.stringify(game.checkpoint())) as Record<string, unknown>;
  edited.chart = [{ id:'history', title:'changed', section:'History', text:'tampered', source:'user input', at:100, mission:'PATIENT_INFORMATION' }];
  const restored = parseCheckpoint(JSON.stringify(edited),verticalSlice);
  assert.equal(restored?.chart[0]?.text,verticalSlice.findings.find(f=>f.id==='history')?.text);

  const activeTreatment = new CaseEngine(verticalSlice).checkpoint();
  const legacyTreatment = {
    ...activeTreatment,
    mission: 'EMERGENCY_TREATMENT' as const,
    completed: ['history','lungs','bp','oxygen','a','b','c'],
    chart: [{ ...verticalSlice.findings.find(finding => finding.id === 'history')!, at: 1200, mission: 'PATIENT_INFORMATION' as const }],
    decisions: ['priority-response'],
    decisionConfirmed: true,
    emergencyElapsed: 12000,
  };
  const migrated = parseCheckpoint(JSON.stringify(legacyTreatment), verticalSlice);
  assert.ok(migrated, 'old single-choice treatment checkpoint is accepted for safe activity reset');
  const treatmentResume = new CaseEngine(verticalSlice);
  treatmentResume.restore(migrated);
  assert.equal(treatmentResume.mission.current.id, 'EMERGENCY_TREATMENT');
  assert.deepEqual(treatmentResume.mission.decisions, [], 'incompatible active answer is cleared');
  assert.equal(treatmentResume.mission.decisionConfirmed, false);
  assert.equal(treatmentResume.chart[0]?.id, 'history', 'previously discovered chart data is preserved');
  assert.equal(treatmentResume.mission.completed.has('history'), true, 'completed mission objectives are preserved');
  const slottedLegacy = parseCheckpoint(JSON.stringify({...legacyTreatment, decisions:['response::priority-response']}),verticalSlice);
  assert(slottedLegacy);
  assert.deepEqual(slottedLegacy.decisions,[]);
  assert.equal(slottedLegacy.decisionConfirmed,false);
});

test('emergency orders and required medication selection stay specific to their case', () => {
  const case1Treatment = verticalSlice.missions.find(mission=>mission.id==='EMERGENCY_TREATMENT')!;
  const case2Treatment = case02.missions.find(mission=>mission.id==='EMERGENCY_TREATMENT')!;
  assert.equal(case1Treatment.decision?.slots?.length,4);
  assert.equal(case1Treatment.activity?.expectedResponses?.['emergency-medication'],'Furosemide (Lasix)');
  assert(case1Treatment.decision?.rows?.some(row=>row.value.includes('Furosemide 40 mg')));
  assert(case2Treatment.decision?.rows?.some(row=>row.value.includes('Amiodarone 150 mg')));
  assert(!case2Treatment.decision?.rows?.some(row=>row.value.includes('Furosemide')));
  assert.equal(case2Treatment.activity,undefined);
  assert.equal(case2Treatment.gradable,false);
});


test('ECG placement is tentative, supports rearranging, grades only on Confirm and migrates old active checkpoints',()=>{
 const game=new CaseEngine(verticalSlice);game.mission.jumpTo('ECG_PLACEMENT');
 for (const step of ['cotton', 'alcohol', 'gel'] as const) { game.selectECGPreparation(step); game.completeECGPreparation(); }
 const t=verticalSlice.ecg.targets;const before={...game.score.data};
 assert.equal(game.placeLead('V1',t[1]),true);assert.equal(game.placeLead('V2',t[0]),true);
 for(const lead of t.slice(2))game.placeLead(lead.id,lead);
 assert.deepEqual(game.score.data,before,'placement does not grade');assert.equal(game.ecg.complete,false);
 const parsed=parseCheckpoint(JSON.stringify(game.checkpoint()),verticalSlice)!;
 const resumed=new CaseEngine(verticalSlice);resumed.restore(parsed);
 assert.equal(resumed.ecg.placements.V1,'V2','tentative wrong placements resume as placed');
 assert.equal(resumed.confirmECG(),false);assert.equal(resumed.ecg.placed.size,8,'the eight correct leads remain');
 assert.equal(resumed.score.data.mistakeCount,1,'one submitted set, one mistake');
 assert.equal(resumed.placeLead('V1',t[0]),true);assert.equal(resumed.removeLead('V1'),true);
 assert.equal(resumed.placeLead('V1',t[0]),true);assert.equal(resumed.placeLead('V2',t[1]),true);
 assert.equal(resumed.confirmECG(),true);assert.equal(resumed.ecg.complete,true);
 const old={...game.checkpoint(),leadPlacements:undefined,ecgConfirmed:undefined,ecgValidated:undefined};
 const migrated=parseCheckpoint(JSON.stringify(old),verticalSlice)!;
 assert.deepEqual(migrated.leads,[]);assert.deepEqual(migrated.leadPlacements,{});
 assert.deepEqual(migrated.chart,game.chart,'migration keeps discovered information');
});

test('interview answers persist per case and repeat questions do not cost points', () => {
  for (const [config, other] of [[verticalSlice,'ask-2'], [case02,'ask-3']] as const) {
    const game = new CaseEngine(config);
    game.next(); game.selectTool('interview'); game.interact('head'); game.update(1000);
    game.askPatient(other); game.askPatient(other); game.askPatient('ask-1');
    assert.equal(game.score.total,97);
    const saved = parseCheckpoint(JSON.stringify(game.checkpoint()), config)!;
    assert.equal(saved.chart.filter(f => f.interview).length,2);
    assert.match(saved.chart.find(f => f.id === 'ask-1')!.text, config === case02 ? /ใจสั่น/ : /2 วัน/);
  }
});

test('reward thresholds and unscored hints', () => {
  assert.deepEqual([0,74,75,89,90,100].map(starsFor), [1,1,2,2,3,3]);
  const game = new CaseEngine(case02);
  game.mission.jumpTo('EMERGENCY_TREATMENT'); game.hint(); assert.equal(game.score.total,100);
  const assessed = new CaseEngine(case02);
  assessed.next(); assessed.hint(); assessed.hint(); assert.equal(assessed.score.total,98);
});

import {replaceStage,retryStart,stageStarts} from '../../course/stages';
import type {GameResult} from '../../types/game';
import type {GameCase} from '../types';

// Capture actual high-level player inputs from the two journeys, then repeat each stage in isolation.
function recordedJourney(config:GameCase){
 const engine=new CaseEngine(config);
 const actions:((e:CaseEngine)=>void)[][]=stageStarts.map(()=>[]);
 const game=new Proxy(engine,{get(target,key){
   const member=Reflect.get(target,key);
   if(typeof member!=='function'||key==='checkpoint')return member;
   return (...args:unknown[])=>{
     const index=target.checkpoint().stageStarts?.length??0;
     if(index)actions[index-1].push(e=>Reflect.apply(member,e,args));
     return Reflect.apply(member,target,args);
   };
 }});
 function verifyRetries(){
  const original:GameResult={...stageResults(engine.checkpoint()),caseId:config.id,completedAt:new Date().toISOString(),
   scorePolicy:engine.score.data.scorePolicy,breakdown:structuredClone(engine.score.data.breakdown),
   demoScore:engine.score.total,hints:engine.score.data.hintCount,mistakes:engine.score.data.mistakeCount,attempts:engine.score.data.attempts,
   durationMs:engine.elapsed,clinicalStatus:'simulation',scoreStatus:'demo',findings:[]};
  for(let stage=1;stage<=7;stage++){
   const trial=new CaseEngine(config);
   trial.retryStage=stage;
   trial.restore(parseCheckpoint(JSON.stringify(retryStart(original,stage)),config)!);
   assert.equal(trial.mission.current.id,stageStarts[stage-1]);
   for(const act of actions[stage-1]){
    if(trial.mission.current.kind==='summary')break;
    act(trial);
   }
   assert.equal(trial.mission.current.id,'CASE_SUMMARY',config.id+' stage '+stage);
   const same=replaceStage(original,stage,trial.checkpoint(),new Date().toISOString());
   assert.equal(same.demoScore,original.demoScore);
   const end=trial.checkpoint();end.score.mistakeCount++;end.score.breakdown!.otherMistakes++;
   const lower=replaceStage(same,stage,end,new Date().toISOString());
   assert.equal(lower.demoScore,original.demoScore!-3);
   assert.equal(lower.retries?.length,2);
   assert.deepEqual(lower.originalStages,original.stages);
   assert.deepEqual(lower.stages?.filter(s=>s.stage!==stage),original.stages?.filter(s=>s.stage!==stage));
  }
 }
 return {game,verifyRetries};
}

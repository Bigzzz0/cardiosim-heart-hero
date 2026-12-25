import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CaseEngine } from '../core/CaseEngine';
import { parseCheckpoint } from '../core/checkpoint';
import { getGameCase } from '../cases';
import { observedPatientChart, observedPatientVitals } from '../presentationAssets';
import { ASSETS } from '../../constants/assets';

for (const id of ['case-01', 'case-02']) {
  for (const order of [['bp','oxygen'], ['oxygen','bp']]) {
    test(`${id}: ${order.join(' then ')} reveals independent durable observations without changing simulation`, () => {
      const config = getGameCase(id);
      let game = new CaseEngine(config);
      game.mission.jumpTo('ASSESSMENT');
      const initial = structuredClone(game.vitals.current);
      assert.deepEqual(observedPatientVitals(initial, []), { ...initial, bpSystolic:null, bpDiastolic:null, spo2:null });
      for (let index = 0; index < order.length; index++) {
        const channel = order[index];
        const objective = game.mission.current.objectives!.find(o => o.id === channel)!;
        const tool = config.tools.find(tool => tool.id === objective.tool)!;
        game.selectTool(tool.id);
        const before = observedPatientVitals(game.vitals.current, game.chart);
        game.useAt(config.hotspots.find(spot => spot.id === objective.target)!);
        game.update(tool.duration - 1);
        assert.deepEqual(observedPatientVitals(game.vitals.current, game.chart), before, 'starting a measurement reveals no additional channel');
        game.update(1);
        const shown = observedPatientVitals(game.vitals.current, game.chart);
        assert.equal(shown.hr, initial.hr);
        assert.equal(shown.rr, initial.rr);
        assert.equal(shown.bpSystolic, index || channel === 'bp' ? initial.bpSystolic : null);
        assert.equal(shown.spo2, index || channel === 'oxygen' ? initial.spo2 : null);
        assert.deepEqual(game.vitals.current, initial, 'masking never nulls simulation values');
        const save = parseCheckpoint(JSON.stringify(game.checkpoint()), config);
        assert(save);
        const restored = new CaseEngine(config);
        restored.restore(save);
        assert.deepEqual(observedPatientVitals(restored.vitals.current, restored.chart), shown);
        assert.deepEqual(restored.score.data, game.score.data);
        assert.deepEqual(restored.mission.completed, game.mission.completed);
        game = restored;
      }
      const first = game.chart.find(entry => entry.id === order[0])!;
      assert(first.vitals);
      const historical = observedPatientVitals(first.vitals, game.chart, first.at);
      const originalChart = structuredClone(game.chart);
      const displayed = observedPatientChart(game.chart).find(entry => entry.id === first.id)!;
      assert.deepEqual(displayed.vitals, historical, 'visible card rows receive the masked snapshot too');
      assert.deepEqual(game.chart, originalChart);
      assert.equal(order[0] === 'bp' ? historical.spo2 : historical.bpSystolic, null,
        'a full stored vital vector must not leak an unobserved sibling through the earlier chart record');
      const fresh = new CaseEngine(config);
      assert.equal(observedPatientVitals(fresh.vitals.current, fresh.chart).spo2, null);
      assert.equal(observedPatientVitals(fresh.vitals.current, fresh.chart).bpSystolic, null);
    });
  }
  test(`${id}: Lab uses existing case-specific data and observation policy leaves persisted work intact`, () => {
    const config = getGameCase(id);
    const game = new CaseEngine(config);
    game.mission.jumpTo('DIAGNOSIS');
    const checkpoint = game.checkpoint();
    const restored = new CaseEngine(config);
    restored.restore(checkpoint);
    assert.equal(restored.chart.filter(entry => entry.id === 'labs').length, 1);
    const labs = restored.chart.find(entry => entry.id === 'labs')!;
    assert.match(labs.text, id === 'case-01' ? /K⁺ 3.4.*Creatinine 1.5/ : /K⁺ 3.2.*BNP 850/);
    const before = structuredClone(restored.checkpoint());
    observedPatientVitals(restored.vitals.current, restored.chart);
    assert.deepEqual(restored.checkpoint(), before);
  });
  test(`${id}: legacy active observation keeps completed work and recorded legacy accounting`, () => {
    const config = getGameCase(id);
    const game = new CaseEngine(config);
    game.mission.jumpTo('ASSESSMENT');game.selectTool('bp');
    game.useAt(config.hotspots.find(spot=>spot.id==='arm')!);game.update(1000);
    const old = game.checkpoint();delete old.score.scorePolicy;delete old.score.breakdown;
    old.score.attempts=4;old.score.mistakeCount=2;old.score.hintCount=1;
    const decoded=parseCheckpoint(JSON.stringify(old),config);assert(decoded);
    const restored=new CaseEngine(config);restored.restore(decoded);
    assert.equal(restored.score.data.scorePolicy,old.score.scorePolicy,'do not rewrite a legacy policy marker');
    assert.equal(restored.score.total,92);
    assert(restored.mission.completed.has('bp'));
    const before=structuredClone(restored.checkpoint());
    const shown=observedPatientVitals(restored.vitals.current,restored.chart);
    assert.equal(shown.bpSystolic,config.initialVitals.bpSystolic);assert.equal(shown.spo2,null);
    assert.deepEqual(restored.checkpoint(),before);
  });
}

test('reflection derivatives retain approved originals, crop provenance and alpha in compact runtime PNGs', () => {
  const manifest = JSON.parse(readFileSync('src/game/reflectionArt.json','utf8'));
  assert.equal(manifest.legRegistration.status,'provisional');
  for (const entry of manifest.assets) {
    const original = readFileSync(entry.source);
    const runtime = readFileSync('public'+entry.file);
    const digest = (bytes:Buffer) => createHash('sha256').update(bytes).digest('hex');
    assert.equal(digest(original),entry.sourceSha256);
    assert.equal(digest(runtime),entry.sha256);
    assert.deepEqual(entry.sourceDimensions,[2048,2048]);
    assert.equal(runtime.readUInt32BE(16),entry.width);
    assert.equal(runtime.readUInt32BE(20),entry.height);
    assert.equal(runtime[25],6,'RGBA PNG retains alpha');
    assert(runtime.length < 100_000);
  }
  assert.equal(ASSETS.reflection.labFlask,manifest.assets.find((a:{id:string})=>a.id==='lab').file);
  assert.equal(ASSETS.reflection.edemaPressure,manifest.assets.find((a:{id:string})=>a.id==='pressure').file);
});

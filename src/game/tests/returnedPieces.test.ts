import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayableCaseEngine } from '../core/PlayableCaseEngine';
import { getGameCase } from '../cases';

for (const id of ['case-01', 'case-02']) test(`${id}: only judged, misfiled I/O items go back, and the score stays as it was`, () => {
  const app = new PlayableCaseEngine(getGameCase(id));
  app.mission.jumpTo('IO_BALANCE');
  const { activity, decision } = app.mission.current;
  const items = activity!.items!, zones = activity!.zones!;
  const wrongZone = zones.find(zone => zone.id !== items[0].zoneId)!.id;
  items.forEach((item, index) => app.placeActivityItem(item.id, index ? item.zoneId! : wrongZone));
  assert.deepEqual(app.misfiledItems(), [], 'nothing is judged while the board is being filled');
  for (const [key, value] of Object.entries(activity!.expectedResponses ?? activity!.calculation?.expectedResponses ?? {})) app.setResponse(key, value);
  for (const [key, value] of Object.entries(activity!.calculation?.expectedResponses ?? {})) app.setResponse(key, value);
  if (activity!.careKey) app.setResponse('care', activity!.careKey);
  app.choose(decision!.expected[0]);
  if (app.usesReflectionCalculation) app.submitCalculation();
  assert.deepEqual(app.misfiledItems(), [], 'the calculation alone does not judge the items');
  assert.equal(app.confirmDecision(), false);
  assert.deepEqual(app.misfiledItems(), [items[0].id]);
  const score = app.score.total, mistakes = app.score.data.mistakeCount, said = app.feedback;
  app.returnItems(app.misfiledItems());
  assert.equal(app.activityPlacements[items[0].id], undefined);
  assert.equal(app.activityPlacements[items[1].id], items[1].zoneId);
  assert.deepEqual([app.score.total, app.score.data.mistakeCount, app.feedback], [score, mistakes, said]);
  app.placeActivityItem(items[0].id, items[0].zoneId!);
  assert.equal(app.confirmDecision(), true);
});

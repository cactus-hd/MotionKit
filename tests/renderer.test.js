import test from 'node:test';
import assert from 'node:assert/strict';
import { split, stateAt, timelineDuration, timelineEnd, positionInTimeline, getTimelineConstants } from '../src/engine/renderer.js';

const settings = { splitAt: 'auto', kashida: 2 };

test('Latin and Persian words split without dropping characters', () => {
  const latin = split('CAPSULE', settings);
  assert.equal(latin.a + latin.b, 'CAPSULE');
  assert.equal(latin.rtl, false);
  const persian = split('کپسول', settings);
  assert.ok(persian.a.length > 0);
  assert.ok(persian.b.length > 0);
  assert.equal(persian.rtl, true);
});

test('timeline remains finite and wraps after the complete multi-photo cycle', () => {
  const count = 4;
  const end = timelineDuration(count);
  assert.ok(end > 0);
  assert.ok(timelineEnd(count) <= end);
  assert.ok(positionInTimeline(end + 1, count) >= 0);
  assert.ok(positionInTimeline(end + 1, count) < end);
  assert.equal(stateAt(0, count).idx, 0);
  assert.equal(stateAt(getTimelineConstants().pre + 0.2, count).idx, 0);
});

test('timeline is stable for empty or single-photo projects', () => {
  assert.equal(timelineDuration(0), timelineDuration(1));
  assert.equal(timelineEnd(0), timelineEnd(1));
  assert.deepEqual(stateAt(0, 0), stateAt(0, 1));
});

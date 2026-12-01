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

test('custom final hold extends the one-shot duration and freezes the final reveal', async () => {
  const { timelineDuration, timelineEnd, clampEndHold, OPEN, PH } = await import('../src/engine/renderer.js');
  const count = 4;
  const revealEnd = timelineEnd(count);
  assert.equal(timelineDuration(count, 3.5), revealEnd + 3.5);
  assert.equal(clampEndHold(120), 60);
  assert.equal(clampEndHold(-2), 0);
  assert.equal(clampEndHold(2.26), 2.3);
  const final = stateAt(revealEnd + 2, count);
  assert.equal(final.idx, count - 1);
  assert.equal(final.w, OPEN);
  assert.equal(final.h, PH);
});

test('looping includes the post-reveal hold and preserves the exact end frame', async () => {
  const { timelineDuration, positionInTimeline, PRE } = await import('../src/engine/renderer.js');
  const total = timelineDuration(2, 5);
  assert.equal(positionInTimeline(total, 2, 5), total);
  const looped = positionInTimeline(total + 0.25, 2, 5);
  assert.ok(looped >= PRE);
  assert.ok(looped < total);
});

test('custom HEX colours normalize and choose a readable text polarity', async () => {
  const { normalizeHexColor, isDarkHexColor } = await import('../src/engine/renderer.js');
  assert.equal(normalizeHexColor('#ABC'), '#aabbcc');
  assert.equal(normalizeHexColor('#12G', '#123456'), '#123456');
  assert.equal(normalizeHexColor('#12abef'), '#12abef');
  assert.equal(isDarkHexColor('#000000'), true);
  assert.equal(isDarkHexColor('#ffffff'), false);
});

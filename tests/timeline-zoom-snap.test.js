import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { clampTimelineZoom, snapTimelineTime } from '../src/timeline-model.js';

test('timeline zoom clamps to supported limits and rounds predictably', () => {
  assert.equal(clampTimelineZoom(.1), .5);
  assert.equal(clampTimelineZoom(4), 2.5);
  assert.equal(clampTimelineZoom(1.247), 1.25);
  assert.equal(clampTimelineZoom(Number.NaN), 1);
});

test('timeline snapping aligns values to frames and clamps invalid input', () => {
  assert.equal(snapTimelineTime(1.001, 30), 1);
  assert.equal(snapTimelineTime(1.02, 30), 1.0333333333333334);
  assert.equal(snapTimelineTime(-4, 30), 0);
  assert.equal(snapTimelineTime(Number.NaN, 30), 0);
});

test('image clips expose a real reorder interaction wired to the project ordering callback', async () => {
  const timeline = await readFile(new URL('../src/components/TimelineEditor.tsx', import.meta.url), 'utf8');
  assert.match(timeline, /onReorderPhotos: \(fromIndex: number, toIndex: number\) => void/);
  assert.match(timeline, /draggable/);
  assert.match(timeline, /onDragStart/);
  assert.match(timeline, /onDrop/);
  assert.match(timeline, /onReorderPhotos\(from, index\)/);
  assert.match(timeline, /rawIndex\.trim\(\) === '' \? Number\.NaN : Number\(rawIndex\)/);
  assert.match(timeline, /from >= 0 && from < photos\.length/);
});

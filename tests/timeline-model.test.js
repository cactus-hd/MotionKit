import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampTimelineTime,
  timelineContentWidth,
  timelineProgress,
  timelineTimeFromClientX,
} from '../src/timeline-model.js';

test('timeline coordinate conversion accounts for horizontal scroll', () => {
  const time = timelineTimeFromClientX(320, 100, 140, 42, 18.3);
  assert.equal(time, 360 / 42);
});

test('timeline seek clamps before zero and after the duration', () => {
  assert.equal(clampTimelineTime(-4, 12), 0);
  assert.equal(clampTimelineTime(16, 12), 12);
  assert.equal(timelineTimeFromClientX(900, 100, 1000, 42, 18.3), 18.3);
});

test('timeline content width remains large enough for touch navigation', () => {
  assert.equal(timelineContentWidth(5, 42), 720);
  assert.equal(timelineContentWidth(18.3, 42), 801);
});

test('timeline progress remains in the zero to one-hundred range', () => {
  assert.equal(timelineProgress(4.575, 18.3), 25);
  assert.equal(timelineProgress(-2, 18.3), 0);
  assert.equal(timelineProgress(99, 18.3), 100);
  assert.equal(timelineProgress(1, 0), 0);
});

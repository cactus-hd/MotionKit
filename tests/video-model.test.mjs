import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aspectDimensions,
  atempoFactors, advancePlaybackTime,
  clipTimelineDuration,
  createDefaultVideoProject,
  findClipAtTime,
  getClipPositions,
  getTimelineDuration,
  moveClip,
  normalizeVideoProject,
  splitClipAt,
  timelineToSourceTime,
} from '../src/video/model.ts';

function clip(id, overrides = {}) {
  const blob = new Blob(['x'], { type: 'video/mp4' });
  return {
    id, kind: 'video', name: `${id}.mp4`, mime: 'video/mp4', blob, src: 'blob:test', duration: 10,
    width: 1920, height: 1080, thumbnail: '', trimStart: 0, trimEnd: 10, speed: 1,
    volume: 1, muted: false, filter: 'none', brightness: 0, contrast: 1, saturation: 1,
    fit: 'cover', positionX: .5, positionY: .5, zoom: 1, ...overrides,
  };
}

test('multi-clip positions add sequentially and map global time into clip source time', () => {
  const clips = [clip('a', { trimStart: 2, trimEnd: 8, speed: 2 }), clip('b', { trimEnd: 4 })];
  const positions = getClipPositions(clips);
  assert.equal(positions[0].start, 0);
  assert.equal(positions[0].end, 3);
  assert.equal(positions[1].start, 3);
  assert.equal(getTimelineDuration(clips), 7);
  assert.equal(timelineToSourceTime(positions[0], 1), 4);
  assert.equal(findClipAtTime(clips, 3.5)?.clip.id, 'b');
});

test('clip speed is bounded and timeline duration uses source trim range', () => {
  assert.equal(clipTimelineDuration(clip('slow', { trimStart: 2, trimEnd: 8, speed: .5 })), 12);
  assert.equal(clipTimelineDuration(clip('fast', { speed: 8 })), 2.5);
});

test('split creates contiguous segments without changing combined source duration', () => {
  const source = clip('source', { trimStart: 1, trimEnd: 9, speed: 2 });
  const halves = splitClipAt(source, 2);
  assert.ok(halves);
  assert.equal(halves[0].trimEnd, 5);
  assert.equal(halves[1].trimStart, 5);
  assert.equal(clipTimelineDuration(halves[0]) + clipTimelineDuration(halves[1]), clipTimelineDuration(source));
  assert.notEqual(halves[0].id, halves[1].id);
});

test('clip reordering keeps the list stable for invalid indices', () => {
  assert.deepEqual(moveClip(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(moveClip(['a', 'b'], -1, 0), ['a', 'b']);
});

test('legacy project normalization supplies safe editor defaults', () => {
  const project = normalizeVideoProject({ id: 'legacy', clips: [clip('a', { zoom: undefined, speed: undefined })] });
  assert.equal(project.ratio, '9:16');
  assert.equal(project.fps, 30);
  assert.equal(project.width, 720);
  assert.equal(project.clips[0].speed, 1);
  assert.equal(project.clips[0].zoom, 1);
  assert.equal(project.audio, null);
});

test('new project defaults are valid and empty timeline is finite', () => {
  const project = createDefaultVideoProject('new');
  assert.equal(project.id, 'new');
  assert.equal(getTimelineDuration(project.clips), 0);
  assert.equal(findClipAtTime(project.clips, 0), null);
});

test('aspect presets produce even dimensions for common mobile and landscape formats', () => {
  assert.deepEqual(aspectDimensions('9:16', 720), { width: 720, height: 1280 });
  assert.deepEqual(aspectDimensions('1:1', 1080), { width: 1080, height: 1080 });
  assert.deepEqual(aspectDimensions('16:9', 1920), { width: 1920, height: 1080 });
  assert.equal(aspectDimensions('4:5', 721).width % 2, 0);
});

test('FFmpeg atempo factors stay within supported range and multiply to requested rate', () => {
  for (const speed of [.25, .5, .75, 1, 1.5, 2, 3, 4]) {
    const factors = atempoFactors(speed);
    assert.ok(factors.every(value => value >= .5 && value <= 2));
    const combined = factors.reduce((value, factor) => value * factor, 1);
    assert.ok(Math.abs(combined - speed) < .001);
  }
});

test('image playback advances on the same speed-scaled timeline as export', () => {
  assert.equal(advancePlaybackTime(2, 0.5, 2, 10), 3);
  assert.equal(advancePlaybackTime(2, 0.5, 0.5, 10), 2.25);
  assert.equal(advancePlaybackTime(9.9, 1, 4, 10), 10);
  assert.equal(advancePlaybackTime(2, -1, 1, 10), 2);
});

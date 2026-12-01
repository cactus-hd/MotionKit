import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const timelineComponent = await readFile(new URL('../src/components/TimelineEditor.tsx', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');

test('timeline ruler and playhead expose pointer-based seeking', () => {
  assert.match(timelineComponent, /onPointerDown=\{beginScrub\}/);
  assert.match(timelineComponent, /onPointerMove=\{moveScrub\}/);
  assert.match(timelineComponent, /className="timeline-playhead-handle"/);
  assert.match(timelineComponent, /setPointerCapture\(event\.pointerId\)/);
});

test('timeline viewport owns horizontal scrolling instead of an overlay range input', () => {
  assert.match(styles, /\.timeline-scroll\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(styles, /\.timeline-scrubber\s*\{[^}]*position:\s*relative/s);
  assert.doesNotMatch(styles, /\.timeline-scrubber\s*\{[^}]*position:\s*absolute/s);
  assert.match(timelineComponent, /className="timeline-scroll"/);
});

test('photo clips remain independently tappable and seek to their segment', () => {
  assert.match(timelineComponent, /className=\{`timeline-photo-clip/);
  assert.match(timelineComponent, /onClick=\{\(\) => choosePhoto\(index\)\}/);
  assert.match(timelineComponent, /onClick=\{onAddPhotos\}/);
});

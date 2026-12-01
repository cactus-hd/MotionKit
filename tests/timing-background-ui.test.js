import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Timing inspector exposes editable final hold, playback speed and loop mode', async () => {
  const editor = await read('src/components/EditorPage.tsx');
  assert.match(editor, /activeTool === 'timing'/);
  assert.match(editor, /type="range"[\s\S]*min="0"[\s\S]*max="60"[\s\S]*step="0\.5"/);
  assert.match(editor, /type="number"[\s\S]*min="0"[\s\S]*max="60"[\s\S]*step="0\.1"/);
  assert.match(editor, /min=\{0\.25\}[\s\S]*max=\{2\.5\}[\s\S]*step=\{0\.05\}/);
  assert.match(editor, /setLooping\(true\)/);
  assert.match(editor, /setLooping\(false\)/);
  assert.match(editor, /45, 60/);
});

test('the timeline draws a separate segment for the final reveal hold', async () => {
  const timeline = await read('src/components/TimelineEditor.tsx');
  const css = await read('src/styles.css');
  assert.match(timeline, /timeline-end-hold/);
  assert.match(timeline, /paddingInlineStart: `\$\{PRE \* scale\}px`/);
  assert.match(css, /\.timeline-end-hold\s*\{/);
});

test('GIF and video exporters use the shared project duration including end hold', async () => {
  const exporter = await read('src/engine/exporter.ts');
  assert.equal((exporter.match(/timelineDuration\(photos\.length, request\.settings\.endHold\)/g) || []).length, 2);
  assert.doesNotMatch(exporter, /PRE \+ CL \* photos\.length/);
});

test('custom HEX background is available in Canvas and uses the renderer colour mode', async () => {
  const editor = await read('src/components/EditorPage.tsx');
  const renderer = await read('src/engine/renderer.js');
  const types = await read('src/types.ts');
  assert.match(types, /'color'/);
  assert.match(editor, /type="color"/);
  assert.match(editor, /background-hex-input/);
  assert.match(editor, /#\[0-9a-fA-F\]\{6\}/);
  assert.match(renderer, /S\.bg === 'color'/);
  assert.match(renderer, /isDarkHexColor\(customColor\)/);
});

test('legacy saved projects are normalized before committing settings into React state', async () => {
  const app = await read('src/App.tsx');
  const normalize = app.indexOf('savedSettings.backgroundColor = normalizeHexColor');
  const hold = app.indexOf('savedSettings.endHold = clampEndHold', normalize);
  const apply = app.indexOf('resetEditorDocument(createEditorDocument(savedSettings', hold);
  assert.ok(normalize >= 0 && hold > normalize && apply > hold);
});

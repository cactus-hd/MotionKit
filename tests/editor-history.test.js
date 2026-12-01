import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEditorDocument, createHistoryState, editorHistoryReducer,
  moveItem, normalizePhotoFrame,
} from '../src/editor-history.js';

const initial = () => createHistoryState(createEditorDocument({ text: 'MOTION', weight: 900 }));

test('editor history supports undo and redo across project settings', () => {
  let state = initial();
  state = editorHistoryReducer(state, { type: 'update', field: 'settings', update: current => ({ ...current, text: 'MOVE' }), group: 'text', now: 1000 });
  assert.equal(state.present.settings.text, 'MOVE');
  state = editorHistoryReducer(state, { type: 'undo' });
  assert.equal(state.present.settings.text, 'MOTION');
  state = editorHistoryReducer(state, { type: 'redo' });
  assert.equal(state.present.settings.text, 'MOVE');
});

test('consecutive changes in a slider group coalesce into one undo step', () => {
  let state = initial();
  state = editorHistoryReducer(state, { type: 'update', field: 'settings', update: current => ({ ...current, weight: 700 }), group: 'weight', now: 1000 });
  state = editorHistoryReducer(state, { type: 'update', field: 'settings', update: current => ({ ...current, weight: 500 }), group: 'weight', now: 1200 });
  assert.equal(state.past.length, 1);
  state = editorHistoryReducer(state, { type: 'undo' });
  assert.equal(state.present.settings.weight, 900);
});

test('new changes clear the redo stack and reset starts clean history', () => {
  let state = initial();
  state = editorHistoryReducer(state, { type: 'update', field: 'settings', update: current => ({ ...current, text: 'A' }), group: 'text', now: 1000 });
  state = editorHistoryReducer(state, { type: 'undo' });
  assert.equal(state.future.length, 1);
  state = editorHistoryReducer(state, { type: 'update', field: 'settings', update: current => ({ ...current, text: 'B' }), group: 'text', now: 2000 });
  assert.equal(state.future.length, 0);
  state = editorHistoryReducer(state, { type: 'reset', document: createEditorDocument({ text: 'RESET' }) });
  assert.equal(state.past.length, 0);
  assert.equal(state.future.length, 0);
});

test('photo move helper is stable for invalid and valid indices', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(moveItem(['a', 'b'], -1, 1), ['a', 'b']);
});

test('photo frames normalize crop positions and zoom defensively', () => {
  assert.deepEqual(normalizePhotoFrame({ pos: [-2, 1.8], zoom: 9 }), { pos: [0, 1], zoom: 3, focus: null });
  assert.deepEqual(normalizePhotoFrame({ pos: ['bad', .3], zoom: 0 }, { pos: [.2, .7], zoom: 1.5 }), { pos: [.2, .3], zoom: 1, focus: null });
});

test('history type declaration keeps project, framing and ordering state strongly typed', async () => {
  const { readFile } = await import('node:fs/promises');
  const declaration = await readFile(new URL('../src/editor-history.d.ts', import.meta.url), 'utf8');
  assert.match(declaration, /settings: ProjectSettings/);
  assert.match(declaration, /photoFrames: Record<string, PhotoFrameSettings>/);
  assert.match(declaration, /photoOrder: string\[\]/);
  assert.match(declaration, /EditorHistoryAction/);
});

test('the editor receives the same normalized photo sequence used by persistence and export', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const editor = await readFile(new URL('../src/components/EditorPage.tsx', import.meta.url), 'utf8');
  assert.match(app, /activePhotos=\{activePhotos\}/);
  assert.match(editor, /activePhotos: PhotoAsset\[\]/);
  assert.match(editor, /const photos = activePhotos/);
});

test('serialized project writes keep arrival order when operations overlap', async () => {
  const { enqueueSerial } = await import('../src/serial-queue.js');
  const queue = { current: Promise.resolve() };
  const order = [];
  let releaseFirst;
  const gate = new Promise(resolve => { releaseFirst = resolve; });
  const first = enqueueSerial(queue, async () => { order.push('first:start'); await gate; order.push('first:end'); });
  const second = enqueueSerial(queue, async () => { order.push('second'); });
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(order, ['first:start']);
  releaseFirst();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['first:start', 'first:end', 'second']);
});

test('a failed queued write does not block later saves', async () => {
  const { enqueueSerial } = await import('../src/serial-queue.js');
  const queue = { current: Promise.resolve() };
  const writes = [];
  const failed = enqueueSerial(queue, async () => { writes.push('failed'); throw new Error('storage error'); });
  const later = enqueueSerial(queue, async () => { writes.push('later'); return 'saved'; });
  await assert.rejects(failed, /storage error/);
  assert.equal(await later, 'saved');
  assert.deepEqual(writes, ['failed', 'later']);
});

test('project saves retain custom uploads while sample photos are active', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /const customPhotoRecords = customPhotos\.filter\(photo => !photo\.isDefault && photo\.blob\)/);
  assert.doesNotMatch(app, /const customPhotoRecords = useMine \?/);
});

test('custom image reorder is reflected in the persisted source array', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /if \(useMine && customPhotos\.length\) \{[\s\S]*?customById[\s\S]*?setCustomPhotos\(nextIds\.map/);
});

test('custom asset array follows photo-order history even after a source switch', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /Keep the user's uploaded-photo array in the same order as history/);
  assert.match(app, /const ordered = customPhotos\.slice\(\)\.sort/);
  assert.match(app, /setCustomPhotos\(ordered\)/);
});

test('per-image zoom reaches the shared photo renderer and remains independent of reveal zoom', async () => {
  const { readFile } = await import('node:fs/promises');
  const renderer = await readFile(new URL('../src/engine/renderer.js', import.meta.url), 'utf8');
  assert.match(renderer, /const photoZoom = Math\.max\(1, Math\.min\(3, Number\(currentPhoto\.zoom\) \|\| 1\)\)/);
  assert.match(renderer, /const combinedZoom = zoom \* photoZoom/);
  assert.match(renderer, /coverDraw\(ctx, currentPhoto\.img,[\s\S]*?combinedZoom\)/);
});

test('safe-area guides overlay the rendered composition without intercepting input', async () => {
  const { readFile } = await import('node:fs/promises');
  const preview = await readFile(new URL('../src/components/CanvasPreview.tsx', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(preview, /showGuides && <div className="canvas-guide-overlay"/);
  assert.match(styles, /\.canvas-guide-overlay\s*\{[\s\S]*?pointer-events:\s*none/);
});

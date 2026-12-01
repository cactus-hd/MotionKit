import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const compare = await readFile(new URL('../src/components/MotionCompare.tsx', import.meta.url), 'utf8');
const preview = await readFile(new URL('../src/components/CanvasPreview.tsx', import.meta.url), 'utf8');
const editor = await readFile(new URL('../src/components/EditorPage.tsx', import.meta.url), 'utf8');
const { PRE, stateAt } = await import('../src/engine/renderer.js');

test('Motion Compare renders four live previews from the current project state', () => {
  assert.match(compare, /const PAGE_SIZE = 4/);
  assert.match(compare, /time=\{PRE\}/);
  assert.ok(stateAt(PRE, 4).h > 0, 'comparison begins after the blank intro frame');
  assert.match(compare, /Math\.floor\(currentIndex \/ PAGE_SIZE\)/);
  assert.match(compare, /<CanvasPreview[\s\S]*settings=\{\{ \.\.\.settings, animation: mode as AnimationKind \}\}/);
  assert.match(compare, /photos=\{photos\}/);
  assert.match(compare, /backgroundImage=\{backgroundImage\}/);
  assert.match(compare, /backgroundDark=\{backgroundDark\}/);
  assert.match(compare, /grainImage=\{grainImage\}/);
  assert.match(compare, /onSelect\(mode\)/);
  assert.match(editor, /patchSettings\(\{ animation: mode \}\)/);
});

test('Motion Compare limits four-canvas preview cost without changing the export renderer', () => {
  assert.match(compare, /maxDpr=\{1\}/);
  assert.match(compare, /maxFps=\{24\}/);
  assert.match(preview, /maxDpr\?: number/);
  assert.match(preview, /maxFps\?: number/);
  assert.match(preview, /Math\.min\(Math\.max\(0\.5, maxDpr\), window\.devicePixelRatio \|\| 1\)/);
  assert.match(preview, /1000 \/ Math\.max\(1, Math\.min\(60, maxFps\)\)/);
});

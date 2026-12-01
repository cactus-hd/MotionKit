import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [renderer, editor, app, presets, types, backup] = await Promise.all([
  readFile(new URL('../src/engine/renderer.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/components/EditorPage.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/data/presets.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/types.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/project-backup.js', import.meta.url), 'utf8'),
]);

test('renderer applies text customization to the shared Canvas rendering path', () => {
  assert.match(renderer, /normalizeTextCustomization\(S\)/);
  assert.match(renderer, /ctx\.fillText\(run\.text, cursor, baseline\)/);
  assert.match(renderer, /ctx\.filter = effectPixels\.filter/);
  assert.match(renderer, /buildStyledTextRunsForRange/);
  assert.match(renderer, /alignedStartX\(W, rowW, textStyle\.textAlignX/);
  assert.match(renderer, /alignedCenterY\(H, textStyle\.textAlignY/);
});

test('editor exposes base color, word color, italic, effects and both alignment axes', () => {
  for (const token of ['Text color', 'Color a specific word', 'Italic', 'Text effect', 'Position · Horizontal', 'Position · Vertical']) {
    assert.ok(editor.includes(token), `missing editor control: ${token}`);
  }
  assert.match(editor, /patchSettings\(\{ wordColors:/);
  assert.match(editor, /Text color HEX/);
  assert.match(editor, /Word color HEX/);
  assert.match(editor, /patchSettings\(\{ italic:/);
  assert.match(editor, /patchSettings\(\{ textAlignX:/);
  assert.match(editor, /patchSettings\(\{ textAlignY:/);
});

test('new text settings are part of project defaults and typed model', () => {
  for (const token of ['textColor', 'wordColors', 'italic', 'textEffect', 'textEffectAmount', 'textAlignX', 'textAlignY']) {
    assert.ok(types.includes(token), `missing type: ${token}`);
    assert.ok(presets.includes(token), `missing default: ${token}`);
  }
});

test('old projects are normalized and new project settings remain backup serializable', () => {
  assert.match(app, /normalizeTextCustomization\(savedSettings\)/);
  assert.match(backup, /project: \{ \.\.\.project, language: 'en', photos, background, font \}/);
});

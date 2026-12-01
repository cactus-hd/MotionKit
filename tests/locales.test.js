import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { animationKinds } from '../src/animation-modes.js';

const source = await readFile(new URL('../src/i18n.ts', import.meta.url), 'utf8');
const assetSource = await readFile(new URL('../src/engine/assets.ts', import.meta.url), 'utf8');
const indexSource = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const rendererSource = await readFile(new URL('../src/engine/renderer.js', import.meta.url), 'utf8');
const componentFiles = await Promise.all(['App.tsx', 'components/HomePage.tsx', 'components/EditorPage.tsx', 'components/TimelineEditor.tsx', 'i18n.ts'].map(path => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')));
const imageFiles = await readdir(new URL('../public/img/', import.meta.url), { recursive: true });
const publicFiles = await readdir(new URL('../public/', import.meta.url), { recursive: true });

test('the interface is English-only and legacy Persian visual assets are removed', async () => {
  assert.match(source, /const en\s*=/);
  assert.match(source, /export const messages = \{ en \}/);
  assert.doesNotMatch(source, /const fa\s*=/);
  assert.doesNotMatch(assetSource, /\/img\/fa\//);
  assert.match(indexSource, /<html lang="en" dir="ltr">/);
  assert.doesNotMatch(indexSource, /og-image/);
  assert.ok(publicFiles.every(path => !String(path).toLowerCase().includes('og-image')));
  assert.ok(imageFiles.every(path => !String(path).toLowerCase().includes('/fa/')));
  assert.ok(imageFiles.every(path => !String(path).toLowerCase().includes('persian')));
  assert.ok(componentFiles.every(text => !/[\u0600-\u06FF]/.test(text.replace(/ـ/g, ''))), 'UI components must not contain Persian/Arabic copy');
});

test('English copy contains all available motion mode names', () => {
  for (const mode of animationKinds()) assert.match(source, new RegExp(`${mode}:`), `missing ${mode} locale string`);
});

test('Vazirmatn remains available and the renderer retains Arabic-script shaping', () => {
  assert.match(indexSource, /Vazirmatn/);
  assert.match(rendererSource, /const isRTL =/);
  assert.match(rendererSource, /ctx\.direction = sp\.rtl \? 'rtl' : 'ltr'/);
});

test('all editor tool tabs have a non-empty English label', () => {
  assert.match(source, /text: 'Typography'/);
  assert.match(source, /motion: 'Motion'/);
  assert.match(source, /photos: 'Photos'/);
  assert.match(source, /canvas: 'Canvas'/);
  assert.match(source, /timing: 'Timing'/);
  assert.match(source, /exportStudio: 'Export'/);
});

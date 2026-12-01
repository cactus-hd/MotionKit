import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignedCenterY,
  alignedStartX,
  buildStyledTextRuns,
  buildStyledTextRunsForRange,
  extractWords,
  isDarkTextPaint,
  normalizeTextCustomization,
  normalizeWordColors,
  textEffectPixels,
} from '../src/engine/text-style.js';

test('extractWords returns unique case-normalized word tokens', () => {
  assert.deepEqual(extractWords('Just do IT, just do it!'), ['JUST', 'DO', 'IT']);
});

test('word colors apply to complete tokens and preserve punctuation and whitespace', () => {
  const runs = buildStyledTextRuns('JUST DO IT!', { IT: '#00ff88' }, '#f2f2f2');
  assert.equal(runs.map(run => run.text).join(''), 'JUST DO IT!');
  assert.ok(runs.some(run => run.text === 'IT' && run.color === '#00ff88' && run.word));
  assert.ok(runs.some(run => run.text === '!' && run.color === '#f2f2f2'));
});

test('word coloring is case-insensitive and does not color partial words', () => {
  const runs = buildStyledTextRuns('IT ITEM it', { IT: '#12ab34' }, '#ffffff');
  const colored = runs.filter(run => run.word).map(run => run.text).join('');
  assert.equal(colored, 'ITit');
  assert.equal(runs.map(run => run.text).join(''), 'IT ITEM it');
});

test('a word color survives when the word is split across the reveal aperture', () => {
  const phrase = 'JUST DO IT';
  const first = buildStyledTextRunsForRange(phrase, { JUST: '#22cc88' }, 0, 3, '#ffffff');
  const second = buildStyledTextRunsForRange(phrase, { JUST: '#22cc88' }, 3, phrase.length, '#ffffff');
  assert.equal(first.map(run => run.text).join('') + second.map(run => run.text).join(''), phrase);
  assert.ok(first.every(run => run.color === '#22cc88'));
  assert.ok(second.some(run => run.text === 'T' && run.color === '#22cc88'));
  assert.ok(second.some(run => run.text.includes('DO IT') && run.color === '#ffffff')); 
});

test('word color normalization rejects invalid colors and limits entries', () => {
  assert.deepEqual(normalizeWordColors({ IT: '#00FF88', BAD: 'red', EMPTY: '#fff' }), { IT: '#00ff88' });
});

test('project text customization sanitizes old or malformed settings', () => {
  const normalized = normalizeTextCustomization({
    textColor: 'not-a-color', wordColors: { IT: '#00FF88', BAD: 'green' }, italic: 1,
    textEffect: 'unknown', textEffectAmount: 99, textAlignX: 'diagonal', textAlignY: 'bottom',
  });
  assert.deepEqual(normalized, {
    textColor: 'auto', wordColors: { IT: '#00ff88' }, italic: false,
    textEffect: 'none', textEffectAmount: 10, textAlignX: 'center', textAlignY: 'bottom',
  });
});

test('horizontal positioning honors left, center and right margins', () => {
  assert.equal(alignedStartX(1000, 400, 'left'), 50);
  assert.equal(alignedStartX(1000, 400, 'center'), 300);
  assert.equal(alignedStartX(1000, 400, 'right'), 550);
});

test('vertical positioning honors top, center and bottom anchors', () => {
  assert.equal(alignedCenterY(1000, 'top'), 240);
  assert.equal(alignedCenterY(1000, 'center'), 500);
  assert.equal(alignedCenterY(1000, 'bottom'), 760);
});

test('text effect strengths remain finite and scale with font size', () => {
  const small = textEffectPixels('blur', 4, 100);
  const large = textEffectPixels('blur', 4, 200);
  assert.match(small.filter, /^blur\([\d.]+px\)$/);
  assert.ok(Number.parseFloat(large.filter.match(/[\d.]+/)[0]) > Number.parseFloat(small.filter.match(/[\d.]+/)[0]));
  assert.ok(textEffectPixels('glow', 8, 180).shadowBlur > 0);
  assert.ok(textEffectPixels('outline', 5, 180).lineWidth > 0);
});

test('outline contrast resolves both HEX and automatic RGB text colors', () => {
  assert.equal(isDarkTextPaint('#111111'), true);
  assert.equal(isDarkTextPaint('#eeeeee'), false);
  assert.equal(isDarkTextPaint('rgb(22, 22, 22)'), true);
  assert.equal(isDarkTextPaint('rgb(244, 244, 244)'), false);
});

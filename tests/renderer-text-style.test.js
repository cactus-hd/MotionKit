import test from 'node:test';
import assert from 'node:assert/strict';
import { drawFrame, PRE } from '../src/engine/renderer.js';

function createContext() {
  const properties = ['font', 'direction', 'textAlign', 'textBaseline', 'fillStyle', 'strokeStyle', 'filter', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'lineWidth', 'lineJoin'];
  const state = { calls: [], _stack: [] };
  const ctx = new Proxy(state, {
    get(target, key) {
      if (key === 'save') return () => target._stack.push(Object.fromEntries(properties.map(name => [name, target[name]])));
      if (key === 'restore') return () => Object.assign(target, target._stack.pop() || {});
      if (key === 'measureText') return text => {
        const size = Number(String(target.font).match(/([\d.]+)px/)?.[1] || 100);
        return { width: [...String(text)].length * size * .58, actualBoundingBoxAscent: size * .72, actualBoundingBoxDescent: size * .08, fontBoundingBoxAscent: size * .9, fontBoundingBoxDescent: size * .2 };
      };
      if (key === 'fillText' || key === 'strokeText') return (text, x, y) => target.calls.push({ op: key, text, x, y, font: target.font, fill: target.fillStyle, stroke: target.strokeStyle, filter: target.filter, shadowBlur: target.shadowBlur });
      if (typeof key === 'string' && ['beginPath', 'roundRect', 'rect', 'clip', 'fillRect', 'stroke', 'drawImage', 'moveTo', 'lineTo', 'closePath', 'arc', 'ellipse'].includes(key)) return () => {};
      return target[key];
    },
    set(target, key, value) { target[key] = value; return true; },
  });
  return ctx;
}

function render(settingsPatch = {}) {
  const context = createContext();
  const settings = {
    text: 'JUST DO IT', splitAt: 'auto', weight: 900, kashida: 2, ratio: '1:1',
    textColor: 'auto', wordColors: {}, italic: false, textEffect: 'none', textEffectAmount: 4,
    textAlignX: 'center', textAlignY: 'center', bg: 'black', backgroundColor: '#252b35',
    endHold: 3, animation: 'capsule', family: '"Ravi", "Vazirmatn", sans-serif',
    motion: { curve: 'native', energy: 55, detail: 45, angle: 18 },
    ...settingsPatch,
  };
  const photos = [{ img: { naturalWidth: 800, naturalHeight: 600 }, pos: [.5, .5], focus: null }];
  drawFrame(context, 1000, 1000, PRE + 1, { settings, photos, backgroundDark: true, grainImage: { naturalWidth: 0 } });
  return context.calls;
}

test('shared renderer paints a selected word in its own colour', () => {
  const calls = render({ textColor: '#f5f5f5', wordColors: { IT: '#00ff88' } });
  assert.ok(calls.some(call => call.op === 'fillText' && call.text === 'IT' && call.fill === '#00ff88'));
  assert.ok(calls.some(call => call.op === 'fillText' && call.fill === '#f5f5f5'));
});

test('italic and blur affect the rendered Canvas text, not only the inspector UI', () => {
  const calls = render({ italic: true, textEffect: 'blur', textEffectAmount: 6 });
  const textCalls = calls.filter(call => call.op === 'fillText');
  assert.ok(textCalls.length > 0);
  assert.ok(textCalls.every(call => call.font.startsWith('italic ')));
  assert.ok(textCalls.every(call => /^blur\([\d.]+px\)$/.test(call.filter)));
});

test('outline effect draws a stroke and then fills text', () => {
  const calls = render({ textEffect: 'outline', textEffectAmount: 5, textColor: '#f6f6f6' });
  assert.ok(calls.some(call => call.op === 'strokeText'));
  assert.ok(calls.some(call => call.op === 'fillText'));
});

test('horizontal and vertical alignment move the whole typographic reveal composition', () => {
  const left = render({ text: 'HI', textAlignX: 'left' }).find(call => call.op === 'fillText');
  const right = render({ text: 'HI', textAlignX: 'right' }).find(call => call.op === 'fillText');
  const top = render({ text: 'HI', textAlignY: 'top' }).find(call => call.op === 'fillText');
  const bottom = render({ text: 'HI', textAlignY: 'bottom' }).find(call => call.op === 'fillText');
  assert.ok(left && right && top && bottom);
  assert.ok(right.x > left.x);
  assert.ok(bottom.y > top.y);
});

test('word-specific colour survives an RTL split through the same word', () => {
  const calls = render({ text: 'سلام دنیا', splitAt: '2', wordColors: { 'سلام': '#22cc88' } });
  const coloured = calls.filter(call => call.op === 'fillText' && call.fill === '#22cc88');
  assert.ok(coloured.length >= 2, 'both visible halves of the split word should keep the override');
  assert.ok(coloured.every(call => call.text.length > 0));
});

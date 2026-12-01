import test from 'node:test';
import assert from 'node:assert/strict';
import { ANIMATION_MODES, animationGap, animationKinds, drawAnimationReveal, getAnimationProgress, revealGapWidth } from '../src/animation-modes.js';

function mockContext() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
      return () => {};
    },
    set(target, key, value) { target[key] = value; return true; },
  });
}

test('all twelve animation styles are registered with positive aperture gaps', () => {
  const kinds = animationKinds();
  assert.equal(kinds.length, 12);
  assert.equal(new Set(kinds).size, kinds.length);
  for (const kind of kinds) {
    assert.ok(ANIMATION_MODES[kind]?.render, `${kind} has a renderer`);
    assert.ok(animationGap(kind) > 0, `${kind} has a positive gap`);
  }
});

test('every renderer accepts endpoints and intermediate frames with each motion curve', () => {
  const ctx = mockContext();
  const progressValues = [0, 0.15, 0.5, 0.85, 1];
  const curves = ['native', 'smooth', 'easeOut', 'easeInOut', 'snap', 'spring'];
  for (const kind of animationKinds()) {
    for (const curve of curves) {
      for (const progress of progressValues) {
        assert.doesNotThrow(() => drawAnimationReveal(ctx, {
          kind,
          x: 100, y: 40, cx: 250, cy: 90,
          width: 300, height: 100, fs: 100,
          progress, phase: 0.8,
          motion: { curve, energy: 65, detail: 75, angle: 25 },
          photo: {},
          drawPhoto() {},
        }), `${kind} / ${curve} / ${progress}`);
      }
    }
  }
});


test('all animation styles begin with a compressed word and separate with the reveal', () => {
  const line = 0.1;
  for (const kind of animationKinds()) {
    const target = animationGap(kind);
    assert.equal(revealGapWidth(kind, 0), line, `${kind} starts compressed`);
    assert.equal(revealGapWidth(kind, 1), target, `${kind} reaches its designed aperture`);
    const middle = revealGapWidth(kind, 0.5);
    assert.ok(middle > line && middle < target, `${kind} text separates during the reveal`);
  }
});

test('typography spacing and reveal masks use the same motion curve output', () => {
  const curves = ['native', 'smooth', 'easeOut', 'easeInOut', 'snap', 'spring'];
  for (const kind of animationKinds()) {
    for (const curve of curves) {
      const motion = { curve, energy: 65, detail: 75, angle: 25 };
      const eased = getAnimationProgress(kind, 0.43, motion);
      assert.equal(revealGapWidth(kind, eased), 0.1 + (animationGap(kind) - 0.1) * eased);
    }
  }
});

test('the original capsule aperture keeps its original opening range', () => {
  for (const progress of [0, 0.12, 0.5, 0.91, 1]) {
    assert.equal(revealGapWidth('capsule', progress), 0.1 + (2.4 - 0.1) * progress);
  }
});

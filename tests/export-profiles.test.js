import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPORT_PROFILES, resolveExportProfile } from '../src/data/export-profiles.js';

test('export profiles cover common social and landscape canvases', () => {
  assert.deepEqual(EXPORT_PROFILES.map(profile => profile.id), ['reels', 'portrait', 'square', 'landscape']);
  assert.equal(EXPORT_PROFILES[0]?.ratio, '9:16');
  assert.equal(EXPORT_PROFILES[1]?.ratio, '4:5');
  assert.equal(EXPORT_PROFILES[2]?.ratio, '1:1');
  assert.equal(EXPORT_PROFILES[3]?.ratio, '16:9');
});

test('resolving a profile preserves the selected export format and quality', () => {
  const resolved = resolveExportProfile('reels', { format: 'webm', videoQuality: 'ultra', stillQuality: 88 });
  assert.ok(resolved);
  assert.equal(resolved.ratio, '9:16');
  assert.deepEqual(resolved.exportSettings, { format: 'webm', videoQuality: 'ultra', stillQuality: 88, size: 1080, fps: 30, count: 'all' });
});

test('unknown export profiles are rejected safely', () => {
  assert.equal(resolveExportProfile('missing', { format: 'gif', videoQuality: 'high', stillQuality: 92 }), null);
});

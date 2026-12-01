import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectBackupBlob, readProjectBackupFile } from '../src/project-backup.js';

const sampleProject = () => ({
  id: 'old-id', title: 'Studio test', language: 'fa', manualTitle: true,
  settings: { text: 'آزمایش', animation: 'ripple', bg: 'color', backgroundColor: '#1c2a3b', endHold: 8.5, textColor: '#f5f5f5', wordColors: { IT: '#00ff88' }, italic: true, textEffect: 'glow', textEffectAmount: 7, textAlignX: 'right', textAlignY: 'top', motion: { curve: 'spring', energy: 72, detail: 41, angle: 14 } },
  photos: [{ id: 'custom-photo-1', blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }), pos: [0.3, 0.7], focus: [0.4, 0.5], zoom: 1.65 }],
  photoFrames: { 'custom-photo-1': { pos: [0.22, 0.74], zoom: 1.85, focus: null } },
  photoOrder: ['custom-photo-1', 'sample-2'],
  background: { blob: new Blob([new Uint8Array([5, 6, 7])], { type: 'image/jpeg' }), name: 'background.jpg' },
  font: { buffer: new Uint8Array([8, 9, 10]).buffer, name: 'custom.woff2' },
  export: { format: 'webm', videoQuality: 'high', stillQuality: '92' },
  updatedAt: 1, version: 2,
});

test('portable project backup round-trips settings and binary assets', async () => {
  const original = sampleProject();
  const backup = await createProjectBackupBlob(original);
  assert.equal(backup.type, 'application/json');
  const backupPayload = JSON.parse(await backup.text());
  assert.equal(backupPayload.project.language, 'en');
  const restored = await readProjectBackupFile(backup, { newId: 'new-id', importSuffix: 'imported' });
  assert.equal(restored.id, 'new-id');
  assert.equal(restored.title, 'Studio test — imported');
  assert.equal(restored.settings.animation, 'ripple');
  assert.equal(restored.language, 'en');
  assert.equal(restored.settings.text, 'آزمایش');
  assert.equal(restored.settings.backgroundColor, '#1c2a3b');
  assert.equal(restored.settings.endHold, 8.5);
  assert.equal(restored.settings.textColor, '#f5f5f5');
  assert.deepEqual(restored.settings.wordColors, { IT: '#00ff88' });
  assert.equal(restored.settings.italic, true);
  assert.equal(restored.settings.textEffect, 'glow');
  assert.equal(restored.settings.textEffectAmount, 7);
  assert.equal(restored.settings.textAlignX, 'right');
  assert.equal(restored.settings.textAlignY, 'top');
  assert.equal(restored.export.videoQuality, 'high');
  assert.deepEqual([...new Uint8Array(await restored.photos[0].blob.arrayBuffer())], [1, 2, 3, 4]);
  assert.deepEqual([...new Uint8Array(await restored.background.blob.arrayBuffer())], [5, 6, 7]);
  assert.deepEqual([...new Uint8Array(restored.font.buffer)], [8, 9, 10]);
  assert.equal(restored.photos[0].blob.type, 'image/png');
  assert.equal(restored.photos[0].id, 'custom-photo-1');
  assert.equal(restored.photos[0].zoom, 1.65);
  assert.deepEqual(restored.photoFrames, { 'custom-photo-1': { pos: [0.22, 0.74], zoom: 1.85, focus: null } });
  assert.deepEqual(restored.photoOrder, ['custom-photo-1', 'sample-2']);
  assert.equal(restored.background.name, 'background.jpg');
});

test('invalid and over-limit backup files are rejected', async () => {
  const invalid = new Blob(['{"format":"not-a-project"}'], { type: 'application/json' });
  await assert.rejects(readProjectBackupFile(invalid, { newId: 'x' }), /supported Motion Kit/);
  const tooLarge = new Blob(['123456789']);
  await assert.rejects(readProjectBackupFile(tooLarge, { newId: 'x', maxBytes: 4 }), /too large/);
});

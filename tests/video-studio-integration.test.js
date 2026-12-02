import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('Home exposes a dedicated Video Studio launch action and recent video projects', async () => {
  const home = await read('../src/components/HomePage.tsx');
  assert.match(home, /onCreateVideo/);
  assert.match(home, /Open Video Studio/);
  assert.match(home, /Recent video projects/);
  assert.match(home, /onOpenVideo/);
});

test('App routes video studio separately and refreshes its local project summaries', async () => {
  const app = await read('../src/App.tsx');
  assert.match(app, /page === 'video-studio'/);
  assert.match(app, /<VideoStudioPage/);
  assert.match(app, /VideoProjectStore\.list/);
  assert.match(app, /onCreateVideo/);
});

test('FFmpeg export contains zoom/crop and local audio mixing paths', async () => {
  const engine = await read('../src/video/ffmpeg-engine.ts');
  assert.match(engine, /const zoomFilter/);
  assert.match(engine, /crop=\$\{width\}:\$\{height\}:/);
  assert.match(engine, /amix=inputs=2/);
  assert.match(engine, /ffmpeg\.exec/);
  assert.match(engine, /readVideoMetadata/);
});

test('FFmpeg core is copied from node_modules before local dev and production build', async () => {
  const pkg = JSON.parse(await read('../package.json'));
  const script = await read('../scripts/copy-ffmpeg-core.mjs');
  assert.equal(pkg.scripts.predev, 'node scripts/copy-ffmpeg-core.mjs');
  assert.equal(pkg.scripts.prebuild, 'node scripts/copy-ffmpeg-core.mjs');
  assert.match(script, /@ffmpeg/);
  assert.match(script, /public.*ffmpeg/);
});

test('image preview playback uses clip speed and the play control restarts at the end', async () => {
  const [page, model] = await Promise.all([read('../src/components/VideoStudioPage.tsx'), read('../src/video/model.ts')]);
  assert.match(page, /advancePlaybackTime\(timelineTime, delta, activeClip\.speed, duration\)/);
  assert.doesNotMatch(page, /activeClip\?\.speed, currentTime, duration/);
  assert.match(page, /const resumeTime = currentTime >= duration - \.02 \? 0 : currentTime/);
  assert.match(page, /if \(resumeTime !== currentTime\) setCurrentTime\(0\)/);
  assert.match(page, /const togglePlayback = \(\) => \{[\s\S]*?video\.play\(\)/);
  assert.match(model, /export function advancePlaybackTime/);
});

import { cp, mkdir, access, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageRoot = path.join(root, 'node_modules', '@ffmpeg', 'core');
const source = path.join(packageRoot, 'dist', 'umd');
const destination = path.join(root, 'public', 'ffmpeg');

try {
  // The single-thread core needs only the JS loader and WASM binary.
  // Verify both before copying so dev/build cannot silently ship a broken exporter.
  await Promise.all([
    access(path.join(source, 'ffmpeg-core.js')),
    access(path.join(source, 'ffmpeg-core.wasm')),
  ]);

  await mkdir(destination, { recursive: true });
  await cp(source, destination, { recursive: true, force: true });

  for (const name of ['LICENSE', 'LICENSE.md', 'COPYING']) {
    try {
      await copyFile(path.join(packageRoot, name), path.join(destination, `FFMPEG-CORE-${name}`));
      break;
    } catch {
      // The package notice is also recorded in THIRD-PARTY-NOTICES.md.
    }
  }

  await Promise.all([
    access(path.join(destination, 'ffmpeg-core.js')),
    access(path.join(destination, 'ffmpeg-core.wasm')),
  ]);
  console.log('FFmpeg core JS and WASM assets copied to public/ffmpeg.');
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`FFmpeg core assets are missing or could not be copied: ${reason}`);
  console.error('Run npm install again and check that @ffmpeg/core@0.12.10 is installed.');
  process.exitCode = 1;
}
